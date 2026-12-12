#!/usr/bin/env python3
"""Independent exact-rational (fractions.Fraction) audit of v2-milp .mps, .sol, and VIPR v1.1 proofs."""

from __future__ import annotations

import hashlib
import json
import sys
from fractions import Fraction
from pathlib import Path

V2_ROOT = Path(__file__).resolve().parent.parent
DATASETS_DIR = V2_ROOT / "datasets"
RESULTS_DIR = V2_ROOT / "results"
RUDRA_DIR = RESULTS_DIR / "rudra"
RESIDUAL_TOL = 1e-9

EXPECTED_RUDRA_FILES = (
    "05-cnc-bar-cutting-milp.json",
    "05-cnc-bar-cutting-milp.sol",
    "05-cnc-bar-cutting-milp.vipr",
    "06-multiload-foundry-blend-milp.json",
    "06-multiload-foundry-blend-milp.sol",
    "06-multiload-foundry-blend-milp.vipr",
)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def parse_mps(path: Path) -> dict:
    """Parse free/fixed MPS into exact Fractions."""
    section = None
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
            tok = line.split()[0]
            if tok in ("NAME", "ROWS", "COLUMNS", "RHS", "BOUNDS", "RANGES", "ENDATA"):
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


def parse_sol(path: Path) -> tuple[dict[str, Fraction], float | None]:
    sol: dict[str, Fraction] = {}
    obj_claimed = None
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            if line.startswith("# Objective:"):
                obj_claimed = float(line.split(":", 1)[1].strip())
            continue
        k, v = line.split()
        sol[k] = Fraction(v)
    return sol, obj_claimed


def check_sol_against_mps(mps: dict, sol: dict[str, Fraction]) -> dict[str, float]:
    max_row_viol = Fraction(0)
    max_bnd_viol = Fraction(0)
    max_int_viol = Fraction(0)

    obj_exact = Fraction(0)
    for c in mps["col_order"]:
        x = sol.get(c, Fraction(0))
        obj_exact += mps["cols"][c].get(mps["obj_name"], Fraction(0)) * x
        if mps["lb"][c] is not None and x < mps["lb"][c]:
            max_bnd_viol = max(max_bnd_viol, mps["lb"][c] - x)
        if mps["ub"][c] is not None and x > mps["ub"][c]:
            max_bnd_viol = max(max_bnd_viol, x - mps["ub"][c])
        if mps["col_is_int"][c]:
            frac_part = abs(x - Fraction(round(float(x))))
            max_int_viol = max(max_int_viol, frac_part)

    for r in mps["row_order"]:
        lhs = Fraction(0)
        for c in mps["col_order"]:
            coeff = mps["cols"][c].get(r, Fraction(0))
            if coeff:
                lhs += coeff * sol.get(c, Fraction(0))
        sense = mps["row_sense"][r]
        b = mps["rhs"][r]
        if sense == "L" and lhs > b:
            max_row_viol = max(max_row_viol, lhs - b)
        elif sense == "G" and lhs < b:
            max_row_viol = max(max_row_viol, b - lhs)
        elif sense == "E" and lhs != b:
            max_row_viol = max(max_row_viol, abs(lhs - b))

    return {
        "obj_exact": float(obj_exact),
        "max_row_viol": float(max_row_viol),
        "max_bnd_viol": float(max_bnd_viol),
        "max_int_viol": float(max_int_viol),
    }


