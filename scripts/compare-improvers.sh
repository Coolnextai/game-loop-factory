#!/usr/bin/env bash
# Compare improvers fairly: every run starts from a copy of the same project,
# so they share the starting point and the held-out seeds (the project secret).
#
#   scripts/compare-improvers.sh <base-project> <out-dir> <name>=<glf loop args> ...
#
# Example:
#   scripts/compare-improvers.sh ~/sc /tmp/cmp \
#     "rule=--improver rule" \
#     "flash-a=--improver llm --provider deepseek --budget 2" \
#     "pro-a=--improver llm --provider deepseek --model deepseek-v4-pro --budget 5"
#
# Runs one after another (they share the CPU-bound evaluator), each with at
# most 20 rounds and 40 minutes, then prints a table (scripts/summarize-runs.mjs).
# Behind a proxy, export NODE_USE_ENV_PROXY=1 first.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
glf="$here/../bin/glf.js"
base=$(cd "${1:?base project dir}" && pwd)
mkdir -p "${2:?output dir}"
out=$(cd "$2" && pwd)
shift 2
[ -d "$base/.git" ] || { echo "base project must be a glf project (git repo): $base" >&2; exit 2; }

for spec in "$@"; do
  name=${spec%%=*}
  args=${spec#*=}
  if [ -e "$out/$name" ]; then echo "skip $name: $out/$name exists" >&2; continue; fi
  cp -a "$base" "$out/$name"
  echo "== $name: glf loop $args"
  # shellcheck disable=SC2086
  (cd "$out/$name" && node "$glf" loop --iterations 20 --minutes 40 $args > "$out/$name.log" 2>&1) \
    || echo "   $name exited with an error, see $out/$name.log" >&2
  grep -E 'done:|结束：' "$out/$name.log" | sed 's/^/   /' || true
done

node "$here/summarize-runs.mjs" "$out"
