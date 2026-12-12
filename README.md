# Open Industrial LP Benchmarks

[中文](./README.zh-CN.md) · [What It Is](#what-it-is) · [Why Use It](#why-use-it) · [What It Can Do](#what-it-can-do) · [What Is Working Today](#what-is-working-today) · [Run Online or Locally](#run-online-or-locally)

[![LP Benchmark Cross-Check](https://github.com/GPSX-LAB/open-industrial-lp-benchmarks/actions/workflows/benchmark.yml/badge.svg)](https://github.com/GPSX-LAB/open-industrial-lp-benchmarks/actions/workflows/benchmark.yml)
[![Live Browser Runner](https://img.shields.io/badge/Live_Runner-GitHub_Pages-1f6feb)](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)
[![License: MIT](https://img.shields.io/badge/License-MIT-3fb950.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/JS_Simplex-Zero_Dependencies-30363d)](./benchmarks/simplex-core.mjs)

> **Try it in your browser (no install):** [Live Runner (English)](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/) · [在线运行 (中文版)](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html) · [Coal H5 Demo](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/coal-h5.html). Load all 5 JSON datasets and inspect binding constraints and slack. Browse 5-slide visual walkthroughs, or edit material costs and bounds locally in your browser.

---

## What It Is

**Open Industrial LP Benchmarks** is an open test suite that replaces opaque Excel Solver sheets for factory blending and cutting. It includes 5 continuous LP datasets (foundry, coal, concrete, feed, CNC) and 2 discrete shift-schedule MILP instances. Every dataset cross-checks Python **SciPy HiGHS** against a plain JavaScript 2-Phase Simplex solver (`benchmarks/simplex-core.mjs`).

---

## Why Use It

This repo came out of working sessions with steel plants, coking plants, and engineering design institutes. Across those plants, daily material blending ran in Excel Solver workbooks. Two limits showed up quickly when scrap, alloy, or seam assays changed:

- **Silent infeasibility**: spreadsheets report no feasible mix without showing which bound locked the system.
- **Data boundary rules**: many plants cannot send raw-material prices or proprietary formulations to a cloud API or load large WASM binaries behind strict shop-floor proxies.

For single-plant formulations with 6 to 25 materials, a plain JS 2-Phase Simplex solver runs inside the browser tab. It uses Bland's anti-cycling rule, needs zero external packages, and makes no network requests.

---

## What It Can Do

- **Run 5 Industrial Blending & Cutting Benchmarks**: Test foundry iron charges, thermal coal blends, ready-mix concrete, broiler feed, and 6000 mm stainless bar cutting under standard industry limits.
- **Inspect Binding Constraints & Slack**: See which chemical, strength, nutritional, or stock bounds lock the minimum cost instead of guessing why a mix failed.
- **Edit Costs & Bounds Live in Browser**: Adjust supplier prices or quality limits locally in the GitHub Pages runner and re-solve in milliseconds with no server calls.
- **Cross-Check JS Simplex Against SciPy HiGHS**: Run automated parity checks in Node.js and Python to verify objective values and constraint residuals match SciPy HiGHS.
- **Audit Discrete Plant Shift MILPs**: Verify integer bar counts and multi-heat furnace schedules in `v2-milp/` against SciPy HiGHS and exact-rational VIPR v1.1 proofs.

---

## What Is Working Today

- **5/5 LP Parity Gate Verified**: All 5 JSON datasets under `datasets/` match SciPy HiGHS within `3.39e-16` max objective relative difference. Max constraint violation stays within `4.55e-13` in local and GitHub Actions CI runs.
- **2/2 MILP Instances & Exact-Rational Auditor**: `v2-milp/benchmarks/solve_milp_highs.py` and `v2-milp/benchmarks/verify_vipr.py` validate `.mps` formulations, primal `.sol` residuals, and VIPR v1.1 proof artifacts.
- **Zero-Install Browser Runner**: Hosted on [GitHub Pages](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/) (English and [Chinese](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html)) with 50x timing runs and interactive 5-slide visual briefs.
- **CI Cross-Check Workflow**: Every push and pull request to `main` runs `.github/workflows/benchmark.yml` to verify v1 LP parity, v2 MILP solves, VIPR audits, and Pages bundle assembly.

---

## Solver Scope & Architecture

```mermaid
flowchart LR
  D["datasets/*.json<br/>(6-11 vars, 14-21 rows)"] --> PY["benchmarks/solve_highs.py<br/>SciPy HiGHS Reference"]
  D --> JS["benchmarks/simplex-core.mjs<br/>Plain JS 2-Phase Simplex"]
  JS --> NODE["benchmarks/solve_js_simplex.mjs<br/>Node 50x Benchmark + Parity Gate"]
  JS --> WEB["docs/<br/>GitHub Pages Live Runner"]
  PY -->|"Rel. Diff <= 3.39e-16"| NODE
```

| Workload | Recommended Solver | Rationale |
| :--- | :--- | :--- |
| Single-plant blending / cutting LP (5–25 vars) | **Plain JS 2-Phase Simplex** | Runs in-heap in V8 without WASM bundles or server uploads |
| Large sparse LP or MILP with integer cuts | **Native / Server SciPy HiGHS** | Sparse presolve and branch-and-cut scale to thousands of vars |

---

## Benchmark Results

Measured locally over 50 timed iterations per dataset after one warm-up run. Both scripts solve the exact same JSON matrices under [`datasets/`](./datasets). Reference timings below come from [`results/highs-results.json`](./results/highs-results.json) and [`results/benchmark-summary.json`](./results/benchmark-summary.json); actual latency varies by CPU, Node.js, and SciPy version.

| Dataset | Standard | Size | HiGHS Optimal | JS Simplex Optimal | Rel. Diff | JS Pivots | JS Median ms | HiGHS Median ms |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `01-foundry-gray-iron-a48` | ASTM A48 Class 30 | 7 × 19 | `$384.3269/t` | `$384.3269/t` | `0.00e+0` | 17 | `0.032` | `0.178` |
| `02-coal-thermal-blend` | ASTM D388 / ISO 11760 | 6 × 14 | `$92.8163/t` | `$92.8163/t` | `1.53e-16` | 9 | `0.007` | `0.169` |
| `03-concrete-aci211-readymix` | ACI 211.1 35 MPa | 6 × 17 | `$90.4284/m³` | `$90.4284/m³` | `1.57e-16` | 19 | `0.023` | `0.145` |
| `04-feed-broiler-grower` | NRC Broiler Grower | 8 × 21 | `$334.8679/t` | `$334.8679/t` | `3.39e-16` | 22 | `0.039` | `0.175` |
| `05-cnc-bar-cutting-patterns` | 1D Gilmore–Gomory LP | 11 × 15 | `$8825.8681/batch` | `$8825.8681/batch` | `0.00e+0` | 10 | `0.017` | `0.143` |

On 6-to-11 variable matrices, `scipy.optimize.linprog` spends ~0.15 ms in Python-to-C++ array marshaling. The V8 JS tableau completes 9 to 22 pivots in-heap. Max constraint violation across all five optimal solutions is `<= 4.55e-13`, and max objective relative difference against SciPy HiGHS is `3.39e-16`.

<details>
<summary>Preview 5-Slide Visual Briefs (click to expand)</summary>

| Industry | Problem Overview (Slide 1) | Cost Impact vs Baseline (Slide 5) |
| :--- | :---: | :---: |
| **Foundry (`01`)** | <img src="./docs/assets/slides/01-foundry/slide-01.png" width="340" alt="Foundry Slide 1" /> | <img src="./docs/assets/slides/01-foundry/slide-05.png" width="340" alt="Foundry Slide 5" /> |
| **Coal (`02`)** | <img src="./docs/assets/slides/02-coal/slide-01.png" width="340" alt="Coal Slide 1" /> | <img src="./docs/assets/slides/02-coal/slide-05.png" width="340" alt="Coal Slide 5" /> |
| **Concrete (`03`)** | <img src="./docs/assets/slides/03-concrete/slide-01.png" width="340" alt="Concrete Slide 1" /> | <img src="./docs/assets/slides/03-concrete/slide-05.png" width="340" alt="Concrete Slide 5" /> |
| **Feed (`04`)** | <img src="./docs/assets/slides/04-feed/slide-01.png" width="340" alt="Feed Slide 1" /> | <img src="./docs/assets/slides/04-feed/slide-05.png" width="340" alt="Feed Slide 5" /> |
| **CNC (`05`)** | <img src="./docs/assets/slides/05-cnc/slide-01.png" width="340" alt="CNC Slide 1" /> | <img src="./docs/assets/slides/05-cnc/slide-05.png" width="340" alt="CNC Slide 5" /> |

Full 5-slide interactive carousels for all five benchmarks are available in the [English Live Runner](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/) and [中文在线运行页](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html).

</details>

---

## v2-milp: Industrial MILP & VIPR v1.1 Audit Suite

Two anonymized MILP extensions under [`v2-milp/`](./v2-milp/README.md) model discrete plant shift decisions in standard MPS format (`INTORG`/`INTEND`, `LI`/`UI`/`BV` bounds). They cross-check **SciPy HiGHS** (`scipy.optimize.milp`) against the **Rudra C++20 Engine** ([`rudra-core-infra/Rudra-Engine-Benchmarks`](https://github.com/rudra-core-infra/Rudra-Engine-Benchmarks)):

| Instance | Size (Vars / Int+Bin / Rows) | LP Relaxation | MILP Optimum | Exact-Rational Audit Status (`verify_vipr.py`) |
| :--- | :---: | :---: | :---: | :--- |
| [`05-cnc-bar-cutting-milp.mps`](./v2-milp/datasets/05-cnc-bar-cutting-milp.mps) | 11 / 11 / 4 | `$8825.8681` | `$8845.0000` (`+0.22%`) | **Full MILP VIPR v1.1 Certified** (`RTP [8845, 8845]`, `206 DER` steps, `0` errors; alternate optimal `.sol` at `0.00e+0` residuals) |
| [`06-multiload-foundry-blend-milp.mps`](./v2-milp/datasets/06-multiload-foundry-blend-milp.mps) | 45 / 24 / 75 | `$12521.6809` | `$12799.5773` (`+2.22%`) | **Full MILP VIPR v1.1 Certified** (`RTP [4394530065/343334, 4394530065/343334]`, `501 DER` steps, `0` errors; `.sol` at `3.02e-14` row residual, `0.00e+0` bound/int) |

Timing numbers are recorded with explicit host boundaries (`Apple M4` Python `scipy.optimize.milp` 20-run median vs. Rudra self-reported AMD Ryzen 5 8600G `elapsed_ms`), without cross-machine speedup extrapolation. Standard file-level checksums are published in [`v2-milp/results/rudra/SHA256SUMS.txt`](./v2-milp/results/rudra/SHA256SUMS.txt).

```bash
python3 v2-milp/benchmarks/solve_milp_highs.py
python3 v2-milp/benchmarks/verify_vipr.py
```

---

## Run Online or Locally

### Option 1: Run Online in Your Browser

Open the **[Live Benchmark Runner](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)** hosted on GitHub Pages with zero setup. Run single solves, 50x timing passes, slack audits, and cost or bound edits directly in your browser.

### Option 2: Reproduce Locally

Requirements: Python 3 with `scipy` installed, plus Node.js 18 or newer.

```bash
git clone https://github.com/GPSX-LAB/open-industrial-lp-benchmarks.git
cd open-industrial-lp-benchmarks

# 1. Solve reference optima with SciPy HiGHS -> writes results/highs-results.json
python3 benchmarks/solve_highs.py

# 2. Solve with plain JS 2-Phase Simplex & assert <= 1e-6 parity -> writes results/benchmark-summary.json
node benchmarks/solve_js_simplex.mjs
```

---

## Repository Structure

```text
.
├── .github/workflows/
│   ├── benchmark.yml          # CI: v1 HiGHS vs JS parity gate + v2-milp HiGHS & VIPR v1.1 audit
│   └── pages.yml              # CD: builds and deploys the GitHub Pages live runner
├── benchmarks/
│   ├── simplex-core.mjs       # Zero-dependency 2-Phase Simplex ESM module (Node + Browser)
│   ├── solve_js_simplex.mjs   # Node 50x benchmark & cross-validation script
│   └── solve_highs.py         # Python SciPy HiGHS reference solver
├── datasets/                  # 5 MIT-licensed industrial LP problem JSONs
├── docs/                      # Static UI (index.html, zh.html, coal-h5.html, and 5-slide assets)
├── results/                   # Reference JSON outputs from HiGHS and JS Simplex
├── scripts/
│   └── build-pages.sh         # Assembles _site/ bundle for local preview or Pages deploy
└── v2-milp/                   # Industrial MILP .mps suite, HiGHS vs Rudra results, VIPR v1.1 verifier
    ├── README.md              # Formulations, exact-rational audit findings, and hardware/timing notes
    ├── benchmarks/            # solve_milp_highs.py and exact-rational verify_vipr.py
    ├── datasets/              # 05-cnc-bar-cutting-milp.mps & 06-multiload-foundry-blend-milp.mps
    └── results/               # highs-milp-results.json & verified rudra/ (.sol, .json, .vipr, SHA256SUMS.txt)
```

---

## Datasets

Each JSON file under [`datasets/`](./datasets) uses synthetic reference prices and public standard ranges. No proprietary customer or plant data is included.

1. [`01-foundry-gray-iron-a48.json`](./datasets/01-foundry-gray-iron-a48.json): 7 charge materials balancing `C`, `Si`, `Mn`, `S`, `P`, and mass sum `= 1.0`.
2. [`02-coal-thermal-blend.json`](./datasets/02-coal-thermal-blend.json): 6 coal seams constrained by `GCV >= 5650 kcal/kg`, `Ash <= 13.0%`, `Sulfur <= 0.72%`, `VM` between `25.0%` and `31.5%`, and `TM <= 11.5%`.
3. [`03-concrete-aci211-readymix.json`](./datasets/03-concrete-aci211-readymix.json): Absolute-volume yield at `980 L/m³`, `w/cm <= 0.45`, cementitious total `>= 360 kg/m³`, SCM cap `<= 40%`, fly ash cap `<= 25%`, and sand-to-aggregate ratio from `0.38` to `0.46`.
4. [`04-feed-broiler-grower.json`](./datasets/04-feed-broiler-grower.json): 8 feedstuffs balancing metabolizable energy `>= 3050 kcal/kg`, crude protein, lysine, methionine, `Ca` from `0.84%` to `1.00%`, available phosphorus, and crude fiber.
5. [`05-cnc-bar-cutting-patterns.json`](./datasets/05-cnc-bar-cutting-patterns.json): 11 cutting patterns from `6000 mm` raw stainless bar stock meeting four order length demands.

---

## Full Industry Workbenches

The same client-side 2-Phase Simplex engine powers the interactive industry calculators at [GPSX LAB](https://gpsx.io/):

| Industry Calculator | Live Browser Workbench |
| :--- | :--- |
| Foundry Charge Mix | [gpsx.io/foundry/](https://gpsx.io/foundry/) |
| Coal Blending | [gpsx.io/coal/](https://gpsx.io/coal/) |
| Ready-Mix Concrete | [gpsx.io/concrete/](https://gpsx.io/concrete/) |
| Least-Cost Feed | [gpsx.io/feed/](https://gpsx.io/feed/) |
| CNC Bar and Sheet Cutting | [gpsx.io/cnc/](https://gpsx.io/cnc/) |

All solving runs inside the browser tab. Raw blend recipes, supplier prices, and assays are not uploaded during optimization.

---

## License

[MIT](./LICENSE), GPSX LAB LLC.
