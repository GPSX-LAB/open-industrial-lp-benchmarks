# Open Industrial LP Benchmarks

Five reproducible linear programming benchmarks across foundry metallurgy, coal blending, ready-mix concrete, animal feed, and 1D bar cutting. Each dataset cross-checks Python SciPy HiGHS against a standalone 2-Phase Simplex solver written in plain JavaScript.

## Why This Repo Exists

This repo came out of working sessions with a steel plant, a coking plant, and two engineering design institutes. Across those plants, daily material blending still ran in Excel Solver workbooks, where two limits showed up quickly when scrap, alloy, or seam assays changed:

- **Silent infeasibility**: spreadsheets report no feasible mix without showing which bound locked the system.
- **Data boundary rules**: many plants cannot send raw-material prices or proprietary formulations to a cloud API or load large WASM binaries behind strict shop-floor proxies.

For single-plant formulations with 6 to 25 materials, a plain JS 2-Phase Simplex solver using Bland's anti-cycling rule runs directly inside the browser tab. It requires no external packages and makes no network requests.

---

## Benchmark Results

Measured locally over 50 timed iterations per dataset after one warm-up run. Both scripts solve the exact same JSON matrices under `datasets/`:

| Dataset | Standard | Size | HiGHS Optimal | JS Simplex Optimal | Rel. Diff | JS Pivots | JS Median ms | HiGHS Median ms |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `01-foundry-gray-iron-a48` | ASTM A48 Class 30 | 7 × 19 | `$384.3269/t` | `$384.3269/t` | `0.00e+0` | 17 | `0.032` | `0.178` |
| `02-coal-thermal-blend` | ASTM D388 / ISO 11760 | 6 × 14 | `$92.8163/t` | `$92.8163/t` | `1.53e-16` | 9 | `0.007` | `0.169` |
| `03-concrete-aci211-readymix` | ACI 211.1 35 MPa | 6 × 17 | `$90.4284/m³` | `$90.4284/m³` | `1.57e-16` | 19 | `0.023` | `0.145` |
| `04-feed-broiler-grower` | NRC Broiler Grower | 8 × 21 | `$334.8679/t` | `$334.8679/t` | `3.39e-16` | 22 | `0.039` | `0.175` |
| `05-cnc-bar-cutting-patterns` | 1D Gilmore–Gomory LP | 11 × 15 | `$8825.8681/batch` | `$8825.8681/batch` | `0.00e+0` | 10 | `0.017` | `0.143` |

On small matrices with 6 to 11 variables, `scipy.optimize.linprog` spends ~0.15 ms in Python-to-C++ array marshaling, while the V8 JS tableau completes 9 to 22 pivots in-heap. For large sparse matrices or MILP models with integer variables, sparse native HiGHS is the appropriate solver.

Max constraint violation across all five optimal solutions is `<= 4.55e-13`. Max objective relative difference against SciPy HiGHS is `3.39e-16`.

---

## Reproduce Locally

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

## Datasets

Each JSON file under [`datasets/`](./datasets) uses synthetic reference prices and public standard ranges. No proprietary customer or plant data is included.

1. [`01-foundry-gray-iron-a48.json`](./datasets/01-foundry-gray-iron-a48.json): 7 charge materials balancing `C`, `Si`, `Mn`, `S`, `P`, and mass sum `= 1.0`.
2. [`02-coal-thermal-blend.json`](./datasets/02-coal-thermal-blend.json): 6 coal seams constrained by `GCV >= 5650 kcal/kg`, `Ash <= 13.0%`, `Sulfur <= 0.72%`, `VM` between `25.0%` and `31.5%`, and `TM <= 11.5%`.
3. [`03-concrete-aci211-readymix.json`](./datasets/03-concrete-aci211-readymix.json): Absolute-volume yield at `980 L/m³`, `w/cm <= 0.45`, cementitious total `>= 360 kg/m³`, SCM cap `<= 40%`, fly ash cap `<= 25%`, and sand-to-aggregate ratio from `0.38` to `0.46`.
4. [`04-feed-broiler-grower.json`](./datasets/04-feed-broiler-grower.json): 8 feedstuffs balancing metabolizable energy `>= 3050 kcal/kg`, crude protein, lysine, methionine, `Ca` from `0.84%` to `1.00%`, available phosphorus, and crude fiber.
5. [`05-cnc-bar-cutting-patterns.json`](./datasets/05-cnc-bar-cutting-patterns.json): 11 cutting patterns from `6000 mm` raw stainless bar stock meeting four order length demands.

---

## Browser Calculators

The same client-side 2-Phase Simplex engine is used in the interactive browser calculators at [GPSX LAB](https://gpsx.io/?utm_source=github&utm_medium=benchmark):

| Industry Calculator | Live Browser Workbench |
| :--- | :--- |
| Foundry Charge Mix | [gpsx.io/foundry/](https://gpsx.io/foundry/?utm_source=github&utm_medium=benchmark) |
| Coal Blending | [gpsx.io/coal/](https://gpsx.io/coal/?utm_source=github&utm_medium=benchmark) |
| Ready-Mix Concrete | [gpsx.io/concrete/](https://gpsx.io/concrete/?utm_source=github&utm_medium=benchmark) |
| Least-Cost Feed | [gpsx.io/feed/](https://gpsx.io/feed/?utm_source=github&utm_medium=benchmark) |
| CNC Bar and Sheet Cutting | [gpsx.io/cnc/](https://gpsx.io/cnc/?utm_source=github&utm_medium=benchmark) |

All solving runs inside the browser tab. Raw blend recipes, supplier prices, and assays are not uploaded during optimization.

---

## License

[MIT](./LICENSE), GPSX LAB LLC.
