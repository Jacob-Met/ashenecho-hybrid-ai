#!/bin/sh
. /workspace/ashenecho/env.sh
set -eu
echo "$$" > "$ASHEN_BROWSER_PID_FILE"
case "$ASHEN_BROWSER_AFFINITY" in
inherited) exec /workspace/toolchains/playwright/alternate-153/extracted/chromium "$@" ;;
0-2) exec /usr/bin/taskset -c 0-2 /workspace/toolchains/playwright/alternate-153/extracted/chromium "$@" ;;
*) exit 64 ;;
esac
