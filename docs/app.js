import { buildLpProblem, computeMaxViolation, solveLinearProgram } from './benchmarks/simplex-core.mjs';

const DATASET_FILES = [
  '01-foundry-gray-iron-a48.json',
  '02-coal-thermal-blend.json',
  '03-concrete-aci211-readymix.json',
  '04-feed-broiler-grower.json',
  '05-cnc-bar-cutting-patterns.json',
];

const VERTICAL_URLS = {
  foundry: 'https://gpsx.io/foundry/',
  coal: 'https://gpsx.io/coal/',
  concrete: 'https://gpsx.io/concrete/',
  feed: 'https://gpsx.io/feed/',
  cnc: 'https://gpsx.io/cnc/',
};

const state = {
  datasets: [],
  workingCopy: null,
  highsMap: new Map(),
  activeIndex: 0,
  isModified: false,
  lastBenchMedianMs: null,
};

const el = {
  tabs: document.getElementById('dataset-tabs'),
  meta: document.getElementById('dataset-meta'),
  kpiObj: document.getElementById('kpi-obj'),
  kpiObjSub: document.getElementById('kpi-obj-sub'),
  kpiDiff: document.getElementById('kpi-diff'),
  kpiDiffSub: document.getElementById('kpi-diff-sub'),
  kpiTime: document.getElementById('kpi-time'),
  kpiTimeSub: document.getElementById('kpi-time-sub'),
  kpiViol: document.getElementById('kpi-viol'),
  kpiViolSub: document.getElementById('kpi-viol-sub'),
  varsBody: document.getElementById('variables-body'),
  constraintsBody: document.getElementById('constraints-body'),
  workbenchLink: document.getElementById('vertical-workbench-link'),
  allPanel: document.getElementById('all-results-panel'),
  allBody: document.getElementById('all-results-body'),
  allBadge: document.getElementById('all-summary-badge'),
  btnSolve: document.getElementById('btn-solve'),
  btnBench: document.getElementById('btn-bench'),
  btnBenchAll: document.getElementById('btn-bench-all'),
  btnReset: document.getElementById('btn-reset'),
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function cloneDataset(ds) {
  return JSON.parse(JSON.stringify(ds));
}

async function fetchJson(path) {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`Failed to load ${path}: HTTP ${res.status}`);
  }
  return res.json();
}

