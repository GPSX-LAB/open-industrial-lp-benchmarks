#!/usr/bin/env python3
"""Benchmark runner using SciPy's HiGHS LP solver across all industrial datasets."""

import json
import statistics
import time
from pathlib import Path
from scipy.optimize import linprog

ROOT = Path(__file__).resolve().parent.parent
DATASETS_DIR = ROOT / "datasets"
RESULTS_DIR = ROOT / "results"
ITERATIONS = 50


def compute_max_violation(dataset: dict, x: list[float]) -> float:
    max_viol = 0.0
    for idx, var in enumerate(dataset["variables"]):
        val = x[idx]
        if val < var["min"]:
            max_viol = max(max_viol, var["min"] - val)
        if var["max"] is not None and val > var["max"]:
            max_viol = max(max_viol, val - var["max"])

    for c in dataset.get("leConstraints", []):
        lhs = sum(a * b for a, b in zip(c["coeffs"], x))
        if lhs > c["rhs"]:
            max_viol = max(max_viol, lhs - c["rhs"])

    for c in dataset.get("eqConstraints", []):
        lhs = sum(a * b for a, b in zip(c["coeffs"], x))
        max_viol = max(max_viol, abs(lhs - c["rhs"]))

    return float(max_viol)


def solve_dataset(path: Path) -> dict:
    dataset = json.loads(path.read_text(encoding="utf-8"))
    c = [v["cost"] for v in dataset["variables"]]
    bounds = [(v["min"], v["max"]) for v in dataset["variables"]]
    a_ub = [row["coeffs"] for row in dataset.get("leConstraints", [])] or None
    b_ub = [row["rhs"] for row in dataset.get("leConstraints", [])] or None
    a_eq = [row["coeffs"] for row in dataset.get("eqConstraints", [])] or None
    b_eq = [row["rhs"] for row in dataset.get("eqConstraints", [])] or None

    # Warm-up run
    res = linprog(c, A_ub=a_ub, b_ub=b_ub, A_eq=a_eq, b_eq=b_eq, bounds=bounds, method="highs")
    if not res.success:
        raise RuntimeError(f"HiGHS failed on {dataset['id']}: {res.message}")

    timings_ms = []
    for _ in range(ITERATIONS):
        t0 = time.perf_counter()
        res = linprog(c, A_ub=a_ub, b_ub=b_ub, A_eq=a_eq, b_eq=b_eq, bounds=bounds, method="highs")
        t1 = time.perf_counter()
        timings_ms.append((t1 - t0) * 1000.0)

    x = [float(v) for v in res.x]
    obj = float(res.fun)
    max_viol = compute_max_violation(dataset, x)
    naive_cost = float(dataset["naiveBaselineCost"])
    savings_abs = naive_cost - obj
    savings_pct = (savings_abs / naive_cost) * 100.0 if naive_cost > 0 else 0.0

    return {
        "id": dataset["id"],
        "name": dataset["name"],
        "vertical": dataset["vertical"],
        "unit": dataset["unit"],
        "numVars": len(c),
        "numConstraints": len(dataset.get("leConstraints", [])) + len(dataset.get("eqConstraints", [])) + 2 * len(c),
        "status": "OPTIMAL",
        "objectiveValue": obj,
        "naiveBaselineCost": naive_cost,
        "savingsAbs": savings_abs,
        "savingsPct": savings_pct,
        "medianMs": statistics.median(timings_ms),
        "p95Ms": sorted(timings_ms)[int(0.95 * (len(timings_ms) - 1))],
        "maxViolation": max_viol,
        "x": x,
    }


def main() -> None:
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    dataset_files = sorted(DATASETS_DIR.glob("*.json"))
    if not dataset_files:
        raise RuntimeError("No dataset JSON files found")

    results = [solve_dataset(p) for p in dataset_files]
    out_path = RESULTS_DIR / "highs-results.json"
    out_path.write_text(
        json.dumps({"solver": "scipy-highs", "iterations": ITERATIONS, "results": results}, indent=2),
        encoding="utf-8",
    )

    print(f"SciPy HiGHS benchmark complete ({len(results)} datasets, {ITERATIONS} iters each):")
    for r in results:
        print(
            f"  - {r['id']}: opt={r['objectiveValue']:.4f} {r['unit']} "
            f"(saves {r['savingsPct']:.2f}% vs naive {r['naiveBaselineCost']:.2f}), "
            f"median={r['medianMs']:.3f} ms, max_viol={r['maxViolation']:.2e}"
        )


if __name__ == "__main__":
    main()