def verify_vipr(vipr_path: Path, mps: dict) -> dict:
    lines = [
        ln.strip()
        for ln in vipr_path.read_text(encoding="utf-8").splitlines()
        if ln.strip() and not ln.strip().startswith("%")
    ]
    it = iter(lines)

    def nxt() -> str:
        return next(it)

    ver_line = nxt().split()
    assert ver_line[0] == "VER", f"Expected VER, got {ver_line}"
    version = ver_line[1]

    var_hdr = nxt().split()
    assert var_hdr[0] == "VAR"
    n_vars = int(var_hdr[1])
    vipr_vars = [nxt() for _ in range(n_vars)]

    int_hdr = nxt().split()
    assert int_hdr[0] == "INT"
    n_int = int(int_hdr[1])
    vipr_ints = {int(nxt()) for _ in range(n_int)}

    obj_hdr = nxt().split()
    assert obj_hdr[0] == "OBJ"
    obj_sense = obj_hdr[1]
    obj_tokens = nxt().split()
    obj_nnz = int(obj_tokens[0])
    obj_vec = {
        int(obj_tokens[1 + 2 * k]): Fraction(obj_tokens[2 + 2 * k])
        for k in range(obj_nnz)
    }

    con_hdr = nxt().split()
    assert con_hdr[0] == "CON"
    n_con, _n_bnds = int(con_hdr[1]), int(con_hdr[2])

    constraints = []
    for _ in range(n_con):
        toks = nxt().split()
        cname, sense, rhs_val = toks[0], toks[1], Fraction(toks[2])
        nnz = int(toks[3])
        vec = {int(toks[4 + 2 * k]): Fraction(toks[5 + 2 * k]) for k in range(nnz)}
        constraints.append(
            {"name": cname, "sense": sense, "rhs": rhs_val, "vec": vec, "asm": frozenset()}
        )

    mps_var_mismatch = vipr_vars != mps["col_order"]
    mps_int_set = {i for i, c in enumerate(mps["col_order"]) if mps["col_is_int"][c]}
    int_mismatch = vipr_ints != mps_int_set

    mps_obj_vec = {
        i: mps["cols"][c].get(mps["obj_name"], Fraction(0))
        for i, c in enumerate(mps["col_order"])
        if mps["cols"][c].get(mps["obj_name"], Fraction(0)) != 0
    }
    obj_mismatch = (obj_vec != mps_obj_vec) or (obj_sense != "min")

    expected_con = []
    for r in mps["row_order"]:
        v = {
            i: mps["cols"][c].get(r, Fraction(0))
            for i, c in enumerate(mps["col_order"])
            if mps["cols"][c].get(r, Fraction(0)) != 0
        }
        expected_con.append((mps["row_sense"][r], mps["rhs"][r], v))
    for i, c in enumerate(mps["col_order"]):
        if mps["lb"][c] is not None:
            expected_con.append(("G", mps["lb"][c], {i: Fraction(1)}))
        if mps["ub"][c] is not None:
            expected_con.append(("L", mps["ub"][c], {i: Fraction(1)}))

    vipr_con_tuples = [(c["sense"], c["rhs"], c["vec"]) for c in constraints]
    con_mismatch = vipr_con_tuples != expected_con

    rtp_toks = nxt().split()
    assert rtp_toks[0] == "RTP" and rtp_toks[1] == "range"
    rtp_lb = None if rtp_toks[2] in ("-inf", "inf") else Fraction(rtp_toks[2])
    rtp_ub = None if rtp_toks[3] in ("inf", "-inf") else Fraction(rtp_toks[3])

    sol_hdr = nxt().split()
    assert sol_hdr[0] == "SOL"
    n_sol = int(sol_hdr[1])
    sol_checks = []
    for _ in range(n_sol):
        toks = nxt().split()
        sname = toks[0]
        nnz = int(toks[1])
        svec = {int(toks[2 + 2 * k]): Fraction(toks[3 + 2 * k]) for k in range(nnz)}
        ok = True
        for i in vipr_ints:
            if svec.get(i, Fraction(0)).denominator != 1:
                ok = False
        for c in constraints:
            val = sum(coeff * svec.get(idx, Fraction(0)) for idx, coeff in c["vec"].items())
            if c["sense"] == "G" and val < c["rhs"]:
                ok = False
            elif c["sense"] == "L" and val > c["rhs"]:
                ok = False
            elif c["sense"] == "E" and val != c["rhs"]:
                ok = False
        sobj = sum(coeff * svec.get(idx, Fraction(0)) for idx, coeff in obj_vec.items())
        sol_checks.append((sname, ok, sobj))

    der_hdr = nxt().split()
    assert der_hdr[0] == "DER"
    n_der = int(der_hdr[1])

    der_errors: list[str] = []
    for _step_idx in range(n_der):
        toks = nxt().split()
        brace_l = toks.index("{")
        brace_r = toks.index("}")
        name = toks[0]
        sense = toks[1]
        rhs_val = Fraction(toks[2])
        if toks[3] == "OBJ":
            lhs_vec = dict(obj_vec)
        else:
            nnz = int(toks[3])
            lhs_vec = {int(toks[4 + 2 * k]): Fraction(toks[5 + 2 * k]) for k in range(nnz)}

        reason = toks[brace_l + 1 : brace_r]
        rtype = reason[0]
        cur_idx = len(constraints)

        if rtype == "asm":
            constraints.append(
                {
                    "name": name,
                    "sense": sense,
                    "rhs": rhs_val,
                    "vec": lhs_vec,
                    "asm": frozenset([cur_idx]),
                }
            )
        elif rtype == "lin":
            k_terms = int(reason[1])
            comb_vec: dict[int, Fraction] = {}
            comb_rhs = Fraction(0)
            comb_asm: set[int] = set()
            valid_signs = True
            for t in range(k_terms):
                ref_idx = int(reason[2 + 2 * t])
                mult = Fraction(reason[3 + 2 * t])
                prem = constraints[ref_idx]
                comb_asm |= prem["asm"]
                if sense == "G":
                    if prem["sense"] == "G" and mult < 0:
                        valid_signs = False
                    if prem["sense"] == "L" and mult > 0:
                        valid_signs = False
                elif sense == "L":
                    if prem["sense"] == "L" and mult < 0:
                        valid_signs = False
                    if prem["sense"] == "G" and mult > 0:
                        valid_signs = False
                for v_i, c_v in prem["vec"].items():
                    nv = comb_vec.get(v_i, Fraction(0)) + mult * c_v
                    if nv == 0:
                        comb_vec.pop(v_i, None)
                    else:
                        comb_vec[v_i] = nv
                comb_rhs += mult * prem["rhs"]

            rhs_ok = (
                (comb_rhs >= rhs_val)
                if sense == "G"
                else ((comb_rhs <= rhs_val) if sense == "L" else (comb_rhs == rhs_val))
            )
            if not valid_signs or comb_vec != lhs_vec or not rhs_ok:
                der_errors.append(
                    f"Step {cur_idx} ({name}) lin failed: "
                    f"signs={valid_signs}, vec_eq={comb_vec == lhs_vec}, rhs_ok={rhs_ok}"
                )
            constraints.append(
                {
                    "name": name,
                    "sense": sense,
                    "rhs": rhs_val,
                    "vec": lhs_vec,
                    "asm": frozenset(comb_asm),
                }
            )
        elif rtype == "uns":
            def is_absurd(c: dict) -> bool:
                if c["vec"]:
                    return False
                if c["sense"] == "G":
                    return c["rhs"] > 0
                if c["sense"] == "L":
                    return c["rhs"] < 0
                return c["rhs"] != 0

            i1, a1, i2, a2 = int(reason[1]), int(reason[2]), int(reason[3]), int(reason[4])
            c1, c2 = constraints[i1], constraints[i2]
            ca1, ca2 = constraints[a1], constraints[a2]
            comp_ok = (
                ca1["vec"] == ca2["vec"]
                and all(
                    idx in vipr_ints and coeff.denominator == 1
                    for idx, coeff in ca1["vec"].items()
                )
                and (
                    (ca1["sense"] == "L" and ca2["sense"] == "G" and ca2["rhs"] - ca1["rhs"] == 1)
                    or (ca1["sense"] == "G" and ca2["sense"] == "L" and ca1["rhs"] - ca2["rhs"] == 1)
                )
            )
            b1_ok = is_absurd(c1) or (
                c1["vec"] == lhs_vec
                and c1["sense"] == sense
                and ((c1["rhs"] >= rhs_val) if sense == "G" else (c1["rhs"] <= rhs_val))
            )
            b2_ok = is_absurd(c2) or (
                c2["vec"] == lhs_vec
                and c2["sense"] == sense
                and ((c2["rhs"] >= rhs_val) if sense == "G" else (c2["rhs"] <= rhs_val))
            )
            if not comp_ok or not b1_ok or not b2_ok:
                der_errors.append(
                    f"Step {cur_idx} ({name}) uns failed: comp={comp_ok}, b1={b1_ok}, b2={b2_ok}"
                )
            new_asm = (c1["asm"] - {a1}) | (c2["asm"] - {a2})
            constraints.append(
                {
                    "name": name,
                    "sense": sense,
                    "rhs": rhs_val,
                    "vec": lhs_vec,
                    "asm": frozenset(new_asm),
                }
            )
        else:
            der_errors.append(f"Step {cur_idx} ({name}) unknown rule: {rtype}")

    last = constraints[-1]
    proves_lb = (
        last["sense"] == "G"
        and last["vec"] == obj_vec
        and len(last["asm"]) == 0
        and rtp_lb is not None
        and last["rhs"] >= rtp_lb
    )
    proves_exact_opt = (
        proves_lb
        and rtp_ub is not None
        and rtp_lb == rtp_ub
        and any(ok and sobj == rtp_ub for _, ok, sobj in sol_checks)
    )

    return {
        "version": version,
        "problem_equivalence": not (mps_var_mismatch or int_mismatch or obj_mismatch or con_mismatch),
        "mismatch_flags": {
            "vars": mps_var_mismatch,
            "ints": int_mismatch,
            "obj": obj_mismatch,
            "con": con_mismatch,
        },
        "rtp_lb_exact": rtp_lb,
        "rtp_ub_exact": rtp_ub,
        "sol_count": n_sol,
        "sol_checks": [(sname, ok, float(sobj)) for sname, ok, sobj in sol_checks],
        "der_count": n_der,
        "der_errors": der_errors,
        "last_step_assumptions": len(last["asm"]),
        "proves_lb": proves_lb,
        "proves_exact_opt": proves_exact_opt,
    }


