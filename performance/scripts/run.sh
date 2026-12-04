#!/usr/bin/env bash
set -euo pipefail
umask 077

mode="${1:-}"
if [[ "$mode" != "" && "$mode" != "--gui" ]]; then
  echo 'Usage: run.sh [--gui]'
  exit 1
fi
if [[ "$mode" == "--gui" && "${PERFORMANCE_LOCAL:-}" != "true" ]]; then
  echo 'GUI mode is for local performance checks only.'
  exit 1
fi

export PERFORMANCE_RUN_ID="$(node -e 'console.log(crypto.randomUUID())')"
export PERFORMANCE_PRIVATE_DIR="${PERFORMANCE_PRIVATE_DIR:-${TMPDIR:-/tmp}/local-plans-performance}-$PERFORMANCE_RUN_ID"
export PERFORMANCE_RESULTS_DIR="${PERFORMANCE_RESULTS_DIR:-performance/results}/$PERFORMANCE_RUN_ID"
jmeter="${JMETER_BIN:-jmeter}"
command -v "$jmeter" >/dev/null || { echo 'JMeter is required'; exit 1; }

mkdir "$PERFORMANCE_PRIVATE_DIR"
mkdir -p "$PERFORMANCE_RESULTS_DIR"
cleanup() {
  result=$?
  trap - EXIT
  node performance/scripts/data.ts cleanup || result=1
  rm -rf "$PERFORMANCE_PRIVATE_DIR"
  printf '%s\n' "$result" > "$PERFORMANCE_RESULTS_DIR/exit-code.txt"
  echo "Performance run exit status: $result. Results: $PERFORMANCE_RESULTS_DIR"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

run_stage() {
  local stage="$1" result=0
  shift
  echo "Starting $stage"
  "$@" || result=$?
  echo "$stage exit status: $result"
  return "$result"
}

node performance/scripts/settings.ts
node performance/scripts/data.ts seed
for target in manage portal; do
  count="$(node -p "require('$PERFORMANCE_PRIVATE_DIR/references.json').$target.length")"
  if [[ "$count" -gt 0 ]]; then
    run_stage "Cypress $target authentication" env -u ELECTRON_RUN_AS_NODE PERFORMANCE_AUTH_TARGET="$target" \
      node node_modules/cypress/bin/cypress run --browser chrome --config-file performance/auth.config.ts \
      --config chromeWebSecurity=false,experimentalModifyObstructiveThirdPartyCode=true
  fi
done

jmeter_args=(-t performance/local-plans.jmx \
  -q performance/jmeter.properties -q "$PERFORMANCE_PRIVATE_DIR/jmeter.properties" \
  -l "$PERFORMANCE_RESULTS_DIR/raw.jtl" -j "$PERFORMANCE_RESULTS_DIR/jmeter.log")
if [[ "$mode" == "--gui" ]]; then
  echo 'Press Start in JMeter. Close JMeter when finished to clean up and generate the report.'
  run_stage "JMeter GUI" "$jmeter" "${jmeter_args[@]}"
  [[ -s "$PERFORMANCE_RESULTS_DIR/raw.jtl" ]] || exit 0
else
  run_stage "JMeter load test" "$jmeter" -n "${jmeter_args[@]}"
fi
run_stage "JMeter report generation" "$jmeter" -g "$PERFORMANCE_RESULTS_DIR/raw.jtl" -o "$PERFORMANCE_RESULTS_DIR/html" \
  -q performance/jmeter.properties -q "$PERFORMANCE_PRIVATE_DIR/jmeter.properties" \
  -j "$PERFORMANCE_RESULTS_DIR/report.log"
run_stage "Performance thresholds" node performance/scripts/results.ts
