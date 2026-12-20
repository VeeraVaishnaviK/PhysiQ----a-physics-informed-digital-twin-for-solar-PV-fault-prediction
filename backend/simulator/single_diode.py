"""Implicit single-diode solar PV simulator with temperature/irradiance scaling and fault injectors."""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Optional
import numpy as np
from scipy.special import lambertw


# Physical constants
K_B = 1.380649e-23  # Boltzmann constant (J/K)
Q_E = 1.602176634e-19  # Elementary charge (C)
T_REF_C = 25.0
T_REF_K = 273.15 + T_REF_C
G_REF = 1000.0

FAULT_CLASSES = [
    "healthy",
    "partial_shading",
    "soiling",
    "hot_spot",
    "degradation",
    "bypass_diode_failure",
]

# Reference 60-cell monocrystalline Si module (Voc ~ 37.2V -> 0.62 V/cell)
MODULE_DEFAULTS = {
    "n_cells": 60,
    "n_substrings": 3,
    "isc_stc": 9.10,
    "voc_stc": 37.20,
    "rs_nom": 0.25,
    "rsh_nom": 350.0,
    "n_nom": 1.25,
    "alpha_i": 0.0045,  # A / K
    "beta_v": -0.12,    # V / K
    "v_diode": 0.70,    # Bypass diode forward drop (V)
}


@dataclass
class PVParams:
    irradiance: float = 1000.0  # W/m^2
    temperature: float = 25.0   # deg C
    rs: float = MODULE_DEFAULTS["rs_nom"]
    rsh: float = MODULE_DEFAULTS["rsh_nom"]
    n: float = MODULE_DEFAULTS["n_nom"]
    shading_ratio: float = 0.0  # 0..0.95
    soiling_ratio: float = 0.0  # 0..0.80
    fault_type: str = "healthy"
    noise_std: float = 0.0      # Measurement current noise std (A)
    bypass_mode: str = "shorted"  # "shorted" or "open" for bypass_diode_failure


@dataclass
class SimulationResult:
    voltage: list[float]
    current: list[float]
    power: list[float]
    voc: float
    isc: float
    pmpp: float
    vmpp: float
    impp: float
    fill_factor: float
    efficiency_pct: float
    iph: float
    i0: float
    vt_mod: float
    rs: float
    rsh: float
    n: float
    fault_type: str

    def to_dict(self) -> dict:
        return asdict(self)


def _thermal_voltage_mod(temp_c: float, n: float, n_cells: int) -> float:
    temp_k = temp_c + 273.15
    vt_cell = (K_B * temp_k) / Q_E
    return n * n_cells * vt_cell


def compute_electrical_params(
    irradiance: float,
    temperature: float,
    rs: float = MODULE_DEFAULTS["rs_nom"],
    rsh: float = MODULE_DEFAULTS["rsh_nom"],
    n: float = MODULE_DEFAULTS["n_nom"],
    n_cells: int = MODULE_DEFAULTS["n_cells"],
) -> tuple[float, float, float]:
    """Compute (Iph, I0, Vt_mod) for given irradiance (W/m^2) and cell temperature (C)."""
    g = max(float(irradiance), 1.0)
    t_c = float(temperature)
    t_k = t_c + 273.15

    # Bandgap temperature dependence for silicon
    eg_ref = 1.12
    eg_t = eg_ref * (1.0 - 0.0002677 * (t_k - T_REF_K))

    # Reference I0 at STC (scaled to n_cells)
    vt_ref = _thermal_voltage_mod(T_REF_C, n, n_cells)
    isc_stc = MODULE_DEFAULTS["isc_stc"]
    voc_stc = MODULE_DEFAULTS["voc_stc"] * (n_cells / MODULE_DEFAULTS["n_cells"])
    rsh_ref = MODULE_DEFAULTS["rsh_nom"] * (n_cells / MODULE_DEFAULTS["n_cells"])
    i0_ref = max(
        (isc_stc - voc_stc / rsh_ref)
        / max(np.exp(voc_stc / vt_ref) - 1.0, 1e-12),
        1e-12,
    )

    # Temperature-scaled I0
    exponent_i0 = (Q_E * eg_t / (n * K_B)) * (1.0 / T_REF_K - 1.0 / t_k)
    exponent_i0 = float(np.clip(exponent_i0, -60.0, 60.0))
    i0 = i0_ref * ((t_k / T_REF_K) ** 3) * np.exp(exponent_i0)

    # Photocurrent scaling with irradiance and temperature
    iph = (isc_stc + MODULE_DEFAULTS["alpha_i"] * (t_c - T_REF_C)) * (g / G_REF)
    iph = max(iph, 0.0)

    vt_mod = _thermal_voltage_mod(t_c, n, n_cells)
    return float(iph), float(i0), float(vt_mod)