function renderTabs() {
  el.tabs.innerHTML = '';
  state.datasets.forEach((ds, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tab-btn${idx === state.activeIndex ? ' active' : ''}`;
    btn.textContent = ds.id;
    btn.addEventListener('click', () => selectDataset(idx));
    el.tabs.appendChild(btn);
  });
}

function selectDataset(idx) {
  state.activeIndex = idx;
  state.workingCopy = cloneDataset(state.datasets[idx]);
  state.isModified = false;
  state.lastBenchMedianMs = null;
  renderTabs();
  renderVariablesEditor();
  solveAndRender();
}

function renderVariablesEditor(solutionX = null) {
  const ds = state.workingCopy;
  el.varsBody.innerHTML = '';

  ds.variables.forEach((v, idx) => {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    tdName.textContent = v.name;
    tr.appendChild(tdName);

    const tdCost = document.createElement('td');
    const costInput = document.createElement('input');
    costInput.type = 'number';
    costInput.step = 'any';
    costInput.className = 'cell-input';
    costInput.value = String(v.cost);
    costInput.ariaLabel = `${v.name} cost`;
    costInput.addEventListener('input', () => {
      const val = Number(costInput.value);
      if (Number.isFinite(val)) {
        v.cost = val;
        state.isModified = true;
      }
    });
    tdCost.appendChild(costInput);
    tr.appendChild(tdCost);

    const tdMin = document.createElement('td');
    const minInput = document.createElement('input');
    minInput.type = 'number';
    minInput.step = 'any';
    minInput.className = 'cell-input';
    minInput.value = String(v.min);
    minInput.ariaLabel = `${v.name} min`;
    minInput.addEventListener('input', () => {
      const val = Number(minInput.value);
      if (Number.isFinite(val)) {
        v.min = val;
        state.isModified = true;
      }
    });
    tdMin.appendChild(minInput);
    tr.appendChild(tdMin);

    const tdMax = document.createElement('td');
    const maxInput = document.createElement('input');
    maxInput.type = 'number';
    maxInput.step = 'any';
    maxInput.className = 'cell-input';
    maxInput.placeholder = 'None';
    maxInput.value = v.max === null || v.max === undefined ? '' : String(v.max);
    maxInput.ariaLabel = `${v.name} max`;
    maxInput.addEventListener('input', () => {
      const raw = maxInput.value.trim();
      if (raw === '') {
        v.max = null;
        state.isModified = true;
      } else {
        const val = Number(raw);
        if (Number.isFinite(val)) {
          v.max = val;
          state.isModified = true;
        }
      }
    });
    tdMax.appendChild(maxInput);
    tr.appendChild(tdMax);

    const tdOpt = document.createElement('td');
    if (solutionX) {
      const val = solutionX[idx];
      tdOpt.className = val > 1e-8 ? 'num-strong' : 'num-muted';
      tdOpt.textContent = val.toFixed(6);
    } else {
      tdOpt.className = 'num-muted';
      tdOpt.textContent = '—';
    }
    tr.appendChild(tdOpt);

    el.varsBody.appendChild(tr);
  });
}

function renderConstraints(ds, sol) {
  el.constraintsBody.innerHTML = '';

  const appendRow = (name, typeLabel, lhs, rhs, slack, isOk) => {
    const tr = document.createElement('tr');
    const isBinding = isOk && Math.abs(slack) <= 1e-6;

    const tdName = document.createElement('td');
    tdName.textContent = name;
    tr.appendChild(tdName);

    const tdType = document.createElement('td');
    tdType.className = 'num-muted';
    tdType.textContent = typeLabel;
    tr.appendChild(tdType);

    const tdLhs = document.createElement('td');
    tdLhs.className = 'num';
    tdLhs.textContent = sol.feasible ? lhs.toFixed(6) : '—';
    tr.appendChild(tdLhs);

    const tdRhs = document.createElement('td');
    tdRhs.className = 'num';
    tdRhs.textContent = rhs.toFixed(6);
    tr.appendChild(tdRhs);

    const tdSlack = document.createElement('td');
    tdSlack.className = 'num';
    tdSlack.textContent = sol.feasible ? slack.toFixed(6) : '—';
    tr.appendChild(tdSlack);

    const tdState = document.createElement('td');
    const pill = document.createElement('span');
    if (!sol.feasible) {
      pill.className = 'status-pill err';
      pill.textContent = 'INFEASIBLE';
    } else if (!isOk) {
      pill.className = 'status-pill err';
      pill.textContent = 'VIOLATED';
    } else if (isBinding) {
      pill.className = 'status-pill binding';
      pill.textContent = 'Binding';
    } else {
      pill.className = 'status-pill ok';
      pill.textContent = 'Slack OK';
    }
    tdState.appendChild(pill);
    tr.appendChild(tdState);

    el.constraintsBody.appendChild(tr);
  };

  for (const c of ds.eqConstraints ?? []) {
    const lhs = c.coeffs.reduce((sum, a, i) => sum + a * sol.x[i], 0);
    const slack = Math.abs(lhs - c.rhs);
    appendRow(c.name, 'EQ (=)', lhs, c.rhs, slack, slack <= 1e-6);
  }

  for (const c of ds.leConstraints ?? []) {
    const lhs = c.coeffs.reduce((sum, a, i) => sum + a * sol.x[i], 0);
    const slack = c.rhs - lhs;
    appendRow(c.name, 'LE (<=)', lhs, c.rhs, slack, slack >= -1e-6);
  }
}

function solveAndRender(benchMedianMs = null) {
  const ds = state.workingCopy;
  const problem = buildLpProblem(ds);
  const t0 = performance.now();
  const sol = solveLinearProgram(problem);
  const singleMs = performance.now() - t0;

  if (benchMedianMs !== null) {
    state.lastBenchMedianMs = benchMedianMs;
  }

  el.meta.innerHTML = `<strong>${ds.name}</strong> &middot; Standard: <code>${ds.standardRef}</code> &middot; ${ds.description}`;
  el.workbenchLink.href = VERTICAL_URLS[ds.vertical] ?? 'https://gpsx.io';

  const highs = state.highsMap.get(ds.id);
  const highsObj = highs ? highs.objectiveValue : null;

  if (sol.feasible) {
    el.kpiObj.textContent = `${sol.objectiveValue.toFixed(4)} ${ds.unit}`;
    el.kpiObjSub.textContent =
      highsObj !== null && !state.isModified
        ? `HiGHS ref: ${highsObj.toFixed(4)} ${ds.unit}`
        : state.isModified
          ? 'Inputs modified (custom sensitivity run)'
          : 'HiGHS ref unavailable';

    if (highsObj !== null && !state.isModified) {
      const relDiff = Math.abs(sol.objectiveValue - highsObj) / Math.max(1, Math.abs(highsObj));
      el.kpiDiff.textContent = relDiff.toExponential(2);
      el.kpiDiffSub.textContent = relDiff <= 1e-6 ? 'PASS (<= 1e-6)' : 'CHECK (> 1e-6)';
    } else {
      el.kpiDiff.textContent = 'Custom';
      el.kpiDiffSub.textContent = 'Reset inputs to compare with HiGHS';
    }

    const maxViol = computeMaxViolation(ds, sol.x);
    el.kpiViol.textContent = maxViol.toExponential(2);
    el.kpiViolSub.textContent = maxViol <= 1e-7 ? 'OPTIMAL · Feasible' : 'Constraint residual warning';
  } else {
    el.kpiObj.textContent = 'INFEASIBLE';
    el.kpiObjSub.textContent = 'No feasible mix under current bounds';
    el.kpiDiff.textContent = '—';
    el.kpiDiffSub.textContent = 'Adjust Min/Max bounds';
    el.kpiViol.textContent = '—';
    el.kpiViolSub.textContent = 'INFEASIBLE';
  }

  const timeMain = state.lastBenchMedianMs !== null ? `${state.lastBenchMedianMs.toFixed(3)} ms` : `${singleMs.toFixed(3)} ms`;
  el.kpiTime.textContent = `${timeMain} · ${sol.iterations} pivots`;
  el.kpiTimeSub.textContent =
    state.lastBenchMedianMs !== null
      ? `50× median (${singleMs.toFixed(3)} ms single)`
      : `Single run (${highs ? `HiGHS: ${highs.medianMs.toFixed(3)} ms` : 'click 50× for median'})`;

  renderVariablesEditor(sol.feasible ? sol.x : null);
  renderConstraints(ds, sol);
}

function run50xBenchmark() {
  const problem = buildLpProblem(state.workingCopy);
  solveLinearProgram(problem); // warm-up
  const timings = [];
  for (let i = 0; i < 50; i++) {
    const t0 = performance.now();
    solveLinearProgram(problem);
    timings.push(performance.now() - t0);
  }
  solveAndRender(median(timings));
}

function runAll5Benchmarks() {
  el.allPanel.classList.remove('hidden');
  el.allBody.innerHTML = '';

  let maxRelDiff = 0;
  let allPassed = true;

  for (const ds of state.datasets) {
    const problem = buildLpProblem(ds);
    const warm = solveLinearProgram(problem);
    const timings = [];
    let lastSol = warm;
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      lastSol = solveLinearProgram(problem);
      timings.push(performance.now() - t0);
    }

    const maxViol = computeMaxViolation(ds, lastSol.x);
    const highs = state.highsMap.get(ds.id);
    const highsObj = highs ? highs.objectiveValue : null;
    const relDiff =
      highsObj !== null ? Math.abs(lastSol.objectiveValue - highsObj) / Math.max(1, Math.abs(highsObj)) : null;

    if (relDiff !== null) {
      maxRelDiff = Math.max(maxRelDiff, relDiff);
      if (relDiff > 1e-6) allPassed = false;
    }
    if (!lastSol.feasible || maxViol > 1e-7) allPassed = false;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="num">${ds.id}</td>
      <td class="num">${ds.variables.length} &times; ${problem.leConstraints.length + problem.eqConstraints.length}</td>
      <td class="num-strong">${lastSol.objectiveValue.toFixed(4)} ${ds.unit}</td>
      <td class="num">${highsObj !== null ? `${highsObj.toFixed(4)} ${ds.unit}` : '—'}</td>
      <td class="num">${relDiff !== null ? relDiff.toExponential(2) : '—'}</td>
      <td class="num">${lastSol.iterations}</td>
      <td class="num">${median(timings).toFixed(3)}</td>
      <td class="num">${maxViol.toExponential(2)}</td>
    `;
    el.allBody.appendChild(tr);
  }

  el.allBadge.className = `status-pill ${allPassed ? 'ok' : 'err'}`;
  el.allBadge.textContent = allPassed
    ? `ALL 5 PASSED · Max Rel Diff ${maxRelDiff.toExponential(2)}`
    : 'CHECK FAILED';
}

async function init() {
  try {
    const [highsData, ...datasets] = await Promise.all([
      fetchJson('./results/highs-results.json').catch(() => ({ results: [] })),
      ...DATASET_FILES.map((file) => fetchJson(`./datasets/${file}`)),
    ]);

    state.datasets = datasets;
    for (const row of highsData.results ?? []) {
      state.highsMap.set(row.id, row);
    }

    el.btnSolve.addEventListener('click', () => {
      state.lastBenchMedianMs = null;
      solveAndRender();
    });
    el.btnBench.addEventListener('click', run50xBenchmark);
    el.btnBenchAll.addEventListener('click', runAll5Benchmarks);
    el.btnReset.addEventListener('click', () => selectDataset(state.activeIndex));

    selectDataset(0);
  } catch (err) {
    el.meta.textContent = `Error loading benchmark datasets: ${err.message}`;
  }
}

init();
