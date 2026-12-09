#!/usr/bin/env python3
"""Solve v2-milp MPS benchmarks using SciPy HiGHS (warm-up + 20 runs) and assert residuals <= 1e-9."""

from __future__ import annotations

import json
import platform
import statistics
import time
from fractions import Fraction
from pathlib import Path

import numpy as np
import scipy
from scipy.optimize import Bounds, LinearConstraint, milp

V2_ROOT = Path(__file__).resolve().parent.parent
DATASETS_DIR = V2_ROOT / "datasets"
RESULTS_DIR = V2_ROOT / "results"
ITERATIONS = 20
RESIDUAL_TOL = 1e-9


def parse_mps(path: Path) -> dict:
    """Parse free/fixed MPS into exact Fractions."""
    section = None
    model_name = path.stem
    row_sense: dict[str, str] = {}
    row_order: list[str] = []
    obj_name = None
    cols: dict[str, dict[str, Fraction]] = {}
    col_order: list[str] = []
    col_is_int: dict[str, bool] = {}
    in_int = False
    rhs: dict[str, Fraction] = {}
    lb: dict[str, Fraction | None] = {}
    ub: dict[str, Fraction | None] = {}

    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.rstrip()
        if not line or line.startswith("*"):
            continue
        if not line[0].isspace():
            parts = line.split()
            tok = parts[0]
            if tok in ("NAME", "ROWS", "COLUMNS", "RHS", "BOUNDS", "RANGES", "ENDATA"):
                if tok == "NAME" and len(parts) > 1:
                    model_name = parts[1]
                section = tok
                continue

        parts = line.split()
        if section == "ROWS":
            sense, rname = parts[0], parts[1]
            row_sense[rname] = sense
            if sense == "N" and obj_name is None:
                obj_name = rname
            elif sense in ("L", "G", "E"):
                row_order.append(rname)
        elif section == "COLUMNS":
            if len(parts) >= 3 and parts[1] == "'MARKER'":
                if parts[2] == "'INTORG'":
                    in_int = True
                elif parts[2] == "'INTEND'":
                    in_int = False
                continue
            cname = parts[0]
            if cname not in cols:
                cols[cname] = {}
                col_order.append(cname)
                col_is_int[cname] = in_int
                lb[cname] = Fraction(0)
                ub[cname] = None
            i = 1
            while i + 1 < len(parts):
                rname, val = parts[i], Fraction(parts[i + 1])
                cols[cname][rname] = cols[cname].get(rname, Fraction(0)) + val
                i += 2
        elif section == "RHS":
            i = 1
            while i + 1 < len(parts):
                rname, val = parts[i], Fraction(parts[i + 1])
                rhs[rname] = rhs.get(rname, Fraction(0)) + val
                i += 2
        elif section == "BOUNDS":
            btype, _, cname = parts[0], parts[1], parts[2]
            val = Fraction(parts[3]) if len(parts) > 3 else None
            if btype in ("LI", "UI", "BV"):
                col_is_int[cname] = True
            if btype in ("LO", "LI"):
                lb[cname] = val
            elif btype in ("UP", "UI"):
                ub[cname] = val
            elif btype == "FX":
                lb[cname] = val
                ub[cname] = val
            elif btype == "FR":
                lb[cname] = None
                ub[cname] = None
            elif btype == "BV":
                lb[cname] = Fraction(0)
                ub[cname] = Fraction(1)
            else:
                raise ValueError(f"Unsupported MPS bound type: {btype}")

    return {
        "model_name": model_name,
        "obj_name": obj_name,
        "row_order": row_order,
        "row_sense": row_sense,
        "col_order": col_order,
        "col_is_int": col_is_int,
        "cols": cols,
        "rhs": {r: rhs.get(r, Fraction(0)) for r in row_order},
        "lb": lb,
        "ub": ub,
    }


def compute_residuals(mps: dict, x_vec: np.ndarray) -> tuple[float, float, float]:
    """Compute exact-Fraction residuals of a float solution against parsed MPS."""
    x_map = {c: Fraction(float(x_vec[i])) for i, c in enumerate(mps["col_order"])}
    max_row = Fraction(0)
    max_bnd = Fraction(0)
    max_int = Fraction(0)

    for c in mps["col_order"]:
        x = x_map[c]
        if mps["lb"][c] is not None and x < mps["lb"][c]:
            max_bnd = max(max_bnd, mps["lb"][c] - x)
        if mps["ub"][c] is not None and x > mps["ub"][c]:
            max_bnd = max(max_bnd, x - mps["ub"][c])
        if mps["col_is_int"][c]:
            max_int = max(max_int, abs(x - Fraction(round(float(x)))))

    for r in mps["row_order"]:
        lhs = Fraction(0)
        for c in mps["col_order"]:
            coeff = mps["cols"][c].get(r, Fraction(0))
            if coeff:
                lhs += coeff * x_map[c]
        sense = mps["row_sense"][r]
        b = mps["rhs"][r]
        if sense == "L" and lhs > b:
            max_row = max(max_row, lhs - b)
        elif sense == "G" and lhs < b:
            max_row = max(max_row, b - lhs)
        elif sense == "E" and lhs != b:
            max_row = max(max_row, abs(lhs - b))

    return float(max_row), float(max_bnd), float(max_int)


