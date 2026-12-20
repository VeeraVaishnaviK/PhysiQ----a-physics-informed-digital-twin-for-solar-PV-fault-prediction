"""Physics-Informed Neural Network (PINN) for PV I-V prediction, parameter inference, and fault diagnosis."""

from __future__ import annotations

from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, TensorDataset

from backend.models.ml_baseline import extract_curve_features
from backend.simulator.single_diode import FAULT_CLASSES, K_B, MODULE_DEFAULTS, Q_E, T_REF_C, T_REF_K


def _torch_electrical_params(
    g: torch.Tensor,
    t_c: torch.Tensor,
    n_val: torch.Tensor | float = MODULE_DEFAULTS["n_nom"],
    n_cells: int = MODULE_DEFAULTS["n_cells"],
) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    """Differentiable PyTorch computation of (Iph, I0, Vt_mod)."""
    g_safe = torch.clamp(g, min=1.0)
    t_k = t_c + 273.15
    vt_cell = (K_B * t_k) / Q_E
    vt_mod = n_val * n_cells * vt_cell

    eg_t = 1.12 * (1.0 - 0.0002677 * (t_k - T_REF_K))
    vt_ref = n_val * n_cells * ((K_B * T_REF_K) / Q_E)
    isc_stc = MODULE_DEFAULTS["isc_stc"]
    voc_stc = MODULE_DEFAULTS["voc_stc"]
    rsh_ref = MODULE_DEFAULTS["rsh_nom"]

    i0_ref = torch.clamp(
        (isc_stc - voc_stc / rsh_ref) / torch.clamp(torch.exp(voc_stc / vt_ref) - 1.0, min=1e-6),
        min=1e-12,
    )
    exp_i0 = torch.clamp((Q_E * eg_t / (n_val * K_B)) * (1.0 / T_REF_K - 1.0 / t_k), -50.0, 50.0)
    i0 = i0_ref * ((t_k / T_REF_K) ** 3) * torch.exp(exp_i0)

    iph = torch.clamp((isc_stc + MODULE_DEFAULTS["alpha_i"] * (t_c - T_REF_C)) * (g_safe / 1000.0), min=0.0)
    return iph, i0, vt_mod


class ForwardPINNNet(nn.Module):
    """Forward PINN: (V, G, T) -> I with SiLU activations for smooth autograd derivatives."""

    def __init__(self, hidden: int = 96):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(3, hidden),
            nn.SiLU(),
            nn.Linear(hidden, hidden),
            nn.SiLU(),
            nn.Linear(hidden, hidden),
            nn.SiLU(),
            nn.Linear(hidden, 1),
        )

    def forward(self, v: torch.Tensor, g: torch.Tensor, t: torch.Tensor) -> torch.Tensor:
        x = torch.stack([v / 44.0, g / 1000.0, t / 50.0], dim=-1)
        return self.net(x).squeeze(-1)


