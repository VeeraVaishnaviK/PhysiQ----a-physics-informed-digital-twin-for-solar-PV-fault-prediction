"""Unit tests for the single-diode PV simulator and fault injectors."""

import numpy as np
import pytest

from backend.simulator.single_diode import (
    FAULT_CLASSES,
    PVParams,
    compute_diode_residual,
    compute_electrical_params,
    simulate_iv_curve,
    solve_single_diode_implicit,
)


def test_stc_textbook_sanity_checks():
    """Verify STC (1000 W/m^2, 25 C) 60-cell Si module values: Voc ~ 0.6V/cell, Isc ~ 9.1A, MPP."""
    res = simulate_iv_curve(PVParams(irradiance=1000.0, temperature=25.0, noise_std=0.0))

    # 60 cells * ~0.62 V/cell = 37.2 V (allow 35..39 V)
    voc_per_cell = res.voc / 60.0
    assert 0.58 <= voc_per_cell <= 0.66, f"Unexpected Voc/cell: {voc_per_cell}"
    assert 8.8 <= res.isc <= 9.4, f"Unexpected Isc: {res.isc}"
    assert 235.0 <= res.pmpp <= 275.0, f"Unexpected Pmpp: {res.pmpp}"
    assert 0.70 <= res.fill_factor <= 0.82, f"Unexpected FF: {res.fill_factor}"
    assert res.vmpp < res.voc
    assert res.impp < res.isc


def test_diode_residual_near_zero_healthy():
    """Verify implicit solver satisfies the single-diode equation to tight tolerance."""
    iph, i0, vt_mod = compute_electrical_params(850.0, 35.0, 0.25, 350.0, 1.25)
    v = np.linspace(0.0, 35.0, 50)
    i = solve_single_diode_implicit(v, iph, i0, vt_mod, 0.25, 350.0)
    residual = compute_diode_residual(v, i, iph, i0, vt_mod, 0.25, 350.0)
    assert np.max(np.abs(residual)) < 1e-8


def test_irradiance_and_temperature_trends():
    """Higher irradiance increases Isc; higher temperature decreases Voc."""
    low_g = simulate_iv_curve(PVParams(irradiance=400.0, temperature=25.0))
    high_g = simulate_iv_curve(PVParams(irradiance=1000.0, temperature=25.0))
    assert high_g.isc > low_g.isc * 2.0

    cool = simulate_iv_curve(PVParams(irradiance=1000.0, temperature=15.0))
    hot = simulate_iv_curve(PVParams(irradiance=1000.0, temperature=60.0))
    assert cool.voc > hot.voc


@pytest.mark.parametrize("fault", [f for f in FAULT_CLASSES if f != "healthy"])
def test_fault_injectors_reduce_power(fault):
    """Every fault class should reduce Pmpp relative to the healthy baseline at STC."""
    healthy = simulate_iv_curve(PVParams(fault_type="healthy"))
    faulty = simulate_iv_curve(PVParams(fault_type=fault))
    assert faulty.pmpp < healthy.pmpp, f"Fault {fault} did not reduce Pmpp"


def test_bypass_diode_shorted_drops_voc_by_one_third():
    """A shorted bypass diode removes 20/60 cells -> Voc drops to ~2/3 of nominal."""
    healthy = simulate_iv_curve(PVParams(fault_type="healthy"))
    shorted = simulate_iv_curve(PVParams(fault_type="bypass_diode_failure", bypass_mode="shorted"))
    ratio = shorted.voc / healthy.voc
    assert 0.60 <= ratio <= 0.72
