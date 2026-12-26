#!/usr/bin/env bash
# Lumina 自动验收。逐条跑 DoD，输出 PASS / FAIL / SKIP，写 acceptance-report.md / .json。
#   ./scripts/acceptance.sh
#   ./scripts/acceptance.sh --only=browser-flow,glass-strength
#   ./scripts/acceptance.sh --force
set -euo pipefail
cd "$(dirname "$0")/.."
exec node scripts/acceptance.mjs "$@"