class InverseDiagPINNNet(nn.Module):
    """Inverse Diagnostics PINN: curve features -> (Rs, Rsh, n) + fault logits."""

    def __init__(self, in_dim: int, n_classes: int = len(FAULT_CLASSES)):
        super().__init__()
        self.backbone = nn.Sequential(
            nn.Linear(in_dim, 128),
            nn.LayerNorm(128),
            nn.SiLU(),
            nn.Dropout(0.1),
            nn.Linear(128, 96),
            nn.LayerNorm(96),
            nn.SiLU(),
        )
        self.param_head = nn.Sequential(
            nn.Linear(96, 48),
            nn.SiLU(),
            nn.Linear(48, 3),
        )
        self.fault_head = nn.Sequential(
            nn.Linear(96, 48),
            nn.SiLU(),
            nn.Linear(48, n_classes),
        )

    def forward(self, x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        h = self.backbone(x)
        raw_p = self.param_head(h)
        # Positive bounded physical parameters: Rs in [0.05, 5.0], Rsh in [5.0, 600.0], n in [0.9, 2.2]
        rs = 0.05 + 4.95 * torch.sigmoid(raw_p[:, 0])
        rsh = 5.0 + 595.0 * torch.sigmoid(raw_p[:, 1])
        n = 0.9 + 1.3 * torch.sigmoid(raw_p[:, 2])
        params = torch.stack([rs, rsh, n], dim=-1)
        logits = self.fault_head(h)
        return params, logits


class PINNModel:
    """Combined Forward + Inverse Physics-Informed Neural Network."""

    def __init__(self, seed: int = 42, device: str | None = None):
        self.seed = seed
        torch.manual_seed(seed)
        np.random.seed(seed)
        self.device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
        self.fault_classes = FAULT_CLASSES

        self.forward_net = ForwardPINNNet().to(self.device)
        self.diag_net: InverseDiagPINNNet | None = None
        self.feat_mean: np.ndarray | None = None
        self.feat_std: np.ndarray | None = None

    def fit(
        self,
        v_grid: np.ndarray,
        i_curves: np.ndarray,
        irradiance: np.ndarray,
        temperature: np.ndarray,
        labels: np.ndarray,
        params_target: np.ndarray,
        epochs_fwd: int = 25,
        epochs_inv: int = 35,
        lambda_pde: float = 0.15,
        lambda_mono: float = 0.5,
        lambda_bc: float = 0.25,
    ) -> dict:
        """Train both ForwardPINNNet (with physics losses) and InverseDiagPINNNet."""
        # 1. Train Forward PINN on point-wise (V, G, T) -> I (healthy curves)
        healthy_mask = labels == 0
        i_h = i_curves[healthy_mask] if np.any(healthy_mask) else i_curves
        g_h = irradiance[healthy_mask] if np.any(healthy_mask) else irradiance
        t_h = temperature[healthy_mask] if np.any(healthy_mask) else temperature

        n_samples, n_pts = i_h.shape
        v_rep = np.tile(v_grid, n_samples).astype(np.float32)
        g_rep = np.repeat(g_h, n_pts).astype(np.float32)
        t_rep = np.repeat(t_h, n_pts).astype(np.float32)
        i_flat = i_h.reshape(-1).astype(np.float32)

        max_pts = 12000
        if len(i_flat) > max_pts:
            rng = np.random.default_rng(self.seed)
            idx = rng.choice(len(i_flat), size=max_pts, replace=False)
            v_rep, g_rep, t_rep, i_flat = v_rep[idx], g_rep[idx], t_rep[idx], i_flat[idx]

        ds_fwd = TensorDataset(
            torch.from_numpy(v_rep),
            torch.from_numpy(g_rep),
            torch.from_numpy(t_rep),
            torch.from_numpy(i_flat),
        )
        dl_fwd = DataLoader(ds_fwd, batch_size=512, shuffle=True)
        opt_fwd = torch.optim.AdamW(self.forward_net.parameters(), lr=4e-3, weight_decay=1e-4)
        sched_fwd = torch.optim.lr_scheduler.CosineAnnealingLR(opt_fwd, T_max=max(epochs_fwd, 1))

        rs_nom = MODULE_DEFAULTS["rs_nom"]
        rsh_nom = MODULE_DEFAULTS["rsh_nom"]
        n_nom = torch.tensor(MODULE_DEFAULTS["n_nom"], device=self.device)

        self.forward_net.train()
        last_fwd_loss = 0.0
        for _ in range(epochs_fwd):
            total = 0.0
            for vb, gb, tb, ib in dl_fwd:
                vb = vb.to(self.device).requires_grad_(True)
                gb = gb.to(self.device)
                tb = tb.to(self.device)
                ib = ib.to(self.device)

                i_pred = self.forward_net(vb, gb, tb)
                loss_data = F.mse_loss(i_pred, ib)

                # Diode-equation residual loss
                iph, i0, vt_mod = _torch_electrical_params(gb, tb, n_nom)
                exp_arg = torch.clamp((vb + i_pred * rs_nom) / torch.clamp(vt_mod, min=1e-3), -50.0, 45.0)
                rhs = F.relu(iph - i0 * (torch.exp(exp_arg) - 1.0) - (vb + i_pred * rs_nom) / rsh_nom)
                loss_pde = F.mse_loss(i_pred, rhs)

                # Monotonicity loss: dI/dV <= 0
                di_dv = torch.autograd.grad(
                    i_pred.sum(), vb, create_graph=True, retain_graph=True
                )[0]
                loss_mono = torch.mean(F.relu(di_dv) ** 2)

                # Boundary condition: V=0 -> I(0, G, T) ~ Iph(G, T), and I >= 0
                v_zero = torch.zeros_like(vb)
                i_zero = self.forward_net(v_zero, gb, tb)
                loss_bc = F.mse_loss(i_zero, iph) + torch.mean(F.relu(-i_pred) ** 2)

                loss = loss_data + lambda_pde * loss_pde + lambda_mono * loss_mono + lambda_bc * loss_bc
                opt_fwd.zero_grad()
                loss.backward()
                opt_fwd.step()
                total += float(loss.item())
            sched_fwd.step()
            last_fwd_loss = total / max(len(dl_fwd), 1)

        # 2. Train Inverse Diagnostics PINN
        x_feat = extract_curve_features(v_grid, i_curves, irradiance, temperature)
        self.feat_mean = x_feat.mean(axis=0)
        self.feat_std = np.where(x_feat.std(axis=0) < 1e-6, 1.0, x_feat.std(axis=0))
        x_norm = ((x_feat - self.feat_mean) / self.feat_std).astype(np.float32)

        self.diag_net = InverseDiagPINNNet(in_dim=x_norm.shape[1]).to(self.device)
        ds_inv = TensorDataset(
            torch.from_numpy(x_norm),
            torch.from_numpy(labels.astype(np.int64)),
            torch.from_numpy(params_target.astype(np.float32)),
        )
        dl_inv = DataLoader(ds_inv, batch_size=256, shuffle=True)
        opt_inv = torch.optim.AdamW(self.diag_net.parameters(), lr=2e-3, weight_decay=1e-4)

        self.diag_net.train()
        last_inv_loss = 0.0
        param_scale = torch.tensor([1.0, 100.0, 0.5], device=self.device)
        for _ in range(epochs_inv):
            total = 0.0
            for xb, yb, pb in dl_inv:
                xb = xb.to(self.device)
                yb = yb.to(self.device)
                pb = pb.to(self.device)

                p_pred, logits = self.diag_net(xb)
                loss_cls = F.cross_entropy(logits, yb)
                loss_param = F.smooth_l1_loss(p_pred / param_scale, pb / param_scale)
                loss = loss_cls + 1.5 * loss_param

                opt_inv.zero_grad()
                loss.backward()
                opt_inv.step()
                total += float(loss.item())
            last_inv_loss = total / max(len(dl_inv), 1)

        return {"forward_loss": last_fwd_loss, "inverse_loss": last_inv_loss}

    @torch.no_grad()
    def predict_forward(self, v: np.ndarray, irradiance: float, temperature: float) -> np.ndarray:
        self.forward_net.eval()
        v_t = torch.tensor(v, dtype=torch.float32, device=self.device)
        g_t = torch.full_like(v_t, float(irradiance))
        t_t = torch.full_like(v_t, float(temperature))
        return self.forward_net(v_t, g_t, t_t).cpu().numpy()

    @torch.no_grad()
    def predict_forward_batch(
        self, v_grid: np.ndarray, irradiance: np.ndarray, temperature: np.ndarray
    ) -> np.ndarray:
        self.forward_net.eval()
        n_samples = len(irradiance)
        n_pts = len(v_grid)
        v_rep = torch.tensor(np.tile(v_grid, n_samples), dtype=torch.float32, device=self.device)
        g_rep = torch.tensor(np.repeat(irradiance, n_pts), dtype=torch.float32, device=self.device)
        t_rep = torch.tensor(np.repeat(temperature, n_pts), dtype=torch.float32, device=self.device)
        preds = self.forward_net(v_rep, g_rep, t_rep).cpu().numpy()
        return preds.reshape(n_samples, n_pts)

    @torch.no_grad()
    def diagnose_batch(
        self,
        v_grid: np.ndarray,
        i_curves: np.ndarray,
        irradiance: np.ndarray,
        temperature: np.ndarray,
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        assert self.diag_net is not None and self.feat_mean is not None and self.feat_std is not None
        self.diag_net.eval()
        x_feat = extract_curve_features(v_grid, i_curves, irradiance, temperature)
        x_norm = ((x_feat - self.feat_mean) / self.feat_std).astype(np.float32)
        xb = torch.from_numpy(x_norm).to(self.device)
        params, logits = self.diag_net(xb)
        probs = F.softmax(logits, dim=-1).cpu().numpy()
        preds = np.argmax(probs, axis=1)
        return preds, probs, params.cpu().numpy()

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        torch.save(
            {
                "forward_state": self.forward_net.state_dict(),
                "diag_state": self.diag_net.state_dict() if self.diag_net else None,
                "feat_mean": self.feat_mean,
                "feat_std": self.feat_std,
                "in_dim": len(self.feat_mean) if self.feat_mean is not None else None,
            },
            path,
        )

    def load(self, path: Path) -> None:
        ckpt = torch.load(path, map_location=self.device, weights_only=False)
        self.forward_net.load_state_dict(ckpt["forward_state"])
        if ckpt["diag_state"] is not None:
            self.diag_net = InverseDiagPINNNet(in_dim=ckpt["in_dim"]).to(self.device)
            self.diag_net.load_state_dict(ckpt["diag_state"])
        self.feat_mean = ckpt["feat_mean"]
        self.feat_std = ckpt["feat_std"]
