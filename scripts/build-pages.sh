#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/_site"

rm -rf "$OUT"
mkdir -p "$OUT/benchmarks"
cp -R "$ROOT/docs/." "$OUT/"
cp -R "$ROOT/datasets" "$OUT/datasets"
cp -R "$ROOT/results" "$OUT/results"
cp "$ROOT/benchmarks/simplex-core.mjs" "$OUT/benchmarks/simplex-core.mjs"

echo "Built static Pages bundle at $OUT"
