"""Physics-only baseline: SciPy single-diode parameter fitting and rule-based fault classification."""

from __future__ import annotations

import numpy as np
from scipy.optimize import least_squares

from backend.simulator.single_diode import (
    FAULT_CLASSES,
    MODULE_DEFAULTS,
    compute_electrical_params,
    solve_single_diode_implicit,
)


class PhysicsOnlyModel:
    """Fits single-diode parameters (Rs, Rsh, n, G_eff) to an I-V curve and classifies faults."""

    def __init__(self):
        self.fault_classes = FAULT_CLASSES

    def fit_curve(
        self,
        v: np.ndarray,
        i_obs: np.ndarray,
        irradiance: float,
        temperature: float,
        max_nfev: int = 40,
    ) -> dict:
        """Fit (Rs, Rsh, n, g_scale) using bounded Levenberg-Marquardt / TRF."""
        v = np.asarray(v, dtype=np.float64)
        i_obs = np.asarray(i_obs, dtype=np.float64)

        # Initial guess
        isc_obs = max(float(i_obs[0]), 0.1)
        isc_nom = MODULE_DEFAULTS["isc_stc"] * (max(irradiance, 1.0) / 1000.0)
        g_scale_init = float(np.clip(isc_obs / max(isc_nom, 0.1), 0.15, 1.2))
        x0 = np.array([0.25, 350.0, 1.25, g_scale_init], dtype=np.float64)
        lb = np.array([0.05, 5.0, 0.9, 0.1])
        ub = np.array([5.0, 1000.0, 2.2, 1.3])

        def residuals(x: np.ndarray) -> np.ndarray:
            rs, rsh, n, g_scale = x
            iph, i0, vt_mod = compute_electrical_params(
                irradiance * g_scale, temperature, rs, rsh, n
            )
            i_pred = np.maximum(
                solve_single_diode_implicit(v, iph, i0, vt_mod, rs, rsh), 0.0
            )
            return i_pred - i_obs

        res = least_squares(residuals, x0, bounds=(lb, ub), max_nfev=max_nfev)
        rs, rsh, n, g_scale = res.x
        iph, i0, vt_mod = compute_electrical_params(
            irradiance * g_scale, temperature, rs, rsh, n
        )
        i_pred = np.maximum(
            solve_single_diode_implicit(v, iph, i0, vt_mod, rs, rsh), 0.0
        )
        fault = self._classify_from_params(v, i_obs, rs, rsh, n, g_scale, irradiance, temperature)
        return {
            "i_pred": i_pred,
            "rs": float(rs),
            "rsh": float(rsh),
            "n": float(n),
            "g_scale": float(g_scale),
            "fault_type": fault,
        }

    def _classify_from_params(
        self,
        v: np.ndarray,
        i_obs: np.ndarray,
        rs: float,
        rsh: float,
        n: float,
        g_scale: float,
        irradiance: float,
        temperature: float,
    ) -> str:
        # Check Voc ratio for bypass diode failure (shorted ~ 2/3 Voc)
        above = np.where(i_obs > 0.15)[0]
        voc_obs = float(v[above[-1]]) if len(above) > 0 else 0.0
        voc_expected = 37.2 - 0.12 * (temperature - 25.0)
        if voc_obs < 0.78 * voc_expected:
            return "bypass_diode_failure"

        # Check multi-step / double-peak in P-V curve for partial shading
        p_obs = v * i_obs
        dp = np.diff(p_obs)
        sign_changes = np.sum((dp[:-1] > 0.5) & (dp[1:] < -0.5))
        if sign_changes >= 2:
            return "partial_shading"

        # Low Rsh -> hot spot
        if rsh < 90.0:
            return "hot_spot"

        # High Rs -> degradation
        if rs > 0.65:
            return "degradation"

        # Uniform current drop -> soiling
        if g_scale < 0.85:
            return "soiling"

        return "healthy"

    def predict_forward(self, v: np.ndarray, irradiance: float, temperature: float) -> np.ndarray:
        """Forward prediction using nominal single-diode parameters."""
        iph, i0, vt_mod = compute_electrical_params(
            irradiance,
            temperature,
            MODULE_DEFAULTS["rs_nom"],
            MODULE_DEFAULTS["rsh_nom"],
            MODULE_DEFAULTS["n_nom"],
        )
        return np.maximum(
            solve_single_diode_implicit(
                v,
                iph,
                i0,
                vt_mod,
                MODULE_DEFAULTS["rs_nom"],
                MODULE_DEFAULTS["rsh_nom"],
            ),
            0.0,
        )
