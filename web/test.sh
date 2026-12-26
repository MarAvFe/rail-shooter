#!/usr/bin/env bash
# Every check at once: bots on all levels, then the real page. Usage: web/test.sh [screenshot folder]
cd "$(dirname "$0")" || exit 1
pids=()
node test/bots.mjs & pids+=($!)
for part in controls low high end pad sunrise; do node test/browser.mjs $part "$1" & pids+=($!); done
fail=0; for p in "${pids[@]}"; do wait "$p" || fail=1; done
[ $fail = 0 ] && echo "SELFTEST PASS" || echo "SELFTEST FAIL"
exit $fail
