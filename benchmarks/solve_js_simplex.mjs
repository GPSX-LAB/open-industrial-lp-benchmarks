#!/usr/bin/env node

/**
 * Zero-dependency 2-Phase Simplex LP Solver benchmark runner & cross-validator against SciPy HiGHS.
 * Implements Bland's anti-cycling rule fully in standard ESM JavaScript.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { buildLpProblem, computeMaxViolation, solveLinearProgram } from './simplex-core.mjs';

export { buildLpProblem, computeMaxViolation, solveLinearProgram };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATASETS_DIR = path.join(ROOT, 'datasets');
const RESULTS_DIR = path.join(ROOT, 'results');
const HIGHS_RESULTS_PATH = path.join(RESULTS_DIR, 'highs-results.json');

const ITERATIONS = 50;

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