def solve_single_diode_implicit(
    v: np.ndarray,
    iph: float,
    i0: float,
    vt_mod: float,
    rs: float,
    rsh: float,
) -> np.ndarray:
    """Solve I = Iph - I0*(exp((V+I*Rs)/Vt_mod)-1) - (V+I*Rs)/Rsh using Lambert W + Newton refinement."""
    v = np.asarray(v, dtype=np.float64)
    rs = max(float(rs), 1e-5)
    rsh = max(float(rsh), 1e-2)
    a = max(float(vt_mod), 1e-4)

    # Lambert W initialization
    denom = rs + rsh
    arg_exp = (rsh * (rs * (iph + i0) + v)) / (a * denom)
    prefactor = (i0 * rs * rsh) / (a * denom)

    # Safe evaluation to avoid exp overflow
    log_w_arg = np.log(max(prefactor, 1e-300)) + arg_exp
    w_val = np.empty_like(v)
    safe_mask = log_w_arg < 500.0
    if np.any(safe_mask):
        z = np.exp(log_w_arg[safe_mask])
        w_val[safe_mask] = np.real(lambertw(z, k=0))
    if np.any(~safe_mask):
        # Asymptotic expansion W(e^x) ~ x - ln(x) for very large x
        x_big = np.maximum(log_w_arg[~safe_mask], 10.0)
        w_val[~safe_mask] = x_big - np.log(x_big)

    i_est = (rsh * (iph + i0) - v) / denom - (a / rs) * w_val

    # Vectorized Newton-Raphson refinement (4-6 steps to <1e-10)
    for _ in range(6):
        arg = np.clip((v + i_est * rs) / a, -60.0, 80.0)
        exp_term = np.exp(arg)
        f = iph - i0 * (exp_term - 1.0) - (v + i_est * rs) / rsh - i_est
        df_di = -i0 * (rs / a) * exp_term - rs / rsh - 1.0
        step = f / df_di
        i_est = i_est - step
        if np.max(np.abs(step)) < 1e-9:
            break

    return i_est


def compute_diode_residual(
    v: np.ndarray,
    i: np.ndarray,
    iph: float,
    i0: float,
    vt_mod: float,
    rs: float,
    rsh: float,
) -> np.ndarray:
    """Compute signed residual f(V, I) = I - [Iph - I0*(exp((V+I*Rs)/Vt_mod)-1) - (V+I*Rs)/Rsh]."""
    arg = np.clip((v + i * rs) / max(vt_mod, 1e-4), -60.0, 80.0)
    rhs = iph - i0 * (np.exp(arg) - 1.0) - (v + i * rs) / max(rsh, 1e-2)
    return i - rhs


