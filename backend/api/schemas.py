"""Pydantic schemas for PhysiQ FastAPI endpoints."""

from __future__ import annotations

from typing import Optional
from pydantic import BaseModel, Field

from backend.simulator.single_diode import MODULE_DEFAULTS


class SimulateRequest(BaseModel):
    irradiance: float = Field(default=1000.0, ge=50.0, le=1400.0)
    temperature: float = Field(default=25.0, ge=-10.0, le=85.0)
    shading_ratio: float = Field(default=0.0, ge=0.0, le=0.95)
    soiling_ratio: float = Field(default=0.0, ge=0.0, le=0.85)
    fault_type: str = Field(default="healthy")
    rs: float = Field(default=MODULE_DEFAULTS["rs_nom"], ge=0.05, le=5.0)
    rsh: float = Field(default=MODULE_DEFAULTS["rsh_nom"], ge=5.0, le=1000.0)
    n: float = Field(default=MODULE_DEFAULTS["n_nom"], ge=0.8, le=2.5)
    noise_std: float = Field(default=0.02, ge=0.0, le=0.5)
    bypass_mode: str = Field(default="shorted")
    tariff_inr_per_kwh: Optional[float] = Field(default=None, ge=0.0, le=50.0)


class SimulateResponse(BaseModel):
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
    healthy_pmpp: float
    power_loss_w: float
    efficiency_drop_pct: float
    energy_loss_inr_per_hr: float
    energy_loss_inr_per_day: float
    tariff_inr_per_kwh: float
    rs: float
    rsh: float
    n: float
    fault_type: str


class DiagnoseRequest(BaseModel):
    voltage: list[float] = Field(..., min_length=5)
    current: list[float] = Field(..., min_length=5)
    irradiance: float = Field(default=1000.0, ge=50.0, le=1400.0)
    temperature: float = Field(default=25.0, ge=-10.0, le=85.0)
    tariff_inr_per_kwh: Optional[float] = Field(default=None, ge=0.0, le=50.0)


class ParameterDelta(BaseModel):
    name: str
    value: float
    healthy_baseline: float
    change_pct: float
    unit: str


class DiagnoseResponse(BaseModel):
    fault_class: str
    confidence: float
    confidence_scores: dict[str, float]
    inferred_params: list[ParameterDelta]
    health_score: float
    pmpp_measured: float
    pmpp_healthy: float
    efficiency_drop_pct: float
    energy_loss_inr_per_kwh_equiv: float
    energy_loss_inr_per_day: float
    tariff_inr_per_kwh: float
    explanation: str
