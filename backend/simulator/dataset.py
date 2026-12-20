"""Dataset generator for PhysiQ: generates ~20,000 labeled PV I-V curves to CSV."""

from __future__ import annotations

import csv
from pathlib import Path
import numpy as np

from backend.config import DATA_DIR, settings
from backend.simulator.single_diode import (
    FAULT_CLASSES,
    MODULE_DEFAULTS,
    PVParams,
    simulate_iv_curve,
)

V_GRID_MAX = 44.0
N_CURVE_POINTS = 40


def generate_dataset(
    n_samples: int = 20000,
    output_path: Path | None = None,
    seed: int = settings.physiq_seed,
) -> Path:
    """Generate a balanced, realistic labeled dataset of I-V curves across all fault classes."""
    if output_path is None:
        output_path = DATA_DIR / "pv_dataset.csv"
    output_path.parent.mkdir(parents=True, exist_ok=True)

    rng = np.random.default_rng(seed)
    n_classes = len(FAULT_CLASSES)
    per_class = n_samples // n_classes

    header = [
        "sample_id",
        "fault_type",
        "fault_label",
        "irradiance",
        "temperature",
        "rs",
        "rsh",
        "n",
        "shading_ratio",
        "soiling_ratio",
        "voc",
        "isc",
        "pmpp",
        "fill_factor",
    ] + [f"i_{k}" for k in range(N_CURVE_POINTS)]

    rows = []
    sample_id = 0

    for label_idx, fault in enumerate(FAULT_CLASSES):
        count = per_class + (n_samples % n_classes if label_idx == 0 else 0)
        for _ in range(count):
            g = float(rng.uniform(250.0, 1150.0))
            t = float(rng.uniform(10.0, 65.0))
            noise = float(rng.uniform(0.015, 0.05))

            rs = MODULE_DEFAULTS["rs_nom"] * float(rng.uniform(0.85, 1.15))
            rsh = MODULE_DEFAULTS["rsh_nom"] * float(rng.uniform(0.80, 1.20))
            n = MODULE_DEFAULTS["n_nom"] * float(rng.uniform(0.95, 1.05))
            shading = 0.0
            soiling = 0.0
            bypass_mode = "shorted"

            if fault == "partial_shading":
                shading = float(rng.uniform(0.25, 0.85))
            elif fault == "soiling":
                soiling = float(rng.uniform(0.15, 0.60))
            elif fault == "hot_spot":
                rsh = float(rng.uniform(15.0, 65.0))
            elif fault == "degradation":
                rs = float(rng.uniform(0.85, 2.80))
                n = float(rng.uniform(1.35, 1.65))
            elif fault == "bypass_diode_failure":
                bypass_mode = "shorted" if rng.random() < 0.65 else "open"
                if bypass_mode == "open":
                    shading = float(rng.uniform(0.25, 0.65))

            params = PVParams(
                irradiance=g,
                temperature=t,
                rs=rs,
                rsh=rsh,
                n=n,
                shading_ratio=shading,
                soiling_ratio=soiling,
                fault_type=fault,
                noise_std=noise,
                bypass_mode=bypass_mode,
            )
            res = simulate_iv_curve(
                params=params,
                n_points=N_CURVE_POINTS,
                seed=int(rng.integers(0, 2**31 - 1)),
                v_max=V_GRID_MAX,
            )
            row = [
                sample_id,
                fault,
                label_idx,
                round(g, 3),
                round(t, 3),
                round(res.rs, 4),
                round(res.rsh, 3),
                round(res.n, 4),
                round(shading, 4),
                round(soiling, 4),
                res.voc,
                res.isc,
                res.pmpp,
                res.fill_factor,
            ] + res.current
            rows.append(row)
            sample_id += 1

    # Shuffle rows deterministically
    perm = rng.permutation(len(rows))
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        for idx in perm:
            writer.writerow(rows[idx])

    return output_path


if __name__ == "__main__":
    out = generate_dataset(n_samples=20000)
    print(f"Generated dataset at: {out}")
