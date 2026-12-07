import { buildLpProblem, computeMaxViolation, solveLinearProgram } from './benchmarks/simplex-core.mjs';

const IS_ZH = document.documentElement.lang.toLowerCase().startsWith('zh');

const DATASET_FILES = [
  '01-foundry-gray-iron-a48.json',
  '02-coal-thermal-blend.json',
  '03-concrete-aci211-readymix.json',
  '04-feed-broiler-grower.json',
  '05-cnc-bar-cutting-patterns.json',
];

const SLIDE_FOLDERS = {
  '01-foundry-gray-iron-a48': '01-foundry',
  '02-coal-thermal-blend': '02-coal',
  '03-concrete-aci211-readymix': '03-concrete',
  '04-feed-broiler-grower': '04-feed',
  '05-cnc-bar-cutting-patterns': '05-cnc',
};

const VERTICAL_URLS = {
  foundry: 'https://gpsx.io/foundry/',
  coal: 'https://gpsx.io/coal/',
  concrete: 'https://gpsx.io/concrete/',
  feed: 'https://gpsx.io/feed/',
  cnc: 'https://gpsx.io/cnc/',
};

const T = IS_ZH
  ? {
      std: '标准',
      highsRef: (v, u) => `HiGHS 参考值: ${v.toFixed(4)} ${u}`,
      customInput: '参数已修改（自定义敏感性测算）',
      noHighs: '暂无 HiGHS 参考值',
      passDiff: '通过 (<= 1e-6)',
      checkDiff: '待检查 (> 1e-6)',
      custom: '自定义',
      resetCompare: '点击恢复默认参数以对比 HiGHS',
      feasible: 'OPTIMAL · 全部约束满足',
      residualWarn: '存在约束残差警告',
      infeasible: '无解 (INFEASIBLE)',
      infeasibleSub: '当前上下界下无可行配方',
      adjustBounds: '请放宽上下限后重试',
      pivots: (n) => `${n} 步`,
      medianSub: (s) => `50 次中位数（单次 ${s.toFixed(3)} ms）`,
      singleSub: (h) => `单次求解（${h ? `HiGHS: ${h.medianMs.toFixed(3)} ms` : '可点 50 次测速'}）`,
      binding: 'Binding (紧约束)',
      slackOk: 'Slack OK',
      violated: '超限',
      allPassed: (d) => `全部 5 套通过 · 最大相对误差 ${d.toExponential(2)}`,
      checkFailed: '校验未通过',
      slideLabel: (i) => `第 ${i} 页 / 共 5 页`,
    }
  : {
      std: 'Standard',
      highsRef: (v, u) => `HiGHS ref: ${v.toFixed(4)} ${u}`,
      customInput: 'Inputs modified (custom sensitivity run)',
      noHighs: 'HiGHS ref unavailable',
      passDiff: 'PASS (<= 1e-6)',
      checkDiff: 'CHECK (> 1e-6)',
      custom: 'Custom',
      resetCompare: 'Reset inputs to compare with HiGHS',
      feasible: 'OPTIMAL · Feasible',
      residualWarn: 'Constraint residual warning',
      infeasible: 'INFEASIBLE',
      infeasibleSub: 'No feasible mix under current bounds',
      adjustBounds: 'Adjust Min/Max bounds',
      pivots: (n) => `${n} pivots`,
      medianSub: (s) => `50× median (${s.toFixed(3)} ms single)`,
      singleSub: (h) => `Single run (${h ? `HiGHS: ${h.medianMs.toFixed(3)} ms` : 'click 50× for median'})`,
      binding: 'Binding',
      slackOk: 'Slack OK',
      violated: 'VIOLATED',
      allPassed: (d) => `ALL 5 PASSED · Max Rel Diff ${d.toExponential(2)}`,
      checkFailed: 'CHECK FAILED',
      slideLabel: (i) => `Slide ${i} / 5`,
    };