def _solve_substring_with_bypass(
    v_grid: np.ndarray,
    g_substrings: list[float],
    temperature: float,
    rs: float,
    rsh: float,
    n: float,
    bypass_active: bool = True,
) -> np.ndarray:
    """Solve 3 series substrings (20 cells each) by inverting V(I) = sum_k V_k(I) with optional bypass clamping."""
    n_sub = len(g_substrings)
    cells_per_sub = MODULE_DEFAULTS["n_cells"] // n_sub
    rs_sub = rs / n_sub
    rsh_sub = rsh * (1.0 / n_sub)  # series sum of cell Rsh scales by 1/3 per substring
    v_diode = MODULE_DEFAULTS["v_diode"]

    # Determine max Isc across substrings
    iphs = []
    i0s = []
    vts = []
    for g_k in g_substrings:
        iph_k, i0_k, vt_k = compute_electrical_params(
            irradiance=g_k,
            temperature=temperature,
            rs=rs_sub,
            rsh=rsh_sub,
            n=n,
            n_cells=cells_per_sub,
        )
        iphs.append(iph_k)
        i0s.append(i0_k)
        vts.append(vt_k)

    i_max = max(iphs) * 1.02 + 0.05
    i_samples = np.linspace(0.0, i_max, 400)

    # For each substring, compute V_k(I) by solving single-diode in V or interpolating from dense V->I
    v_total_of_i = np.zeros_like(i_samples)
    v_dense = np.linspace(-2.0, 16.0, 600)

    for k in range(n_sub):
        i_dense = solve_single_diode_implicit(v_dense, iphs[k], i0s[k], vts[k], rs_sub, rsh_sub)
        # i_dense is monotonically decreasing with v_dense
        order = np.argsort(i_dense)
        v_k_of_i = np.interp(i_samples, i_dense[order], v_dense[order], left=15.0, right=-15.0)
        if bypass_active:
            v_k_of_i = np.maximum(v_k_of_i, -v_diode)
        v_total_of_i += v_k_of_i

    # Interpolate back onto v_grid (v_total_of_i decreases as i_samples increases)
    order_v = np.argsort(v_total_of_i)
    i_out = np.interp(v_grid, v_total_of_i[order_v], i_samples[order_v], left=i_max, right=0.0)
    return np.maximum(i_out, 0.0)


