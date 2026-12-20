"""Benchmark Physics-Only vs. ML Baseline vs. PINN across 10%, 25%, 50%, 100% training data."""

from __future__ import annotations

import csv
import json
from pathlib import Path
import time

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from sklearn.metrics import accuracy_score, f1_score

from backend.config import ARTIFACTS_DIR, BENCHMARK_DIR, DATA_DIR, settings
from backend.models.ml_baseline import MLBaselineModel
from backend.models.physics_only import PhysicsOnlyModel
from backend.models.pinn import PINNModel
from backend.simulator.dataset import N_CURVE_POINTS, V_GRID_MAX
from backend.simulator.single_diode import FAULT_CLASSES, MODULE_DEFAULTS


def load_dataset(csv_path: Path) -> dict:
    """Load pv_dataset.csv into numpy arrays."""
    g_list, t_list, label_list = [], [], []
    params_list, curves_list = [], []

    with open(csv_path, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            g_list.append(float(row["irradiance"]))
            t_list.append(float(row["temperature"]))
            label_list.append(int(row["fault_label"]))
            params_list.append([float(row["rs"]), float(row["rsh"]), float(row["n"])])
            curves_list.append([float(row[f"i_{k}"]) for k in range(N_CURVE_POINTS)])

    return {
        "v_grid": np.linspace(0.0, V_GRID_MAX, N_CURVE_POINTS),
        "irradiance": np.array(g_list, dtype=np.float64),
        "temperature": np.array(t_list, dtype=np.float64),
        "labels": np.array(label_list, dtype=np.int64),
        "params": np.array(params_list, dtype=np.float64),
        "curves": np.array(curves_list, dtype=np.float64),
    }


def compute_physical_violation_rate(
    v_grid: np.ndarray,
    i_preds: np.ndarray,
    irradiance: np.ndarray,
    temperature: np.ndarray,
) -> float:
    """Percentage of predicted points violating I >= 0, dI/dV <= 0, or I <= Iph + margin."""
    neg_viol = i_preds < -0.05
    di_dv = np.gradient(i_preds, v_grid, axis=1)
    mono_viol = di_dv > 0.05
    iph_approx = (MODULE_DEFAULTS["isc_stc"] + MODULE_DEFAULTS["alpha_i"] * (temperature - 25.0)) * (
        irradiance / 1000.0
    )
    bound_viol = i_preds > (iph_approx.reshape(-1, 1) + 0.35)
    any_viol = neg_viol | mono_viol | bound_viol
    return float(np.mean(any_viol) * 100.0)


def _save_plots(results: dict, plots_dir: Path) -> None:
    plots_dir.mkdir(parents=True, exist_ok=True)
    plt.style.use("dark_background")

    fractions = results["fractions_pct"]
    models = ["physics_only", "ml_baseline", "pinn"]
    labels = {"physics_only": "Physics-Only", "ml_baseline": "ML Baseline (RF+MLP)", "pinn": "PhysiQ PINN"}
    colors = {"physics_only": "#94a3b8", "ml_baseline": "#f59e0b", "pinn": "#10b981"}

    # 1. RMSE vs Data %
    fig, ax = plt.subplots(figsize=(7, 4.2))
    for m in models:
        ys = [results["runs"][str(f)][m]["rmse"] for f in fractions]
        ax.plot(fractions, ys, marker="o", linewidth=2.2, label=labels[m], color=colors[m])
    ax.set_title("I-V Curve RMSE vs. Training Data %")
    ax.set_xlabel("Training Data (%)")
    ax.set_ylabel("RMSE (A)")
    ax.grid(alpha=0.2)
    ax.legend()
    fig.tight_layout()
    fig.savefig(plots_dir / "rmse_vs_data.png", dpi=150)
    plt.close(fig)

    # 2. Fault Accuracy vs Data %
    fig, ax = plt.subplots(figsize=(7, 4.2))
    for m in models:
        ys = [results["runs"][str(f)][m]["fault_accuracy"] * 100.0 for f in fractions]
        ax.plot(fractions, ys, marker="s", linewidth=2.2, label=labels[m], color=colors[m])
    ax.set_title("Fault Classification Accuracy vs. Training Data %")
    ax.set_xlabel("Training Data (%)")
    ax.set_ylabel("Accuracy (%)")
    ax.grid(alpha=0.2)
    ax.legend()
    fig.tight_layout()
    fig.savefig(plots_dir / "accuracy_vs_data.png", dpi=150)
    plt.close(fig)

    # 3. Physical Violation Rate at 100% Data
    fig, ax = plt.subplots(figsize=(6.5, 4.2))
    viols = [results["runs"]["100"][m]["physical_violation_rate_pct"] for m in models]
    bars = ax.bar([labels[m] for m in models], viols, color=[colors[m] for m in models], width=0.5)
    ax.set_title("Physical-Law Violation Rate (100% Data)")
    ax.set_ylabel("Violation Rate (%)")
    ax.grid(axis="y", alpha=0.2)
    for bar, v in zip(bars, viols):
        ax.text(bar.get_x() + bar.get_width() / 2, v + 0.3, f"{v:.2f}%", ha="center", fontsize=10)
    fig.tight_layout()
    fig.savefig(plots_dir / "violation_rate.png", dpi=150)
    plt.close(fig)


def run_benchmark() -> dict:
    t0 = time.time()
    data = load_dataset(DATA_DIR / "pv_dataset.csv")
    v_grid = data["v_grid"]
    n_total = len(data["labels"])
    n_train = int(0.8 * n_total)

    train_idx = np.arange(0, n_train)
    test_idx = np.arange(n_train, n_total)

    # Healthy test subset for apples-to-apples forward I(V, G, T) RMSE
    test_healthy_mask = data["labels"][test_idx] == 0
    test_h_idx = test_idx[test_healthy_mask]

    # Evaluate PhysicsOnly once (it is analytical / zero-shot, invariant to training fraction)
    phys_model = PhysicsOnlyModel()
    phys_fwd_preds = np.vstack(
        [
            phys_model.predict_forward(v_grid, data["irradiance"][i], data["temperature"][i])
            for i in test_h_idx
        ]
    )
    phys_rmse = float(np.sqrt(np.mean((phys_fwd_preds - data["curves"][test_h_idx]) ** 2)))
    phys_viol = compute_physical_violation_rate(
        v_grid, phys_fwd_preds, data["irradiance"][test_h_idx], data["temperature"][test_h_idx]
    )

    # Stratified 300-sample subset for PhysicsOnly least-squares fault classification
    rng = np.random.default_rng(settings.physiq_seed)
    phys_eval_idx = rng.choice(test_idx, size=min(300, len(test_idx)), replace=False)
    phys_fault_preds = []
    for idx in phys_eval_idx:
        res = phys_model.fit_curve(
            v_grid, data["curves"][idx], data["irradiance"][idx], data["temperature"][idx]
        )
        phys_fault_preds.append(FAULT_CLASSES.index(res["fault_type"]))
    phys_acc = float(accuracy_score(data["labels"][phys_eval_idx], phys_fault_preds))
    phys_f1 = float(f1_score(data["labels"][phys_eval_idx], phys_fault_preds, average="macro"))

    fractions_pct = [10, 25, 50, 100]
    runs = {}

    for pct in fractions_pct:
        k_train = int(n_train * (pct / 100.0))
        sub_idx = train_idx[:k_train]

        # Train ML Baseline
        ml = MLBaselineModel(seed=settings.physiq_seed)
        ml.fit(
            v_grid,
            data["curves"][sub_idx],
            data["irradiance"][sub_idx],
            data["temperature"][sub_idx],
            data["labels"][sub_idx],
            data["params"][sub_idx],
        )
        ml_fwd = ml.predict_forward_batch(
            v_grid, data["irradiance"][test_h_idx], data["temperature"][test_h_idx]
        )
        ml_rmse = float(np.sqrt(np.mean((ml_fwd - data["curves"][test_h_idx]) ** 2)))
        ml_viol = compute_physical_violation_rate(
            v_grid, ml_fwd, data["irradiance"][test_h_idx], data["temperature"][test_h_idx]
        )
        ml_preds, _, _ = ml.diagnose_batch(
            v_grid,
            data["curves"][test_idx],
            data["irradiance"][test_idx],
            data["temperature"][test_idx],
        )
        ml_acc = float(accuracy_score(data["labels"][test_idx], ml_preds))
        ml_f1 = float(f1_score(data["labels"][test_idx], ml_preds, average="macro"))

        # Train PINN
        pinn = PINNModel(seed=settings.physiq_seed)
        pinn.fit(
            v_grid,
            data["curves"][sub_idx],
            data["irradiance"][sub_idx],
            data["temperature"][sub_idx],
            data["labels"][sub_idx],
            data["params"][sub_idx],
            epochs_fwd=40,
            epochs_inv=24,
        )
        pinn_fwd = pinn.predict_forward_batch(
            v_grid, data["irradiance"][test_h_idx], data["temperature"][test_h_idx]
        )
        pinn_rmse = float(np.sqrt(np.mean((pinn_fwd - data["curves"][test_h_idx]) ** 2)))
        pinn_viol = compute_physical_violation_rate(
            v_grid, pinn_fwd, data["irradiance"][test_h_idx], data["temperature"][test_h_idx]
        )
        pinn_preds, _, _ = pinn.diagnose_batch(
            v_grid,
            data["curves"][test_idx],
            data["irradiance"][test_idx],
            data["temperature"][test_idx],
        )
        pinn_acc = float(accuracy_score(data["labels"][test_idx], pinn_preds))
        pinn_f1 = float(f1_score(data["labels"][test_idx], pinn_preds, average="macro"))

        if pct == 100:
            pinn.save(ARTIFACTS_DIR / "pinn_weights.pt")

        runs[str(pct)] = {
            "n_train": k_train,
            "physics_only": {
                "rmse": round(phys_rmse, 4),
                "fault_accuracy": round(phys_acc, 4),
                "fault_f1": round(phys_f1, 4),
                "physical_violation_rate_pct": round(phys_viol, 3),
            },
            "ml_baseline": {
                "rmse": round(ml_rmse, 4),
                "fault_accuracy": round(ml_acc, 4),
                "fault_f1": round(ml_f1, 4),
                "physical_violation_rate_pct": round(ml_viol, 3),
            },
            "pinn": {
                "rmse": round(pinn_rmse, 4),
                "fault_accuracy": round(pinn_acc, 4),
                "fault_f1": round(pinn_f1, 4),
                "physical_violation_rate_pct": round(pinn_viol, 3),
            },
        }
        print(
            f"[{pct:3d}%] Physics Acc={phys_acc:.3f} RMSE={phys_rmse:.3f} Viol={phys_viol:.2f}% | "
            f"ML Acc={ml_acc:.3f} RMSE={ml_rmse:.3f} Viol={ml_viol:.2f}% | "
            f"PINN Acc={pinn_acc:.3f} RMSE={pinn_rmse:.3f} Viol={pinn_viol:.2f}%",
            flush=True,
        )

    results = {
        "dataset_size": n_total,
        "test_size": len(test_idx),
        "fractions_pct": fractions_pct,
        "elapsed_sec": round(time.time() - t0, 2),
        "runs": runs,
    }

    BENCHMARK_DIR.mkdir(parents=True, exist_ok=True)
    results_path = BENCHMARK_DIR / "results.json"
    with open(results_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    _save_plots(results, BENCHMARK_DIR / "plots")
    return results


if __name__ == "__main__":
    run_benchmark()
