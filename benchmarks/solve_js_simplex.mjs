#!/usr/bin/env node

/**
 * Zero-dependency 2-Phase Simplex LP Solver benchmark runner & cross-validator against SciPy HiGHS.
 * Implements Bland's anti-cycling rule fully in standard ESM JavaScript.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATASETS_DIR = path.join(ROOT, 'datasets');
const RESULTS_DIR = path.join(ROOT, 'results');
const HIGHS_RESULTS_PATH = path.join(RESULTS_DIR, 'highs-results.json');

const ITERATIONS = 50;
const TOL = 1e-9;

function pivot(tableau, rows, cols, leaveRow, enterCol) {
  const diag = tableau[leaveRow][enterCol];
  if (Math.abs(diag) < TOL) return;
  for (let j = 0; j < cols; j++) {
    tableau[leaveRow][j] /= diag;
  }
  for (let i = 0; i < rows; i++) {
    if (i === leaveRow) continue;
    const factor = tableau[i][enterCol];
    if (Math.abs(factor) < TOL) continue;
    for (let j = 0; j < cols; j++) {
      tableau[i][j] -= factor * tableau[leaveRow][j];
    }
    tableau[i][enterCol] = 0;
  }
}

function runSimplexIterations(tableau, basis, m, totalVars, maxIter, allowedColLimit) {
  const rhsCol = totalVars;
  const objRow = m;
  const cols = totalVars + 1;
  let iterations = 0;

  while (iterations < maxIter) {
    let enterCol = -1;
    for (let j = 0; j < allowedColLimit; j++) {
      if (tableau[objRow][j] < -1e-8) {
        enterCol = j;
        break;
      }
    }
    if (enterCol === -1) {
      return { status: 'optimal', iterations };
    }

    let leaveRow = -1;
    let minRatio = Infinity;
    for (let i = 0; i < m; i++) {
      const a = tableau[i][enterCol];
      if (a > 1e-9) {
        const ratio = Math.max(0, tableau[i][rhsCol]) / a;
        if (
          ratio < minRatio - 1e-11 ||
          (Math.abs(ratio - minRatio) <= 1e-11 && (leaveRow === -1 || basis[i] < basis[leaveRow]))
        ) {
          minRatio = ratio;
          leaveRow = i;
        }
      }
    }

    if (leaveRow === -1) {
      return { status: 'unbounded', iterations };
    }

    pivot(tableau, m + 1, cols, leaveRow, enterCol);
    basis[leaveRow] = enterCol;
    iterations++;
  }

  return { status: 'limit', iterations };
}

export function solveLinearProgram(problem) {
  const n = problem.objective.length;
  const maxIter = problem.maxIterations ?? 2000;
  const rows = [];

  for (const c of problem.leConstraints) {
    if (c.rhs < -TOL) {
      rows.push({
        coeffs: c.coeffs.map((v) => -v),
        rhs: -c.rhs,
        kind: 'ge',
      });
    } else {
      rows.push({
        coeffs: c.coeffs.slice(),
        rhs: Math.max(0, c.rhs),
        kind: 'le',
      });
    }
  }

  for (const c of problem.eqConstraints ?? []) {
    if (c.rhs < -TOL) {
      rows.push({
        coeffs: c.coeffs.map((v) => -v),
        rhs: -c.rhs,
        kind: 'eq',
      });
    } else {
      rows.push({
        coeffs: c.coeffs.slice(),
        rhs: Math.max(0, c.rhs),
        kind: 'eq',
      });
    }
  }

  const m = rows.length;
  if (m === 0 || n === 0) {
    return {
      feasible: true,
      x: new Array(n).fill(0),
      objectiveValue: 0,
      iterations: 0,
    };
  }

  const slackCols = new Array(m).fill(-1);
  const artCols = new Array(m).fill(-1);
  let nextCol = n;

  for (let i = 0; i < m; i++) {
    if (rows[i].kind === 'le' || rows[i].kind === 'ge') {
      slackCols[i] = nextCol++;
    }
  }
  const nonArtCols = nextCol;
  for (let i = 0; i < m; i++) {
    if (rows[i].kind === 'ge' || rows[i].kind === 'eq') {
      artCols[i] = nextCol++;
    }
  }

  const totalVars = nextCol;
  const rhsCol = totalVars;
  const cols = totalVars + 1;
  const tableau = Array.from({ length: m + 1 }, () => new Array(cols).fill(0));
  const basis = new Array(m).fill(-1);

  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      tableau[i][j] = rows[i].coeffs[j] ?? 0;
    }
    if (rows[i].kind === 'le') {
      tableau[i][slackCols[i]] = 1;
      basis[i] = slackCols[i];
    } else if (rows[i].kind === 'ge') {
      tableau[i][slackCols[i]] = -1;
      tableau[i][artCols[i]] = 1;
      basis[i] = artCols[i];
    } else {
      tableau[i][artCols[i]] = 1;
      basis[i] = artCols[i];
    }
    tableau[i][rhsCol] = rows[i].rhs;
  }

  let totalIterations = 0;

  if (totalVars > nonArtCols) {
    const p1Row = m;
    for (let j = nonArtCols; j < totalVars; j++) {
      tableau[p1Row][j] = 1;
    }
    for (let i = 0; i < m; i++) {
      if (artCols[i] >= 0) {
        for (let j = 0; j < cols; j++) {
          tableau[p1Row][j] -= tableau[i][j];
        }
      }
    }

    const p1 = runSimplexIterations(tableau, basis, m, totalVars, maxIter, totalVars);
    totalIterations += p1.iterations;

    const phase1Obj = -tableau[p1Row][rhsCol];
    if (p1.status !== 'optimal' || phase1Obj > 1e-6) {
      return {
        feasible: false,
        x: new Array(n).fill(0),
        objectiveValue: Infinity,
        iterations: totalIterations,
      };
    }

    for (let i = 0; i < m; i++) {
      if (basis[i] >= nonArtCols) {
        let pivoted = false;
        for (let j = 0; j < nonArtCols; j++) {
          if (Math.abs(tableau[i][j]) > 1e-8) {
            pivot(tableau, m + 1, cols, i, j);
            basis[i] = j;
            pivoted = true;
            break;
          }
        }
        if (!pivoted) {
          for (let j = 0; j < cols; j++) {
            tableau[i][j] = 0;
          }
        }
      }
    }
  }

  const objRow = m;
  for (let j = 0; j < cols; j++) {
    tableau[objRow][j] = 0;
  }
  for (let j = 0; j < n; j++) {
    tableau[objRow][j] = problem.objective[j] ?? 0;
  }
  for (let i = 0; i < m; i++) {
    const bCol = basis[i];
    if (bCol >= 0 && bCol < nonArtCols) {
      const cB = tableau[objRow][bCol];
      if (Math.abs(cB) > TOL) {
        for (let j = 0; j < nonArtCols; j++) {
          tableau[objRow][j] -= cB * tableau[i][j];
        }
        tableau[objRow][rhsCol] -= cB * tableau[i][rhsCol];
      }
    }
  }

  const p2 = runSimplexIterations(tableau, basis, m, totalVars, maxIter, nonArtCols);
  totalIterations += p2.iterations;

  if (p2.status === 'unbounded') {
    return {
      feasible: false,
      x: new Array(n).fill(0),
      objectiveValue: -Infinity,
      iterations: totalIterations,
    };
  }

  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) {
    if (basis[i] >= 0 && basis[i] < n) {
      x[basis[i]] = Math.max(0, tableau[i][rhsCol]);
    }
  }

  let objectiveValue = 0;
  for (let j = 0; j < n; j++) {
    objectiveValue += (problem.objective[j] ?? 0) * x[j];
  }

  return {
    feasible: p2.status === 'optimal',
    x,
    objectiveValue,
    iterations: totalIterations,
  };
}

function buildLpProblem(dataset) {
  const n = dataset.variables.length;
  const objective = dataset.variables.map((v) => v.cost);
  const leConstraints = dataset.leConstraints.map((c) => ({
    coeffs: c.coeffs.slice(),
    rhs: c.rhs,
  }));
  const eqConstraints = (dataset.eqConstraints ?? []).map((c) => ({
    coeffs: c.coeffs.slice(),
    rhs: c.rhs,
  }));

  for (let j = 0; j < n; j++) {
    const v = dataset.variables[j];
    if (v.min > 0) {
      const coeffs = new Array(n).fill(0);
      coeffs[j] = -1;
      leConstraints.push({ coeffs, rhs: -v.min });
    }
    if (v.max !== null && v.max !== undefined) {
      const coeffs = new Array(n).fill(0);
      coeffs[j] = 1;
      leConstraints.push({ coeffs, rhs: v.max });
    }
  }

  return { objective, leConstraints, eqConstraints };
}

function computeMaxViolation(dataset, x) {
  let maxViol = 0;
  for (let j = 0; j < dataset.variables.length; j++) {
    const v = dataset.variables[j];
    const val = x[j];
    if (val < v.min) maxViol = Math.max(maxViol, v.min - val);
    if (v.max !== null && v.max !== undefined && val > v.max) {
      maxViol = Math.max(maxViol, val - v.max);
    }
  }
  for (const c of dataset.leConstraints ?? []) {
    const lhs = c.coeffs.reduce((sum, a, idx) => sum + a * x[idx], 0);
    if (lhs > c.rhs) maxViol = Math.max(maxViol, lhs - c.rhs);
  }
  for (const c of dataset.eqConstraints ?? []) {
    const lhs = c.coeffs.reduce((sum, a, idx) => sum + a * x[idx], 0);
    maxViol = Math.max(maxViol, Math.abs(lhs - c.rhs));
  }
  return maxViol;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function main() {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const highsMap = new Map();
  if (existsSync(HIGHS_RESULTS_PATH)) {
    const parsed = JSON.parse(readFileSync(HIGHS_RESULTS_PATH, 'utf8'));
    for (const row of parsed.results ?? []) {
      highsMap.set(row.id, row);
    }
  }

  const files = readdirSync(DATASETS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const summary = [];
  let maxRelDiff = 0;

  for (const file of files) {
    const dataset = JSON.parse(readFileSync(path.join(DATASETS_DIR, file), 'utf8'));
    const problem = buildLpProblem(dataset);

    // Warm-up
    const warm = solveLinearProgram(problem);
    if (!warm.feasible) {
      throw new Error(`JS Simplex infeasible on ${dataset.id}`);
    }

    const timingsMs = [];
    let lastSol = warm;
    for (let i = 0; i < ITERATIONS; i++) {
      const t0 = performance.now();
      lastSol = solveLinearProgram(problem);
      const t1 = performance.now();
      timingsMs.push(t1 - t0);
    }

    const maxViol = computeMaxViolation(dataset, lastSol.x);
    if (maxViol > 1e-7) {
      throw new Error(`Constraint violation too high on ${dataset.id}: ${maxViol}`);
    }

    const highs = highsMap.get(dataset.id);
    const highsObj = highs ? highs.objectiveValue : null;
    const relDiff =
      highsObj !== null
        ? Math.abs(lastSol.objectiveValue - highsObj) / Math.max(1, Math.abs(highsObj))
        : null;
    if (relDiff !== null) {
      maxRelDiff = Math.max(maxRelDiff, relDiff);
      if (relDiff > 1e-6) {
        throw new Error(
          `JS Simplex diverged from HiGHS on ${dataset.id}: js=${lastSol.objectiveValue}, highs=${highsObj}, relDiff=${relDiff}`,
        );
      }
    }

    const medJs = median(timingsMs);
    const naive = dataset.naiveBaselineCost;
    const savingsAbs = naive - lastSol.objectiveValue;
    const savingsPct = naive > 0 ? (savingsAbs / naive) * 100 : 0;

    summary.push({
      id: dataset.id,
      name: dataset.name,
      vertical: dataset.vertical,
      unit: dataset.unit,
      numVars: dataset.variables.length,
      numConstraints: problem.leConstraints.length + problem.eqConstraints.length,
      highsObjective: highsObj,
      jsSimplexObjective: lastSol.objectiveValue,
      relDiffVsHighs: relDiff,
      jsMedianMs: medJs,
      highsMedianMs: highs ? highs.medianMs : null,
      jsIterations: lastSol.iterations,
      naiveBaselineCost: naive,
      savingsAbs,
      savingsPct,
      maxViolation: maxViol,
    });
  }

  writeFileSync(
    path.join(RESULTS_DIR, 'benchmark-summary.json'),
    JSON.stringify({ iterations: ITERATIONS, maxRelDiffVsHighs: maxRelDiff, results: summary }, null, 2),
    'utf8',
  );

  console.log(`JS 2-Phase Simplex benchmark complete (${summary.length} datasets, max rel diff vs HiGHS: ${maxRelDiff.toExponential(2)}):`);
  for (const r of summary) {
    console.log(
      `  - ${r.id}: js=${r.jsSimplexObjective.toFixed(4)} vs highs=${r.highsObjective?.toFixed(4) ?? 'N/A'} ${r.unit}, ` +
        `relDiff=${r.relDiffVsHighs?.toExponential(2) ?? 'N/A'}, jsMedian=${r.jsMedianMs.toFixed(3)} ms ` +
        `(iters=${r.jsIterations}), saves=${r.savingsPct.toFixed(2)}%`,
    );
  }
}

main();