def solve_mps(path: Path) -> dict:
    mps = parse_mps(path)
    n = len(mps["col_order"])
    m = len(mps["row_order"])
    c_idx = {c: i for i, c in enumerate(mps["col_order"])}

    c_vec = np.array(
        [float(mps["cols"][c].get(mps["obj_name"], 0)) for c in mps["col_order"]],
        dtype=float,
    )
    integrality = np.array(
        [1 if mps["col_is_int"][c] else 0 for c in mps["col_order"]],
        dtype=int,
    )
    lb = np.array(
        [float(mps["lb"][c]) if mps["lb"][c] is not None else -np.inf for c in mps["col_order"]],
        dtype=float,
    )
    ub = np.array(
        [float(mps["ub"][c]) if mps["ub"][c] is not None else np.inf for c in mps["col_order"]],
        dtype=float,
    )

    A = np.zeros((m, n), dtype=float)
    r_lb = np.full(m, -np.inf, dtype=float)
    r_ub = np.full(m, np.inf, dtype=float)
    for r_i, r in enumerate(mps["row_order"]):
        for col in mps["col_order"]:
            val = mps["cols"][col].get(r, 0)
            if val:
                A[r_i, c_idx[col]] = float(val)
        b = float(mps["rhs"][r])
        sense = mps["row_sense"][r]
        if sense == "L":
            r_ub[r_i] = b
        elif sense == "G":
            r_lb[r_i] = b
        elif sense == "E":
            r_lb[r_i] = b
            r_ub[r_i] = b

    cons = LinearConstraint(A, r_lb, r_ub)
    bnds = Bounds(lb, ub)

    lp_res = milp(c=c_vec, integrality=np.zeros_like(integrality), bounds=bnds, constraints=cons)
    if not lp_res.success:
        raise RuntimeError(f"HiGHS LP relaxation failed on {path.name}: {lp_res.message}")
    lp_opt = float(lp_res.fun)

    warm = milp(c=c_vec, integrality=integrality, bounds=bnds, constraints=cons)
    if not warm.success:
        raise RuntimeError(f"HiGHS MILP warm-up failed on {path.name}: {warm.message}")

    timings_ms: list[float] = []
    res = warm
    for _ in range(ITERATIONS):
        t0 = time.perf_counter()
        res = milp(c=c_vec, integrality=integrality, bounds=bnds, constraints=cons)
        t1 = time.perf_counter()
        if not res.success:
            raise RuntimeError(f"HiGHS MILP timed run failed on {path.name}: {res.message}")
        timings_ms.append((t1 - t0) * 1000.0)

    milp_opt = float(res.fun)
    max_row, max_bnd, max_int = compute_residuals(mps, res.x)
    if max(max_row, max_bnd, max_int) > RESIDUAL_TOL:
        raise AssertionError(
            f"{path.name} exceeded residual tolerance {RESIDUAL_TOL}: "
            f"row={max_row:.3e}, bnd={max_bnd:.3e}, int={max_int:.3e}"
        )

    gap_abs = milp_opt - lp_opt
    gap_pct = (gap_abs / lp_opt) * 100.0 if lp_opt != 0 else 0.0

    nonzero_sol: dict[str, float | int] = {}
    for i, c in enumerate(mps["col_order"]):
        val = float(res.x[i])
        if abs(val) > 1e-9:
            if mps["col_is_int"][c]:
                nonzero_sol[c] = int(round(val))
            else:
                nonzero_sol[c] = round(val, 6)

    sorted_timings = sorted(timings_ms)
    return {
        "file": path.name,
        "name": mps["model_name"],
        "numVars": n,
        "numIntOrBinVars": int(np.sum(integrality)),
        "numConstraints": m,
        "lpRelaxationOpt": round(lp_opt, 6),
        "milpOpt": round(milp_opt, 6),
        "integralityGapAbs": round(gap_abs, 6),
        "integralityGapPct": round(gap_pct, 4),
        "maxRowViolation": max_row,
        "maxBoundViolation": max_bnd,
        "maxIntegralityViolation": max_int,
        "medianMs": round(statistics.median(timings_ms), 3),
        "p95Ms": round(sorted_timings[int(0.95 * (len(sorted_timings) - 1))], 3),
        "nonzeroSolution": nonzero_sol,
    }


def main() -> None:
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    mps_files = sorted(DATASETS_DIR.glob("*.mps"))
    if not mps_files:
        raise RuntimeError(f"No .mps files found in {DATASETS_DIR}")

    instances = [solve_mps(p) for p in mps_files]
    payload = {
        "suite": "open-industrial-lp-benchmarks/v2-milp",
        "solver": "scipy.optimize.milp (HiGHS)",
        "iterations": ITERATIONS,
        "environment": {
            "platform": platform.platform(),
            "machine": platform.machine(),
            "python": platform.python_version(),
            "scipy": scipy.__version__,
            "numpy": np.__version__,
        },
        "instances": instances,
    }
    out_path = RESULTS_DIR / "highs-milp-results.json"
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    print(
        f"SciPy HiGHS MILP benchmark complete ({len(instances)} instances, "
        f"warm-up + {ITERATIONS} runs on {platform.machine()} / Python {platform.python_version()} / SciPy {scipy.__version__}):"
    )
    for r in instances:
        print(
            f"  - {r['file']}: LP={r['lpRelaxationOpt']:.4f}, MILP={r['milpOpt']:.6f} "
            f"(+{r['integralityGapPct']:.2f}%), median={r['medianMs']:.3f} ms, p95={r['p95Ms']:.3f} ms, "
            f"max_viol={max(r['maxRowViolation'], r['maxBoundViolation'], r['maxIntegralityViolation']):.2e}"
        )


if __name__ == "__main__":
    main()
