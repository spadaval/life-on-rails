#!/usr/bin/env bash
# failed.sh <unit>: tell Sumeet that a scheduled run failed. The brief and the
# nightly failed for two days in December 2026 and nothing said so.
set -euo pipefail
# systemd's own lines name the unit and give no reason, so take the run's last.
reason=$(journalctl --user -u "$1" -n 40 -o json --no-pager \
  | jq -rs --arg unit "$1" '[.[] | select(._SYSTEMD_USER_UNIT == $unit) | .MESSAGE | strings] | last // "no output"')
LOR_THREAD=runner:failed exec lor message "$1 failed: ${reason:0:500}"
