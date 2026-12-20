"""ML Baseline: Random Forest Classifier + scikit-learn MLP Regressors."""

from __future__ import annotations

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

from backend.simulator.single_diode import FAULT_CLASSES


def extract_curve_features(
    v_grid: np.ndarray,
    i_curves: np.ndarray,
    irradiance: np.ndarray,
    temperature: np.ndarray,
) -> np.ndarray:
    """Extract physics-agnostic + summary features from (N, M) I-V curves and (G, T)."""
    i_curves = np.asarray(i_curves, dtype=np.float64)
    g = np.asarray(irradiance, dtype=np.float64).reshape(-1, 1)
    t = np.asarray(temperature, dtype=np.float64).reshape(-1, 1)

    isc = i_curves[:, :1]
    p_curves = i_curves * v_grid.reshape(1, -1)
    pmpp = np.max(p_curves, axis=1, keepdims=True)
    mpp_idx = np.argmax(p_curves, axis=1)
    vmpp = v_grid[mpp_idx].reshape(-1, 1)
    impp = i_curves[np.arange(len(i_curves)), mpp_idx].reshape(-1, 1)

    # Approximate Voc as last index where I > 0.15 A
    voc_list = []
    for row in i_curves:
        idx = np.where(row > 0.15)[0]
        voc_list.append(v_grid[idx[-1]] if len(idx) > 0 else 0.0)
    voc = np.array(voc_list, dtype=np.float64).reshape(-1, 1)

    ff = pmpp / np.maximum(voc * isc, 1e-4)
    # Initial slope (Rsh proxy) and tail slope (Rs proxy)
    di_dv = np.gradient(i_curves, v_grid, axis=1)
    slope_start = np.mean(di_dv[:, 1:5], axis=1, keepdims=True)
    slope_mid = np.min(di_dv, axis=1, keepdims=True)
    # Step count in dP/dV for partial shading detection
    dp = np.diff(p_curves, axis=1)
    sign_changes = np.sum((dp[:, :-1] > 0.3) & (dp[:, 1:] < -0.3), axis=1, keepdims=True)

    return np.hstack(
        [
            i_curves,
            g / 1000.0,
            t / 50.0,
            isc,
            voc / 40.0,
            pmpp / 250.0,
            vmpp / 40.0,
            impp,
            ff,
            slope_start,
            slope_mid,
            sign_changes,
        ]
    )


class MLBaselineModel:
    """Random Forest fault classifier + MLP I-V and parameter regressors."""

    def __init__(self, seed: int = 42):
        self.seed = seed
        self.fault_classes = FAULT_CLASSES
        self.scaler_x = StandardScaler()
        self.scaler_iv = StandardScaler()
        self.scaler_params = StandardScaler()

        self.clf = RandomForestClassifier(
            n_estimators=120, max_depth=18, random_state=seed, n_jobs=-1
        )
        self.reg_iv = MLPRegressor(
            hidden_layer_sizes=(128, 128),
            max_iter=120,
            early_stopping=True,
            random_state=seed,
        )
        self.reg_params = MLPRegressor(
            hidden_layer_sizes=(96, 64),
            max_iter=120,
            early_stopping=True,
            random_state=seed,
        )

    def fit(
        self,
        v_grid: np.ndarray,
        i_curves: np.ndarray,
        irradiance: np.ndarray,
        temperature: np.ndarray,
        labels: np.ndarray,
        params_target: np.ndarray,
    ) -> None:
        """Fit classifier, parameter regressor, and point-wise I(V, G, T) MLP."""
        x_feat = extract_curve_features(v_grid, i_curves, irradiance, temperature)
        x_scaled = self.scaler_x.fit_transform(x_feat)

        self.clf.fit(x_scaled, labels)

        y_params_scaled = self.scaler_params.fit_transform(params_target)
        self.reg_params.fit(x_scaled, y_params_scaled)

        # Point-wise (V, G, T) -> I dataset on healthy curves (unambiguous I(V, G, T))
        healthy_mask = labels == 0
        i_healthy = i_curves[healthy_mask] if np.any(healthy_mask) else i_curves
        g_healthy = irradiance[healthy_mask] if np.any(healthy_mask) else irradiance
        t_healthy = temperature[healthy_mask] if np.any(healthy_mask) else temperature

        n_samples, n_pts = i_healthy.shape
        v_rep = np.tile(v_grid, n_samples)
        g_rep = np.repeat(g_healthy, n_pts)
        t_rep = np.repeat(t_healthy, n_pts)
        i_flat = i_healthy.reshape(-1)

        max_pts = 120000
        if len(i_flat) > max_pts:
            rng = np.random.default_rng(self.seed)
            idx = rng.choice(len(i_flat), size=max_pts, replace=False)
            x_iv = np.column_stack([v_rep[idx], g_rep[idx], t_rep[idx]])
            y_iv = i_flat[idx]
        else:
            x_iv = np.column_stack([v_rep, g_rep, t_rep])
            y_iv = i_flat

        x_iv_scaled = self.scaler_iv.fit_transform(x_iv)
        self.reg_iv.fit(x_iv_scaled, y_iv)

    def predict_forward(self, v: np.ndarray, irradiance: float, temperature: float) -> np.ndarray:
        """Predict I(V, G, T) without clipping negative values (allows measuring physics violations)."""
        v = np.asarray(v, dtype=np.float64)
        g_arr = np.full_like(v, irradiance, dtype=np.float64)
        t_arr = np.full_like(v, temperature, dtype=np.float64)
        x_iv = self.scaler_iv.transform(np.column_stack([v, g_arr, t_arr]))
        return self.reg_iv.predict(x_iv)

    def predict_forward_batch(
        self, v_grid: np.ndarray, irradiance: np.ndarray, temperature: np.ndarray
    ) -> np.ndarray:
        """Predict (N, M) I-V curves for batch of (G, T)."""
        n_samples = len(irradiance)
        n_pts = len(v_grid)
        v_rep = np.tile(v_grid, n_samples)
        g_rep = np.repeat(irradiance, n_pts)
        t_rep = np.repeat(temperature, n_pts)
        x_iv = self.scaler_iv.transform(np.column_stack([v_rep, g_rep, t_rep]))
        return self.reg_iv.predict(x_iv).reshape(n_samples, n_pts)

    def diagnose_batch(
        self,
        v_grid: np.ndarray,
        i_curves: np.ndarray,
        irradiance: np.ndarray,
        temperature: np.ndarray,
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Return (pred_labels, probs, pred_params[Rs, Rsh, n])."""
        x_feat = extract_curve_features(v_grid, i_curves, irradiance, temperature)
        x_scaled = self.scaler_x.transform(x_feat)
        probs = self.clf.predict_proba(x_scaled)
        preds = np.argmax(probs, axis=1)
        params_scaled = self.reg_params.predict(x_scaled)
        params = self.scaler_params.inverse_transform(params_scaled)
        return preds, probs, params