const state = {
  datasets: [],
  workingCopy: null,
  highsMap: new Map(),
  activeIndex: 0,
  activeSlideIndex: 0,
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
  slidesCarousel: document.getElementById('slides-carousel'),
  slidesTrack: document.getElementById('slides-track'),
  slidesThumbs: document.getElementById('slides-thumbs'),
  slidesBadge: document.getElementById('slides-badge'),
  btnSlidePrev: document.getElementById('btn-slide-prev'),
  btnSlideNext: document.getElementById('btn-slide-next'),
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

function updateSlideIndicator(idx) {
  state.activeSlideIndex = idx;
  if (el.slidesBadge) {
    el.slidesBadge.textContent = `${idx + 1} / 5`;
  }
  if (el.slidesThumbs) {
    Array.from(el.slidesThumbs.children).forEach((btn, i) => {
      btn.classList.toggle('active', i === idx);
    });
  }
}

function goToSlide(idx) {
  const clamped = ((idx % 5) + 5) % 5;
  if (el.slidesTrack && el.slidesTrack.clientWidth > 0) {
    el.slidesTrack.scrollTo({ left: clamped * el.slidesTrack.clientWidth, behavior: 'smooth' });
  }
  updateSlideIndicator(clamped);
}

function renderSlides(datasetId) {
  if (!el.slidesTrack || !el.slidesThumbs) return;
  const folder = SLIDE_FOLDERS[datasetId];
  el.slidesTrack.innerHTML = '';
  el.slidesThumbs.innerHTML = '';
  if (!folder) return;

  for (let i = 1; i <= 5; i++) {
    const src = `./assets/slides/${folder}/slide-0${i}.png`;

    const slideLink = document.createElement('a');
    slideLink.className = 'carousel-slide';
    slideLink.href = src;
    slideLink.target = '_blank';
    slideLink.rel = 'noopener';

    const img = document.createElement('img');
    img.src = src;
    img.alt = `${datasetId} ${T.slideLabel(i)}`;
    slideLink.appendChild(img);
    el.slidesTrack.appendChild(slideLink);

    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.className = `thumb-btn${i === 1 ? ' active' : ''}`;
    thumbBtn.setAttribute('aria-label', T.slideLabel(i));

    const tImg = document.createElement('img');
    tImg.src = src;
    tImg.alt = `${datasetId} thumb ${i}`;
    tImg.loading = 'lazy';

    const tCap = document.createElement('div');
    tCap.className = 'thumb-label';
    tCap.textContent = `${i} / 5`;

    thumbBtn.appendChild(tImg);
    thumbBtn.appendChild(tCap);
    thumbBtn.addEventListener('click', () => goToSlide(i - 1));
    el.slidesThumbs.appendChild(thumbBtn);
  }

  if (el.slidesTrack) {
    el.slidesTrack.scrollLeft = 0;
  }
  updateSlideIndicator(0);
}

function selectDataset(idx) {
  state.activeIndex = idx;
  state.workingCopy = cloneDataset(state.datasets[idx]);
  state.isModified = false;
  state.lastBenchMedianMs = null;
  renderTabs();
  renderVariablesEditor();
  renderSlides(state.workingCopy.id);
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
      pill.textContent = T.infeasible;
    } else if (!isOk) {
      pill.className = 'status-pill err';
      pill.textContent = T.violated;
    } else if (isBinding) {
      pill.className = 'status-pill binding';
      pill.textContent = T.binding;
    } else {
      pill.className = 'status-pill ok';
      pill.textContent = T.slackOk;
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

  el.meta.innerHTML = `<strong>${ds.name}</strong> &middot; ${T.std}: <code>${ds.standardRef}</code> &middot; ${ds.description}`;
  el.workbenchLink.href = VERTICAL_URLS[ds.vertical] ?? 'https://gpsx.io';

  const highs = state.highsMap.get(ds.id);
  const highsObj = highs ? highs.objectiveValue : null;

  if (sol.feasible) {
    el.kpiObj.textContent = `${sol.objectiveValue.toFixed(4)} ${ds.unit}`;
    el.kpiObjSub.textContent =
      highsObj !== null && !state.isModified
        ? T.highsRef(highsObj, ds.unit)
        : state.isModified
          ? T.customInput
          : T.noHighs;

    if (highsObj !== null && !state.isModified) {
      const relDiff = Math.abs(sol.objectiveValue - highsObj) / Math.max(1, Math.abs(highsObj));
      el.kpiDiff.textContent = relDiff.toExponential(2);
      el.kpiDiffSub.textContent = relDiff <= 1e-6 ? T.passDiff : T.checkDiff;
    } else {
      el.kpiDiff.textContent = T.custom;
      el.kpiDiffSub.textContent = T.resetCompare;
    }

    const maxViol = computeMaxViolation(ds, sol.x);
    el.kpiViol.textContent = maxViol.toExponential(2);
    el.kpiViolSub.textContent = maxViol <= 1e-7 ? T.feasible : T.residualWarn;
  } else {
    el.kpiObj.textContent = T.infeasible;
    el.kpiObjSub.textContent = T.infeasibleSub;
    el.kpiDiff.textContent = '—';
    el.kpiDiffSub.textContent = T.adjustBounds;
    el.kpiViol.textContent = '—';
    el.kpiViolSub.textContent = T.infeasible;
  }

  const timeMain = state.lastBenchMedianMs !== null ? `${state.lastBenchMedianMs.toFixed(3)} ms` : `${singleMs.toFixed(3)} ms`;
  el.kpiTime.textContent = `${timeMain} · ${T.pivots(sol.iterations)}`;
  el.kpiTimeSub.textContent =
    state.lastBenchMedianMs !== null ? T.medianSub(singleMs) : T.singleSub(highs);

  renderVariablesEditor(sol.feasible ? sol.x : null);
  renderConstraints(ds, sol);
}

function run50xBenchmark() {
  const problem = buildLpProblem(state.workingCopy);
  solveLinearProgram(problem);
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
  el.allBadge.textContent = allPassed ? T.allPassed(maxRelDiff) : T.checkFailed;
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
    el.btnSlidePrev?.addEventListener('click', () => goToSlide(state.activeSlideIndex - 1));
    el.btnSlideNext?.addEventListener('click', () => goToSlide(state.activeSlideIndex + 1));
    el.slidesCarousel?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') goToSlide(state.activeSlideIndex - 1);
      if (e.key === 'ArrowRight') goToSlide(state.activeSlideIndex + 1);
    });
    el.slidesTrack?.addEventListener('scroll', () => {
      if (el.slidesTrack.clientWidth > 0) {
        const idx = Math.round(el.slidesTrack.scrollLeft / el.slidesTrack.clientWidth);
        if (idx !== state.activeSlideIndex && idx >= 0 && idx < 5) {
          updateSlideIndicator(idx);
        }
      }
    }, { passive: true });

    selectDataset(0);
  } catch (err) {
    el.meta.textContent = `Error loading benchmark datasets: ${err.message}`;
  }
}

init();
