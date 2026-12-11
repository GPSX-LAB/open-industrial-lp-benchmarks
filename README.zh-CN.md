# Open Industrial LP Benchmarks

[English](./README.md) · [为什么要做这个项目](#为什么要做这个项目) · [基准实测成绩](#基准实测成绩) · [v2-milp](#v2-milp-工业混合整数规划与-vipr-v11-审计套件) · [在线试跑或本地复现](#在线试跑或本地复现)

[![LP Benchmark Cross-Check](https://github.com/GPSX-LAB/open-industrial-lp-benchmarks/actions/workflows/benchmark.yml/badge.svg)](https://github.com/GPSX-LAB/open-industrial-lp-benchmarks/actions/workflows/benchmark.yml)
[![Live Browser Runner](https://img.shields.io/badge/Live_Runner-GitHub_Pages-1f6feb)](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)
[![License: MIT](https://img.shields.io/badge/License-MIT-3fb950.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/JS_Simplex-Zero_Dependencies-30363d)](./benchmarks/simplex-core.mjs)

覆盖铸造配料、动力煤掺配、商品混凝土、畜禽饲料和一维型材下料 5 个工业场景的可复现线性规划（LP）基准集。每份数据都把 Python SciPy HiGHS 与纯 JavaScript 手写的零依赖两阶段单纯形求解器放在一起交叉核对。

> **免安装浏览器试跑**：[在线运行（中文版）](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html) · [Live Runner (English)](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)，可直接在浏览器里加载全部 5 份 JSON 数据、查看紧约束与松弛量、翻阅 5 页图文讲义，或本地修改原料价格与上下限重新求解。

---

## 为什么要做这个项目

这套基准来自钢厂、焦化厂与工程设计院的实际需求。不少工厂日常配料还在用 Excel 规划求解，原料牌号、合金成分或煤质化验波动时容易卡在两件事上：

- **无解却不知卡在哪**：表格只报“找不到可行方案”，不显示具体是哪条成分或比例限制锁死了系统。
- **原料数据不出厂**：车间不能把配方、采购价格和矿石化验单上传云端接口，严格内网代理下也很难加载体积较大的 WASM 包。

针对 6 到 25 种原料的单厂配料问题，用纯 JS 实现、带 Bland 防退化规则的两阶段单纯形求解器可以直接跑在浏览器标签页里。它不依赖任何外部库，也不发网络请求。

---

## 求解范围与架构

```mermaid
flowchart LR
  D["datasets/*.json<br/>(6-11 vars, 14-21 rows)"] --> PY["benchmarks/solve_highs.py<br/>SciPy HiGHS Reference"]
  D --> JS["benchmarks/simplex-core.mjs<br/>Plain JS 2-Phase Simplex"]
  JS --> NODE["benchmarks/solve_js_simplex.mjs<br/>Node 50x Benchmark + Parity Gate"]
  JS --> WEB["docs/<br/>GitHub Pages Live Runner"]
  PY -->|"Rel. Diff <= 3.39e-16"| NODE
```

| 任务规模 | 推荐求解器 | 原因 |
| :--- | :--- | :--- |
| 单厂配料 / 一维下料（5–25 个变量） | **纯 JS 两阶段单纯形** | 直接在 V8 内存堆内运行，无需 WASM 包或上传数据 |
| 含整数约束的大规模稀疏 LP / MILP | **本地或服务端 SciPy HiGHS** | 具备稀疏预处理与分支切割，可扩展至数千变量 |

---

## 基准实测成绩

每份数据先预热 1 次，再连续计时求解 50 轮取中位数；Python 与 JS 脚本读取完全相同的 [`datasets/`](./datasets) JSON 矩阵：

| 数据集 | 行业标准 | 矩阵规模 | HiGHS 最优值 | JS 单纯形最优值 | 相对误差 | JS 迭代步数 | JS 中位耗时 (ms) | HiGHS 中位耗时 (ms) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `01-foundry-gray-iron-a48` | ASTM A48 Class 30 | 7 × 19 | `$384.3269/t` | `$384.3269/t` | `0.00e+0` | 17 | `0.032` | `0.178` |
| `02-coal-thermal-blend` | ASTM D388 / ISO 11760 | 6 × 14 | `$92.8163/t` | `$92.8163/t` | `1.53e-16` | 9 | `0.007` | `0.169` |
| `03-concrete-aci211-readymix` | ACI 211.1 35 MPa | 6 × 17 | `$90.4284/m³` | `$90.4284/m³` | `1.57e-16` | 19 | `0.023` | `0.145` |
| `04-feed-broiler-grower` | NRC Broiler Grower | 8 × 21 | `$334.8679/t` | `$334.8679/t` | `3.39e-16` | 22 | `0.039` | `0.175` |
| `05-cnc-bar-cutting-patterns` | 1D Gilmore–Gomory LP | 11 × 15 | `$8825.8681/batch` | `$8825.8681/batch` | `0.00e+0` | 10 | `0.017` | `0.143` |

在 6 到 11 个变量的小矩阵上，`scipy.optimize.linprog` 在 Python 与 C++ 之间的数组封送大约花费 0.15 ms，而 V8 中的 JS 单纯形表在堆内完成 9 到 22 次换基迭代。5 组最优解的最大约束违背量均 `<= 4.55e-13`，相对 SciPy HiGHS 的目标值最大偏差为 `3.39e-16`。

<details>
<summary>展开查看 5 个行业图文简报预览（第 1 页与第 5 页）</summary>

| 行业 | 问题场景（Slide 1） | 成本对比基线（Slide 5） |
| :--- | :---: | :---: |
| **铸造配料 (`01`)** | <img src="./docs/assets/slides/01-foundry/slide-01.png" width="340" alt="Foundry Slide 1" /> | <img src="./docs/assets/slides/01-foundry/slide-05.png" width="340" alt="Foundry Slide 5" /> |
| **动力煤掺配 (`02`)** | <img src="./docs/assets/slides/02-coal/slide-01.png" width="340" alt="Coal Slide 1" /> | <img src="./docs/assets/slides/02-coal/slide-05.png" width="340" alt="Coal Slide 5" /> |
| **商品混凝土 (`03`)** | <img src="./docs/assets/slides/03-concrete/slide-01.png" width="340" alt="Concrete Slide 1" /> | <img src="./docs/assets/slides/03-concrete/slide-05.png" width="340" alt="Concrete Slide 5" /> |
| **饲料配方 (`04`)** | <img src="./docs/assets/slides/04-feed/slide-01.png" width="340" alt="Feed Slide 1" /> | <img src="./docs/assets/slides/04-feed/slide-05.png" width="340" alt="Feed Slide 5" /> |
| **CNC 下料 (`05`)** | <img src="./docs/assets/slides/05-cnc/slide-01.png" width="340" alt="CNC Slide 1" /> | <img src="./docs/assets/slides/05-cnc/slide-05.png" width="340" alt="CNC Slide 5" /> |

完整 5 页交互式幻灯片可在 [中文在线运行页](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html) 与 [English Live Runner](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/) 查看。

</details>

---

## v2-milp: 工业混合整数规划与 VIPR v1.1 审计套件

[`v2-milp/`](./v2-milp/README.md) 目录新增了 2 个采用标准 MPS 格式（`INTORG`/`INTEND`、`LI`/`UI`/`BV` 边界）的脱敏 MILP 扩展算例，对标 **SciPy HiGHS**（`scipy.optimize.milp`）与 **Rudra C++20 Engine**（[`rudra-core-infra/Rudra-Engine-Benchmarks`](https://github.com/rudra-core-infra/Rudra-Engine-Benchmarks)）：

| 算例 | 规模（变量 / 整数+布尔 / 行） | LP 松弛下界 | MILP 最优值 | 精确有理数验证状态（`verify_vipr.py`） |
| :--- | :---: | :---: | :---: | :--- |
| [`05-cnc-bar-cutting-milp.mps`](./v2-milp/datasets/05-cnc-bar-cutting-milp.mps) | 11 / 11 / 4 | `$8825.8681` | `$8845.0000` (`+0.22%`) | **完整 MILP VIPR v1.1 认证通过**（`RTP [8845, 8845]`，`206 DER` 步，`0` 错误；备选最优 `.sol` 残差 `0.00e+0`） |
| [`06-multiload-foundry-blend-milp.mps`](./v2-milp/datasets/06-multiload-foundry-blend-milp.mps) | 45 / 24 / 75 | `$12521.6809` | `$12799.5773` (`+2.22%`) | **原始 `.sol` 校验通过**（行残差 `7.07e-14`，边界/整数残差 `0.00e+0`）+ **根节点 LP VIPR 下界认证通过**（`RTP [12521.6809, inf]`，`1 DER` 步） |

耗时数据按各自运行主机如实记录（`Apple M4` Python `scipy.optimize.milp` 20 次中位数 vs Rudra 自报 AMD Ryzen 5 8600G `elapsed_ms`），不做跨机加速比折算；文件级校验和见 [`v2-milp/results/rudra/SHA256SUMS.txt`](./v2-milp/results/rudra/SHA256SUMS.txt)。

```bash
python3 v2-milp/benchmarks/solve_milp_highs.py
python3 v2-milp/benchmarks/verify_vipr.py
```

---

## 在线试跑或本地复现

### 方式一：浏览器直接运行（零配置）

打开托管在 GitHub Pages 的 **[中文在线基准运行器](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html)**（或 [英文版](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)），即可执行单次求解、50 轮计时测试、松弛量/紧约束检查以及价格与上下限敏感性分析。

### 方式二：本地命令行复现（Python + Node.js）

运行环境：Python 3（含 `scipy`）与 Node.js 18 及以上版本。

```bash
git clone https://github.com/GPSX-LAB/open-industrial-lp-benchmarks.git
cd open-industrial-lp-benchmarks

# 1. 用 SciPy HiGHS 计算参考最优解 -> 输出 results/highs-results.json
python3 benchmarks/solve_highs.py

# 2. 用纯 JS 两阶段单纯形求解并断言偏差 <= 1e-6 -> 输出 results/benchmark-summary.json
node benchmarks/solve_js_simplex.mjs
```

---

## 仓库目录

```text
.
├── .github/workflows/
│   ├── benchmark.yml          # CI：v1 HiGHS 与 JS 一致性门禁 + v2-milp HiGHS 与 VIPR v1.1 审计
│   └── pages.yml              # CD：构建并发布 GitHub Pages 在线运行页
├── benchmarks/
│   ├── simplex-core.mjs       # 零依赖两阶段单纯形 ESM 模块（Node 与浏览器通用）
│   ├── solve_js_simplex.mjs   # Node 50 轮基准计时与交叉校验脚本
│   └── solve_highs.py         # Python SciPy HiGHS 参考求解脚本
├── datasets/                  # 5 份 MIT 协议工业线性规划 JSON 算例
├── docs/                      # 静态前端（英文 index.html + 中文 zh.html + 5 页幻灯片素材）
├── results/                   # HiGHS 与 JS 单纯形参考输出 JSON
├── scripts/
│   └── build-pages.sh         # 组装 _site/ 用于本地预览或 Pages 部署
└── v2-milp/                   # 工业 MILP .mps 算例、HiGHS vs Rudra 对比结果、VIPR v1.1 验证器
    ├── README.md              # 模型公式、精确有理数审计记录与硬件/耗时说明
    ├── benchmarks/            # solve_milp_highs.py 与精确有理数验证脚本 verify_vipr.py
    ├── datasets/              # 05-cnc-bar-cutting-milp.mps 与 06-multiload-foundry-blend-milp.mps
    └── results/               # highs-milp-results.json 与已校验的 rudra/ 目录
```

---

## 数据集说明

[`datasets/`](./datasets) 中的每个 JSON 文件均采用合成参考价格与公开行业标准区间，不含任何客户或工厂专有数据。

1. [`01-foundry-gray-iron-a48.json`](./datasets/01-foundry-gray-iron-a48.json)：7 种炉料配比，约束 `C`、`Si`、`Mn`、`S`、`P` 与总质量 `= 1.0`。
2. [`02-coal-thermal-blend.json`](./datasets/02-coal-thermal-blend.json)：6 种煤源掺配，约束热值 `GCV >= 5650 kcal/kg`、灰分 `Ash <= 13.0%`、硫分 `Sulfur <= 0.72%`、挥发分 `VM` 介于 `25.0%` 至 `31.5%` 及全水分 `TM <= 11.5%`。
3. [`03-concrete-aci211-readymix.json`](./datasets/03-concrete-aci211-readymix.json)：绝对体积出方 `980 L/m³`、水胶比 `w/cm <= 0.45`、胶材总量 `>= 360 kg/m³`、掺合料占比 `<= 40%`、粉煤灰占比 `<= 25%` 及砂率 `0.38` 至 `0.46`。
4. [`04-feed-broiler-grower.json`](./datasets/04-feed-broiler-grower.json)：8 种原料配比，约束代谢能 `>= 3050 kcal/kg`、粗蛋白、赖氨酸、蛋氨酸、钙 `0.84%` 至 `1.00%`、有效磷与粗纤维。
5. [`05-cnc-bar-cutting-patterns.json`](./datasets/05-cnc-bar-cutting-patterns.json)：基于 `6000 mm` 不锈钢圆棒的 11 种下料方案，满足 4 种定尺订单需求。

---

## 完整行业计算工作台

同一套浏览器端两阶段单纯形引擎同样驱动 **[GPSX LAB](https://gpsx.io/?utm_source=github&utm_medium=benchmark)** 的 5 个行业在线计算器：

| 行业计算器 | 在线工作台链接 |
| :--- | :--- |
| 铸造炉料配比 | [gpsx.io/foundry/](https://gpsx.io/foundry/?utm_source=github&utm_medium=benchmark) |
| 动力煤与炼焦配煤 | [gpsx.io/coal/](https://gpsx.io/coal/?utm_source=github&utm_medium=benchmark) |
| 商品混凝土配合比 | [gpsx.io/concrete/](https://gpsx.io/concrete/?utm_source=github&utm_medium=benchmark) |
| 最低成本饲料配方 | [gpsx.io/feed/](https://gpsx.io/feed/?utm_source=github&utm_medium=benchmark) |
| CNC 棒材与板材下料 | [gpsx.io/cnc/](https://gpsx.io/cnc/?utm_source=github&utm_medium=benchmark) |

所有求解均在浏览器本地完成，求解期间不会上传配方、供应商报价或化验指标。

---

## 开源协议

[MIT](./LICENSE)，GPSX LAB LLC。
