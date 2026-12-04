# Open Industrial LP Benchmarks

Reproducible linear programming (LP) blending and cutting-stock benchmarks across five manufacturing domains (**foundry metallurgy**, **coal blending**, **ready-mix concrete**, **animal feed formulation**, and **1D bar cutting-stock**), cross-validating **SciPy HiGHS** against a **zero-dependency 2-Phase Simplex solver written in plain JavaScript**.

## Why This Benchmark Exists

Most small and mid-sized foundries, ready-mix plants, coal yards, and feed mills still solve multi-constraint blending problems inside brittle spreadsheet workbooks (Excel Solver / Goal Seek). Common shop-floor failure modes include:

- **Silent infeasibility or stale cell wiring** when scrap, alloy, cementitious, or coal seam specs shift weekly.
- **Zero constraint-relaxation visibility** (engineers know a blend failed, not *which* % bound or supplier cap caused the lock).
- **WASM / backend friction**: shipping proprietary raw-material costs or confidential melt chemistry to a remote cloud API is often blocked by plant IT or supplier NDAs.

For typical shop-floor formulation sizes (6–25 materials, 10–30 linear bounds/ratios), a self-contained 2-Phase Simplex solver with Bland's anti-cycling rule runs directly inside Chrome/Edge/Node with **zero dependencies**, **zero network calls**, and **IEEE-754 parity** with SciPy's HiGHS solver.

---

## Measured Benchmark Results (SciPy HiGHS vs. Zero-Dependency JS Simplex)

Measured locally over **50 timed iterations** per dataset (after 1 warm-up solve) comparing Python `scipy.optimize.linprog(..., method="highs")` against `benchmarks/solve_js_simplex.mjs`:

| Dataset | Domain / Standard | Vars × Constraints | HiGHS Optimal | JS Simplex Optimal | Rel. Diff vs. HiGHS | JS Median (ms) | HiGHS Median (ms)* | Cost Reduction vs. Naive Heuristic |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `01-foundry-gray-iron-a48` | Foundry · ASTM A48 Class 30 | 7 × 19 | `$384.3269/t` | `$384.3269/t` | `0.00e+0` | `0.032` | `0.178` | **`$50.17/t` (`11.55%`)** |
| `02-coal-thermal-blend` | Coal · ASTM D388 / ISO 11760 | 6 × 14 | `$92.8163/t` | `$92.8163/t` | `1.53e-16` | `0.007` | `0.169` | **`$19.58/t` (`17.42%`)** |
| `03-concrete-aci211-readymix` | Concrete · ACI 211.1 (35 MPa) | 6 × 17 | `$90.4284/m³` | `$90.4284/m³` | `1.57e-16` | `0.023` | `0.145` | **`$2.07/m³` (`2.24%`)** |
| `04-feed-broiler-grower` | Feed · NRC Broiler Grower | 8 × 21 | `$334.8679/t` | `$334.8679/t` | `3.39e-16` | `0.039` | `0.175` | **`$43.13/t` (`11.41%`)** |
| `05-cnc-bar-cutting-patterns` | CNC · 1D Gilmore–Gomory LP | 11 × 15 | `$8825.8681/batch` | `$8825.8681/batch` | `0.00e+0` | `0.017` | `0.143` | **`$1469.13/batch` (`14.27%`)** |

*\*Note on latency: On small-to-medium plant blending matrices (6–11 decision variables), Python's `scipy.optimize.linprog` pays per-call Python-to-C++ array marshaling overhead (~0.14–0.18 ms), whereas the in-heap V8 JS tableau solves in 9–22 pivots with zero WASM/FFI boundary cost. At larger dimensions (hundreds to thousands of variables or MILP integer cuts), sparse C++ HiGHS scales substantially better than dense tableau Simplex.*

Max constraint violation across all five solutions: `<= 4.55e-13`. Max objective divergence vs. SciPy HiGHS: `3.39e-16`.

---

## Reproduce Locally

Requirements: Python 3 (`scipy`) and Node.js 18+.

```bash
git clone https://github.com/GPSX-LAB/open-industrial-lp-benchmarks.git
cd open-industrial-lp-benchmarks

# 1. Solve reference optima with SciPy HiGHS -> writes results/highs-results.json
python3 benchmarks/solve_highs.py

# 2. Solve with zero-dependency JS 2-Phase Simplex & assert <= 1e-6 parity -> writes results/benchmark-summary.json
node benchmarks/solve_js_simplex.mjs
```

---

## Dataset Formulations (Public Reference Specs)

Every file in [`datasets/`](./datasets) uses synthetic textbook prices and public ASTM/ACI/NRC/ISO physical ranges (zero proprietary customer or plant data):

1. [`01-foundry-gray-iron-a48.json`](./datasets/01-foundry-gray-iron-a48.json): 7 charge materials (pig iron, steel scrap, returns, briquettes, carburizer, FeSi-75, FeMn-HC) balancing `C`, `Si`, `Mn`, `S`, `P`, and mass sum `= 1.0`.
2. [`02-coal-thermal-blend.json`](./datasets/02-coal-thermal-blend.json): 6 coal seams optimizing net stockpile cost under `GCV >= 5650 kcal/kg`, `Ash <= 13.0%`, `Sulfur <= 0.72%`, `VM ∈ [25.0%, 31.5%]`, and `TM <= 11.5%`.
3. [`03-concrete-aci211-readymix.json`](./datasets/03-concrete-aci211-readymix.json): Absolute-volume concrete mix equation (`980 L/m³` + 2% air), `w/cm <= 0.45`, minimum cementitious `>= 360 kg/m³`, total SCM `<= 40%`, fly ash `<= 25%`, and sand-to-aggregate ratio `[0.38, 0.46]`.
4. [`04-feed-broiler-grower.json`](./datasets/04-feed-broiler-grower.json): 8 feedstuffs meeting metabolizable energy (`>= 3050 kcal/kg`), crude protein, lysine, methionine, `Ca` window `[0.84%, 1.00%]`, available phosphorus, and crude fiber limit.
5. [`05-cnc-bar-cutting-patterns.json`](./datasets/05-cnc-bar-cutting-patterns.json): 11 feasible cutting patterns from `6000 mm` raw stainless bar stock meeting four order length demands.

---

## Interactive Browser Workbenches

The same zero-dependency browser-native 2-Phase Simplex engine (paired with industry chemical/material libraries, Excel/CSV import, and infeasible-bound diagnostics) powers the client-side calculators at [GPSX LAB](https://gpsx.io/?utm_source=github&utm_medium=benchmark):

| Industry Calculator | Live Client-Side Workbench |
| :--- | :--- |
| Foundry Charge Mix (`ASTM / EN / ISO`) | [gpsx.io/foundry/](https://gpsx.io/foundry/?utm_source=github&utm_medium=benchmark) |
| Coal Stockpile Blending | [gpsx.io/coal/](https://gpsx.io/coal/?utm_source=github&utm_medium=benchmark) |
| Ready-Mix Concrete Proportioning | [gpsx.io/concrete/](https://gpsx.io/concrete/?utm_source=github&utm_medium=benchmark) |
| Least-Cost Feed Formulation | [gpsx.io/feed/](https://gpsx.io/feed/?utm_source=github&utm_medium=benchmark) |
| CNC Bar & Sheet Cutting Optimization | [gpsx.io/cnc/](https://gpsx.io/cnc/?utm_source=github&utm_medium=benchmark) |

All optimization runs locally inside the user's browser; raw blend recipes, supplier prices, and assay figures are not uploaded during solving.

---

## License

[MIT](./LICENSE) — GPSX LAB LLC (Wyoming, USA).
