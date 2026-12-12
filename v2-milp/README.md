# v2-milp: Industrial MILP Benchmarks & Exact-Rational VIPR v1.1 Audit

While v1 benchmarks allow fractional amounts, real shifts must round bar cuts to whole 6 m stock (`05-cnc-bar-cutting-milp.mps`). They also schedule consecutive furnace heats under shared scrap caps, minimum feeder loads, and pallet lots (`06-multiload-foundry-blend-milp.mps`).

Two MILP instances under [`v2-milp/`](./README.md) extend [`open-industrial-lp-benchmarks`](../README.md) into discrete shift schedules. Each cross-checks **SciPy HiGHS** (`scipy.optimize.milp`) against **Rudra C++20 Engine** ([`rudra-core-infra/Rudra-Engine-Benchmarks`](https://github.com/rudra-core-infra/Rudra-Engine-Benchmarks)).

Both `.mps` files use standard MPS (`INTORG`/`INTEND`, `LI`/`UI`/`BV` bounds, exact decimals). They encode semi-continuous minimums with binary indicators instead of `SC` dialects, enabling `fractions.Fraction` parsing and VIPR v1.1 checks.

---

## Problem Formulations

1. **`05-cnc-bar-cutting-milp.mps`** (`CNC_BAR_MILP`, 11 general integer vars, 4 rows)
   - Integer cutting-stock extension of [`05-cnc-bar-cutting-patterns.json`](../datasets/05-cnc-bar-cutting-patterns.json).
   - 11 integer bar-cutting pattern counts (`P01`..`P11` in `0..200`, `$145/bar`) covering 4 cut-length demands (`>= 45, 60, 80, 95` pcs from `6000 mm` stainless bar stock).
   - LP relaxation: **`$8825.8681`** (`60.868` fractional bars) -> Integer MILP optimum: **`$8845.0000`** (`61` whole bars, integrality gap `+0.22%`).

2. **`06-multiload-foundry-blend-milp.mps`** (`FOUNDRY_3HEAT`, 45 vars: 21 binary, 3 integer, 21 continuous; 75 rows)
   - Anonymized 3-heat induction furnace shift schedule (`H1 = 10t`, `H2 = 12t`, `H3 = 8t`, based on [`01-foundry-gray-iron-a48.json`](../datasets/01-foundry-gray-iron-a48.json)) with tightened per-heat `C/Si/Mn/S/P` chemistry limits.
   - Cross-heat coupling: shared shift yard caps on busheling steel scrap (`<= 11.5t`), returns (`<= 8.5t`), and borings briquettes (`<= 2.8t`).
   - Semi-continuous minimums & discrete lots: `Y_Hh_Mm` (`BV`) enforces `0` or `[L, U]` active charge per material (setup fees `$18–$35`). Integer lots add `PAL_M5` (`0.20t`), `PAL_M6` (`0.10t`), and `PAL_M7` (`0.05t`).
   - LP relaxation: **`$12521.6809`** -> MILP optimum: **`$12799.5773`** (integrality gap `+$277.8964`, `+2.22%`).

---

## Exact-Rational Audit Findings

Audited from the raw `.mps` files using independent Python `fractions.Fraction` arithmetic (`v2-milp/benchmarks/verify_vipr.py`), checking `.sol` primal residuals, `.mps` <-> `.vipr` problem equivalence, `SOL` feasibility/integrality, and `DER` derivation steps (`lin` / `asm` / `uns`):

| Instance | HiGHS MILP Opt | Rudra `.sol` Exact Obj | `.sol` Max Residuals (Row / Bnd / Int) | VIPR v1.1 Audit Scope & Result |
| :--- | :---: | :---: | :---: | :--- |
| `05-cnc-bar-cutting-milp.mps` | `$8845.0000` | `$8845.0000` (alternate optimum: 5 pattern vars differ, same 61 bars) | `0.00e+0` / `0.00e+0` / `0.00e+0` | **Full MILP VIPR v1.1 Certified**: `RTP range [8845, 8845]`, `SOL` verified (`sol0 = 8845`), `206 DER` steps, `0` DER errors, `0` undischarged assumptions |
| `06-multiload-foundry-blend-milp.mps` | `$12799.577278` | `$12799.577278` (0 vars differ vs HiGHS) | `3.02e-14` / `0.00e+0` / `0.00e+0` | **Full MILP VIPR v1.1 Certified**: `RTP range [4394530065/343334, 4394530065/343334]` (`= 12799.577278`), `SOL` verified (`sol0`), `501 DER` steps (incl. 59 Farkas-infeasible branches), `0` DER errors, `0` undischarged assumptions |

> Note (2026-12-11 update): Roshan Singh supplied a patched multi-node B&B VIPR v1.1 certificate and refreshed `.sol` for `06-foundry`, upgrading both instances to full MILP optimality certification. The accompanying `06-multiload-foundry-blend-milp.json` retains the initial Rudra v7.5 run metadata (`vipr_der_steps: 1` and original BAM #5 seal `7cad6ea3...`) because the patch bundle refreshed `.sol` and `.vipr` only.

---

## Hardware & Timing Boundary

> **Cross-machine boundary:** Do not extrapolate wall-clock speedups across machines. Timings below were measured on different CPUs, operating systems, and runtime modes (Python `scipy.optimize.milp` 20-run median vs. Rudra single-run C++ CLI with VIPR proof emission).

| Solver | Host Hardware & Environment | Methodology | `05-cnc` Time | `06-foundry` Time |
| :--- | :--- | :--- | :---: | :---: |
| **SciPy HiGHS** (`scipy.optimize.milp`) | Apple M4 (`arm64`), macOS 26.7.3, Python `3.9.6`, SciPy `1.13.1` | 1 warm-up + 20 timed runs (`highs-milp-results.json`) | `0.388 ms` median (`0.469 ms` p95) | `72.538 ms` median (`73.961 ms` p95) |
| **SciPy HiGHS** (CI gate) | GitHub Actions `ubuntu-latest`, Python `3.12`, latest SciPy | Automated CI run on every push / PR ([`benchmark.yml`](../.github/workflows/benchmark.yml)) | Recomputed in CI | Recomputed in CI |
| **Rudra C++20 Engine** (`RUDRA-MILP-CERT-OMNI v7.5 (Stage A+B)`) | AMD Ryzen 5 8600G (self-reported in Rudra `.json`) | Single-run `elapsed_ms` incl. VIPR generation | `5.333 ms` | `1654.686 ms` |

---

## Artifact Integrity

Standard file-level SHA-256 digests for all six Rudra deliverables are published in [`results/rudra/SHA256SUMS.txt`](./results/rudra/SHA256SUMS.txt) and enforced by `verify_vipr.py`.

The `bam5_sha256_merkle_seal` field inside Rudra's `.json` and `.sol` outputs (`8ce8e4e1...` and `7cad6ea3...` in `.json`; updated `184fd369...` in the refreshed `06-foundry` `.sol`) is an **internal solver Merkle seal**. It is not the SHA-256 digest of any standalone `.json`, `.sol`, or `.vipr` file.

---

## Reproduce & Verify Locally

Requirements: Python 3.9+ with `scipy` and `numpy` installed (`verify_vipr.py` uses Python stdlib only).

```bash
# 1. Solve both .mps instances with SciPy HiGHS (warm-up + 20 runs, asserts residuals <= 1e-9)
python3 v2-milp/benchmarks/solve_milp_highs.py

# 2. Run independent exact-rational .sol + VIPR v1.1 + SHA256SUMS.txt audit
python3 v2-milp/benchmarks/verify_vipr.py

# 3. Verify standard file-level SHA-256 checksums directly
(cd v2-milp/results/rudra && shasum -a 256 -c SHA256SUMS.txt)
```