def verify_sha256sums() -> list[str]:
    failures: list[str] = []
    sums_path = RUDRA_DIR / "SHA256SUMS.txt"
    if not sums_path.exists():
        return [f"Missing {sums_path}"]

    recorded: dict[str, str] = {}
    for line in sums_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        digest, fname = line.split(None, 1)
        recorded[fname.strip()] = digest.strip()

    print("=== 1. FILE SHA-256 CHECK (SHA256SUMS.txt) ===")
    for fname in EXPECTED_RUDRA_FILES:
        fpath = RUDRA_DIR / fname
        if not fpath.exists():
            failures.append(f"Missing Rudra artifact: {fname}")
            continue
        actual = sha256_file(fpath)
        exp = recorded.get(fname)
        ok = exp == actual
        print(f"  {fname}: {actual} [{'OK' if ok else f'MISMATCH expected {exp}'}]")
        if not ok:
            failures.append(f"SHA-256 mismatch for {fname}: expected {exp}, got {actual}")

    print(
        "  Note: bam5_sha256_merkle_seal in Rudra .json is an internal solver Merkle seal, "
        "not a file-level sha256sum."
    )
    return failures


def main() -> int:
    failures = verify_sha256sums()

    highs_path = RESULTS_DIR / "highs-milp-results.json"
    if not highs_path.exists():
        print(f"ERROR: Missing {highs_path}. Run solve_milp_highs.py first.", file=sys.stderr)
        return 1

    highs_data = json.loads(highs_path.read_text(encoding="utf-8"))
    highs_map = {inst["file"]: inst for inst in highs_data["instances"]}

    cases = [
        ("05-cnc-bar-cutting-milp", Fraction(8845), "alternate optimal .sol"),
        ("06-multiload-foundry-blend-milp", Fraction(4394530065, 343334), "matches HiGHS vector"),
    ]

    for stem, expected_rtp_exact, cert_note in cases:
        mps_file = f"{stem}.mps"
        print(f"\n=== 2. EXACT-RATIONAL AUDIT: {mps_file} ===")
        mps = parse_mps(DATASETS_DIR / mps_file)
        sol, _ = parse_sol(RUDRA_DIR / f"{stem}.sol")
        r_json = json.loads((RUDRA_DIR / f"{stem}.json").read_text(encoding="utf-8"))
        highs_inst = highs_map[mps_file]

        sol_audit = check_sol_against_mps(mps, sol)
        vipr_audit = verify_vipr(RUDRA_DIR / f"{stem}.vipr", mps)

        rel_diff = abs(sol_audit["obj_exact"] - highs_inst["milpOpt"]) / max(
            1.0, abs(highs_inst["milpOpt"])
        )
        ref_sol = highs_inst["nonzeroSolution"]
        sol_diffs = [
            c
            for c in mps["col_order"]
            if abs(float(sol.get(c, 0)) - float(ref_sol.get(c, 0.0))) > 1e-5
        ]

        print(
            f"  [SOL vs MPS] rudra_exact={sol_audit['obj_exact']:.6f}, "
            f"highs_ref={highs_inst['milpOpt']:.6f}, rel_diff={rel_diff:.2e}"
        )
        print(
            f"  [SOL RESIDUALS] max_row={sol_audit['max_row_viol']:.2e}, "
            f"max_bnd={sol_audit['max_bnd_viol']:.2e}, max_int={sol_audit['max_int_viol']:.2e}"
        )
        print(f"  [VECTOR DIFF vs HiGHS] {len(sol_diffs)} vars differ: {sol_diffs}")
        print(
            f"  [TIMING (separate hosts)] HiGHS ({highs_data['environment']['machine']}) "
            f"median={highs_inst['medianMs']:.3f} ms | "
            f"Rudra (self-reported Ryzen 5 8600G) elapsed_ms={r_json['elapsed_ms']:.3f} ms"
        )

        lb_str = str(float(vipr_audit["rtp_lb_exact"])) if vipr_audit["rtp_lb_exact"] is not None else "-inf"
        ub_str = str(float(vipr_audit["rtp_ub_exact"])) if vipr_audit["rtp_ub_exact"] is not None else "inf"
        print(
            f"  [VIPR v{vipr_audit['version']}] equiv={vipr_audit['problem_equivalence']}, "
            f"RTP=[{lb_str}, {ub_str}], DER={vipr_audit['der_count']}, "
            f"der_errors={len(vipr_audit['der_errors'])}, last_asm={vipr_audit['last_step_assumptions']}, "
            f"proves_lb={vipr_audit['proves_lb']}, proves_exact_opt={vipr_audit['proves_exact_opt']}"
        )

        if max(sol_audit["max_row_viol"], sol_audit["max_bnd_viol"], sol_audit["max_int_viol"]) > RESIDUAL_TOL:
            failures.append(f"{stem}: .sol residual exceeds {RESIDUAL_TOL}")
        if rel_diff > RESIDUAL_TOL:
            failures.append(f"{stem}: .sol objective differs from HiGHS by {rel_diff:.3e}")
        if vipr_audit["version"] != "1.1":
            failures.append(f"{stem}: expected VIPR 1.1, got {vipr_audit['version']}")
        if not vipr_audit["problem_equivalence"]:
            failures.append(f"{stem}: VIPR problem mismatch {vipr_audit['mismatch_flags']}")
        if vipr_audit["der_errors"]:
            failures.append(f"{stem}: VIPR DER errors: {vipr_audit['der_errors'][:3]}")
        if vipr_audit["last_step_assumptions"] != 0:
            failures.append(f"{stem}: VIPR final step has {vipr_audit['last_step_assumptions']} undischarged assumptions")
        if not vipr_audit["proves_lb"]:
            failures.append(f"{stem}: VIPR failed to prove lower bound")

        if vipr_audit["rtp_lb_exact"] != expected_rtp_exact or vipr_audit["rtp_ub_exact"] != expected_rtp_exact:
            failures.append(
                f"{stem}: expected RTP [{expected_rtp_exact}, {expected_rtp_exact}], "
                f"got [{vipr_audit['rtp_lb_exact']}, {vipr_audit['rtp_ub_exact']}]"
            )
        if not vipr_audit["proves_exact_opt"]:
            failures.append(f"{stem}: expected proves_exact_opt=True")
        print(
            f"  [CERT SCOPE] Full MILP VIPR v1.1 Certified "
            f"([{expected_rtp_exact}, {expected_rtp_exact}], {cert_note})."
        )

    if failures:
        print("\nAUDIT FAILED:", file=sys.stderr)
        for f in failures:
            print(f"  - {f}", file=sys.stderr)
        return 1

    print("\nALL V2-MILP EXACT-RATIONAL CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
