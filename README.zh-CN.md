# Open Industrial LP Benchmarks

[English](./README.md) · [项目是什么](#项目是什么) · [有什么用](#有什么用) · [能实现什么](#能实现什么) · [目前实现了什么](#目前实现了什么) · [在线试用与本地复现](#在线试用与本地复现)

[![LP Benchmark Cross-Check](https://github.com/GPSX-LAB/open-industrial-lp-benchmarks/actions/workflows/benchmark.yml/badge.svg)](https://github.com/GPSX-LAB/open-industrial-lp-benchmarks/actions/workflows/benchmark.yml)
[![Live Browser Runner](https://img.shields.io/badge/Live_Runner-GitHub_Pages-1f6feb)](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html)
[![License: MIT](https://img.shields.io/badge/License-MIT-3fb950.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/JS_Simplex-Zero_Dependencies-30363d)](./benchmarks/simplex-core.mjs)

> **免安装在线试用：** [中文在线运行页](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html) · [Live Runner (English)](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/) · [电厂配煤 H5 示范版](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/coal-h5.html)。在浏览器加载全部 5 组 JSON 算例，查看紧约束与松弛余量。支持翻阅 5 页图解，或在本地修改单价与限值重算。

---

## 项目是什么

**Open Industrial LP Benchmarks** 是一套面向工业配料与下料降本的开源基准测试集，用来替代不透明的 Excel 规划求解表。仓库包含 5 个工厂线性规划（LP）算例（铸造、配煤、商混、饲料、棒材下料）与 2 个离散班次排产 MILP 算例。每个算例均将 Python **SciPy HiGHS** 的解与纯 JS 两阶段单纯形求解器（`benchmarks/simplex-core.mjs`）逐项对拍。

---

## 有什么用

这套测试集来自与钢厂、焦化厂和工程设计院的实际交流。不少工厂仍在用 Excel 规划求解表算配料。一旦废钢、合金或煤质化验波动，表格容易卡在两个问题上：

- **无解时只报错不指路**：表格只提示找不到可行解，看不出是哪一项成分上下限把配方锁死了。
- **车间数据边界要求高**：工厂的原料采购价、炉料配方与化验单不能发往云端 API，内网机也往往无法加载体积较大的 WASM 包。

面对 6 到 25 种原料的单厂配比，纯 JS 两阶段单纯形法可直接跑在浏览器内存里。它采用 Bland 反循环规则，零外部依赖，且不发任何网络请求。

---

## 能实现什么

- **跑通 5 大工业降本算例**：覆盖铸造铁水配料、电厂动力煤掺配、商混配合比、饲料最低成本配方与 6000 mm 不锈钢棒材下料。
- **定位紧约束与松弛余量**：算完直接列出卡住最低成本的成分、强度、营养或库存上限，方便工艺员微调。
- **在浏览器本地改价试算**：打开 GitHub Pages 演示页即可修改单价和上下限并毫秒级重算，数据不离开本地标签页。
- **用 SciPy HiGHS 对拍纯 JS 求解器**：在本地 Node.js 与 Python 环境一键验证目标成本与约束残差。
- **核验离散排产 MILP 与数学证明**：在 `v2-milp/` 下用独立有理数校验脚本核对整根下料、多炉次排班解及 VIPR v1.1 证明文件。

---

## 目前实现了什么

- **5 组 LP 算例对拍通过**：`datasets/` 下全部 5 个数据集在本地与 GitHub Actions CI 中与 SciPy HiGHS 的目标值最大相对误差 `<= 3.39e-16`，最大约束残差 `<= 4.55e-13`。
- **2 个 MILP 算例与有理数审计脚本**：`v2-milp/benchmarks/solve_milp_highs.py` 与 `v2-milp/benchmarks/verify_vipr.py` 已接入 CI，自动校验 `.mps` 模型、`.sol` 原始残差与 VIPR v1.1 证明步。
- **免安装 GitHub Pages 运行器**：提供中英文在线运行界面（[中文页](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html) / [英文页](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)），支持 50 次循环测速与 5 页方案图解轮播。
- **CI 自动回归门禁**：每次推送或 PR 到 `main` 分支均自动触发 `.github/workflows/benchmark.yml`，复跑 v1 LP 对拍、v2 MILP 求解、VIPR 审计与 Pages 打包。

---

## 求解器适用边界与架构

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
| 单厂配料 / 下料 LP（5–25 变量） | **纯 JS 两阶段单纯形** | 直接在 V8 堆内存求解，无需 WASM 包或服务端上传 |
| 大规模稀疏 LP 或带整数割的 MILP | **原生 / 服务端 SciPy HiGHS** | 具备稀疏预处理与分支切割，可扩展至数千变量 |

---

## 基准测试结果

以下数据在本地对 [`datasets/`](./datasets) 下同一批 JSON 矩阵各预热 1 次后连续测速 50 次取中位数。参考成绩来自 [`results/highs-results.json`](./results/highs-results.json) 与 [`results/benchmark-summary.json`](./results/benchmark-summary.json)，实际耗时随运行主机 CPU、Node.js 与 SciPy 版本变化：

| 数据集 | 参考标准 | 矩阵规模 | HiGHS 最优解 | JS 单纯形最优解 | 相对误差 | JS 迭代步 | JS 中位耗时 ms | HiGHS 中位耗时 ms |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `01-foundry-gray-iron-a48` | ASTM A48 Class 30 | 7 × 19 | `$384.3269/t` | `$384.3269/t` | `0.00e+0` | 17 | `0.032` | `0.178` |
| `02-coal-thermal-blend` | ASTM D388 / ISO 11760 | 6 × 14 | `$92.8163/t` | `$92.8163/t` | `1.53e-16` | 9 | `0.007` | `0.169` |
| `03-concrete-aci211-readymix` | ACI 211.1 35 MPa | 6 × 17 | `$90.4284/m³` | `$90.4284/m³` | `1.57e-16` | 19 | `0.023` | `0.145` |
| `04-feed-broiler-grower` | NRC Broiler Grower | 8 × 21 | `$334.8679/t` | `$334.8679/t` | `3.39e-16` | 22 | `0.039` | `0.175` |
| `05-cnc-bar-cutting-patterns` | 1D Gilmore–Gomory LP | 11 × 15 | `$8825.8681/batch` | `$8825.8681/batch` | `0.00e+0` | 10 | `0.017` | `0.143` |

在 6 至 11 变量矩阵上，`scipy.optimize.linprog` 在 Python 到 C++ 数组封送约耗时 0.15 ms。V8 中的 JS 单纯形表在内存完成 9 至 22 次主元变换即可收敛。5 个最优解最大约束残差 `<= 4.55e-13`，相对误差上限 `3.39e-16`。

<details>
<summary>展开查看 5 大行业方案图解预览</summary>

| 行业 | 问题场景（第 1 页） | 成本对比（第 5 页） |
| :--- | :---: | :---: |
| **铸造配料 (`01`)** | <img src="./docs/assets/slides/01-foundry/slide-01.png" width="340" alt="Foundry Slide 1" /> | <img src="./docs/assets/slides/01-foundry/slide-05.png" width="340" alt="Foundry Slide 5" /> |
| **电厂配煤 (`02`)** | <img src="./docs/assets/slides/02-coal/slide-01.png" width="340" alt="Coal Slide 1" /> | <img src="./docs/assets/slides/02-coal/slide-05.png" width="340" alt="Coal Slide 5" /> |
| **商混配比 (`03`)** | <img src="./docs/assets/slides/03-concrete/slide-01.png" width="340" alt="Concrete Slide 1" /> | <img src="./docs/assets/slides/03-concrete/slide-05.png" width="340" alt="Concrete Slide 5" /> |
| **饲料配方 (`04`)** | <img src="./docs/assets/slides/04-feed/slide-01.png" width="340" alt="Feed Slide 1" /> | <img src="./docs/assets/slides/04-feed/slide-05.png" width="340" alt="Feed Slide 5" /> |
| **棒材下料 (`05`)** | <img src="./docs/assets/slides/05-cnc/slide-01.png" width="340" alt="CNC Slide 1" /> | <img src="./docs/assets/slides/05-cnc/slide-05.png" width="340" alt="CNC Slide 5" /> |

完整 5 页交互图解请直接访问[中文在线运行页](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html)或 [English Live Runner](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)。

</details>

---

## v2-milp 工业混合整数规划与 VIPR v1.1 审计

[`v2-milp/`](./v2-milp/README.md) 将算例从连续 LP 扩展到可落地的车间离散班次调度（标准 MPS 格式，`INTORG`/`INTEND` 与 `LI`/`UI`/`BV` 边界），并对拍 **SciPy HiGHS**（`scipy.optimize.milp`）与 **Rudra C++20 Engine**（[`rudra-core-infra/Rudra-Engine-Benchmarks`](https://github.com/rudra-core-infra/Rudra-Engine-Benchmarks)）：

| 算例 | 规模（总变量 / 整数+布尔 / 约束行） | LP 松弛下界 | MILP 最优解 | 精确有理数审计状态 |
| :--- | :---: | :---: | :---: | :--- |
| [`05-cnc-bar-cutting-milp.mps`](./v2-milp/datasets/05-cnc-bar-cutting-milp.mps) | 11 / 11 / 4 | `$8825.8681` | `$8845.0000`（`+0.22%`） | **完整 MILP VIPR v1.1 认证通过**：`RTP [8845, 8845]`，`206` 步推理，`0` 错误；备选最优解 `.sol` 残差 `0.00e+0` |
| [`06-multiload-foundry-blend-milp.mps`](./v2-milp/datasets/06-multiload-foundry-blend-milp.mps) | 45 / 24 / 75 | `$12521.6809` | `$12799.5773`（`+2.22%`） | **完整 MILP VIPR v1.1 认证通过**：`RTP [4394530065/343334, 4394530065/343334]`，`501` 步推理，`0` 错误；`.sol` 行残差 `3.02e-14`，整数/界残差 `0.00e+0` |

两组耗时分别记录自不同主机与运行方式，不做跨机加速比折算。HiGHS 采集于 `Apple M4` 20 次中位数，Rudra 为自报 AMD Ryzen 5 8600G 单次 `elapsed_ms`。文件级校验和见 [`v2-milp/results/rudra/SHA256SUMS.txt`](./v2-milp/results/rudra/SHA256SUMS.txt)。

```bash
python3 v2-milp/benchmarks/solve_milp_highs.py
python3 v2-milp/benchmarks/verify_vipr.py
```

---

## 在线试用与本地复现

### 方式一：浏览器在线运行

打开托管在 GitHub Pages 的 **[中文在线运行页](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/zh.html)** 或 [English Live Runner](https://gpsx-lab.github.io/open-industrial-lp-benchmarks/)。无需本地安装即可跑单次求解、50 次测速、松弛变量分析及成本与限值试算。

### 方式二：本地复现

本地环境需要 Python 3（已安装 `scipy`）以及 Node.js 18 及以上版本：

```bash
git clone https://github.com/GPSX-LAB/open-industrial-lp-benchmarks.git
cd open-industrial-lp-benchmarks

# 1. 用 SciPy HiGHS 计算参考最优解 -> 写入 results/highs-results.json
python3 benchmarks/solve_highs.py

# 2. 用纯 JS 两阶段单纯形求解并校验 <= 1e-6 一致性 -> 写入 results/benchmark-summary.json
node benchmarks/solve_js_simplex.mjs
```

---

## 仓库结构

```text
.
├── .github/workflows/
│   ├── benchmark.yml          # CI：v1 HiGHS 与 JS 对拍门禁 + v2-milp HiGHS 与 VIPR v1.1 审计
│   └── pages.yml              # CD：构建并发布 GitHub Pages 在线运行页
├── benchmarks/
│   ├── simplex-core.mjs       # 零依赖两阶段单纯形 ESM 模块（Node 与浏览器通用）
│   ├── solve_js_simplex.mjs   # Node 50 次测速与交叉验证脚本
│   └── solve_highs.py         # Python SciPy HiGHS 参考求解脚本
├── datasets/                  # 5 个 MIT 协议工业 LP 数据集 JSON
├── docs/                      # 静态界面（index.html、zh.html、coal-h5.html 与 5 页图解资源）
├── results/                   # HiGHS 与 JS 单纯形参考输出 JSON
├── scripts/
│   └── build-pages.sh         # 组装 _site/ 静态包供本地预览或 Pages 发布
└── v2-milp/                   # 工业 MILP .mps 套件、HiGHS 与 Rudra 结果、VIPR v1.1 校验器
    ├── README.md              # 数学建模说明、有理数审计结果与跨机计时边界
    ├── benchmarks/            # solve_milp_highs.py 与精确有理数校验 verify_vipr.py
    ├── datasets/              # 05-cnc-bar-cutting-milp.mps 与 06-multiload-foundry-blend-milp.mps
    └── results/               # highs-milp-results.json 与已验算 rudra/ 交付件
```

---

## 数据集说明

[`datasets/`](./datasets) 下的每个 JSON 文件均采用脱敏参考价格与公开行业标准区间，不含任何真实客户或工厂机密数据：

1. [`01-foundry-gray-iron-a48.json`](./datasets/01-foundry-gray-iron-a48.json)：7 种炉料配比，约束 `C`、`Si`、`Mn`、`S`、`P` 含量及总质量分数 `= 1.0`。
2. [`02-coal-thermal-blend.json`](./datasets/02-coal-thermal-blend.json)：6 种煤源掺配，约束发热量 `GCV >= 5650 kcal/kg`、灰分 `Ash <= 13.0%`、硫分 `Sulfur <= 0.72%`、挥发分 `VM` 在 `25.0%` 至 `31.5%` 之间及全水 `TM <= 11.5%`。
3. [`03-concrete-aci211-readymix.json`](./datasets/03-concrete-aci211-readymix.json)：绝对体积法产量 `980 L/m³`，水胶比 `w/cm <= 0.45`，胶凝材料总量 `>= 360 kg/m³`，掺合料上限 `<= 40%`，粉煤灰上限 `<= 25%`，砂率在 `0.38` 至 `0.46` 之间。
4. [`04-feed-broiler-grower.json`](./datasets/04-feed-broiler-grower.json)：8 种饲料原料，平衡代谢能 `>= 3050 kcal/kg`、粗蛋白、赖氨酸、蛋氨酸、钙含量（`0.84%` 至 `1.00%`）、有效磷与粗纤维。
5. [`05-cnc-bar-cutting-patterns.json`](./datasets/05-cnc-bar-cutting-patterns.json)：基于 `6000 mm` 不锈钢圆棒原料的 11 种下料切法，满足 4 种订单长度需求。

---

## 完整行业计算器

这套跑在浏览器端内存里的两阶段单纯形引擎，同时驱动 [GPSX LAB](https://gpsx.io/) 的 5 个完整行业交互工作台：

| 行业计算器 | 在线工作台地址 |
| :--- | :--- |
| 铸造炉料配比 | [gpsx.io/foundry/](https://gpsx.io/foundry/) |
| 动力煤与炼焦配煤 | [gpsx.io/coal/](https://gpsx.io/coal/) |
| 商混配合比设计 | [gpsx.io/concrete/](https://gpsx.io/concrete/) |
| 饲料最低成本配方 | [gpsx.io/feed/](https://gpsx.io/feed/) |
| CNC 板材套料与切割成本 | [gpsx.io/cnc/](https://gpsx.io/cnc/) |

所有计算均在本地浏览器标签页内完成，优化过程中不会上传原料配方、供应商报价或化验单数据。

---

## 开源协议

[MIT](./LICENSE)，GPSX LAB LLC。