def simulate_iv_curve(
    params: Optional[PVParams] = None,
    n_points: int = 80,
    seed: Optional[int] = None,
    v_max: Optional[float] = None,
) -> SimulationResult:
    """Simulate a full I-V and P-V curve under nominal or faulty conditions."""
    if params is None:
        params = PVParams()

    rng = np.random.default_rng(seed) if seed is not None else None

    soiling = float(np.clip(params.soiling_ratio, 0.0, 0.85))
    if params.fault_type == "soiling" and soiling <= 0.0:
        soiling = 0.30
    g_eff = float(params.irradiance) * (1.0 - soiling)
    t_eff = float(params.temperature)
    rs = float(params.rs)
    rsh = float(params.rsh)
    n = float(params.n)
    fault = params.fault_type

    # Apply fault-specific physical perturbations if defaults were not already overridden
    if fault == "hot_spot":
        if rsh > 80.0:
            rsh = 30.0
        t_eff = t_eff + 22.0
    elif fault == "degradation":
        if rs < 0.6:
            rs = 1.45
        if n < 1.32:
            n = 1.42
        g_eff = g_eff * 0.94

    # Estimate Voc upper bound for voltage grid
    iph_nom, i0_nom, vt_nom = compute_electrical_params(g_eff, t_eff, rs, rsh, n)
    voc_est = max(vt_nom * np.log(max(iph_nom / max(i0_nom, 1e-12), 1.0) + 1.0), 10.0)
    v_upper = float(v_max) if v_max is not None else min(max(voc_est * 1.05, 40.0), 46.0)
    v_grid = np.linspace(0.0, v_upper, n_points)

    shading = float(np.clip(params.shading_ratio, 0.0, 0.95))

    if fault == "partial_shading" or (shading > 0.05 and fault != "bypass_diode_failure"):
        shade_lvl = max(shading, 0.45)
        g_subs = [g_eff, g_eff, g_eff * (1.0 - shade_lvl)]
        i_curve = _solve_substring_with_bypass(v_grid, g_subs, t_eff, rs, rsh, n, bypass_active=True)
    elif fault == "bypass_diode_failure":
        if params.bypass_mode == "shorted":
            # One substring shorted -> 40 active cells instead of 60
            iph_s, i0_s, vt_s = compute_electrical_params(
                g_eff, t_eff, rs * (2.0 / 3.0), rsh * (2.0 / 3.0), n, n_cells=40
            )
            i_curve = solve_single_diode_implicit(
                v_grid, iph_s, i0_s, vt_s, rs * (2.0 / 3.0), rsh * (2.0 / 3.0)
            )
        else:
            # Open bypass diode under mild mismatch -> string bottlenecked by shaded substring
            shade_lvl = max(shading, 0.35)
            g_subs = [g_eff, g_eff, g_eff * (1.0 - shade_lvl)]
            i_curve = _solve_substring_with_bypass(v_grid, g_subs, t_eff, rs, rsh, n, bypass_active=False)
    else:
        i_curve = solve_single_diode_implicit(v_grid, iph_nom, i0_nom, vt_nom, rs, rsh)

    # Clip negative current (reverse-bias cutoff at Voc)
    i_clean = np.maximum(i_curve, 0.0)

    # Add realistic measurement noise
    if params.noise_std > 0.0:
        if rng is None:
            rng = np.random.default_rng()
        noise = rng.normal(0.0, params.noise_std, size=i_clean.shape)
        # Keep I=0 beyond Voc realistic
        zero_mask = i_clean < 1e-3
        i_noisy = i_clean + noise
        i_noisy[zero_mask] = np.clip(noise[zero_mask], 0.0, params.noise_std)
        i_final = np.maximum(i_noisy, 0.0)
    else:
        i_final = i_clean

    p_curve = v_grid * i_final

    # Extract key metrics
    isc = float(i_final[0])
    # Voc: first crossing where current drops near zero
    above_zero = np.where(i_clean > 0.02)[0]
    if len(above_zero) > 0:
        last_idx = above_zero[-1]
        if last_idx + 1 < len(v_grid):
            i1, i2 = i_clean[last_idx], i_clean[last_idx + 1]
            v1, v2 = v_grid[last_idx], v_grid[last_idx + 1]
            voc = float(v1 + (0.0 - i1) * (v2 - v1) / min(i2 - i1, -1e-9))
        else:
            voc = float(v_grid[last_idx])
    else:
        voc = 0.0

    mpp_idx = int(np.argmax(p_curve))
    pmpp = float(p_curve[mpp_idx])
    vmpp = float(v_grid[mpp_idx])
    impp = float(i_final[mpp_idx])
    ff = float(pmpp / max(voc * isc, 1e-6))

    # Module area ~ 1.65 m^2 -> efficiency = Pmpp / (G * 1.65) * 100
    area_m2 = 1.65
    eff_pct = float((pmpp / max(params.irradiance * area_m2, 1.0)) * 100.0)

    return SimulationResult(
        voltage=[round(float(x), 4) for x in v_grid],
        current=[round(float(x), 4) for x in i_final],
        power=[round(float(x), 4) for x in p_curve],
        voc=round(voc, 4),
        isc=round(isc, 4),
        pmpp=round(pmpp, 4),
        vmpp=round(vmpp, 4),
        impp=round(impp, 4),
        fill_factor=round(ff, 4),
        efficiency_pct=round(eff_pct, 2),
        iph=round(iph_nom, 4),
        i0=float(f"{i0_nom:.4e}"),
        vt_mod=round(vt_nom, 4),
        rs=round(rs, 4),
        rsh=round(rsh, 4),
        n=round(n, 4),
        fault_type=fault,
    )
