#!/usr/bin/env bash
# nightly.sh: the agent's nightly run, as its own T3 thread, so it can be read
# and answered on the phone. The timer stays in systemd because T3's scheduler
# skips a fixed-time run it missed, and this one must catch up.
set -euo pipefail
here=$(dirname "$(readlink -f "$0")")
source "$here/model.sh"
assistant_dir=$(node "$here/launch.mjs" directory)
assistant_role=$(node "$here/launch.mjs" role)
cd "$assistant_dir"
exec node "$here/launch.mjs" exec t3 thread start . --provider "$assistant_provider" --model "$assistant_model" --title "Nightly $(date +%F)" --wait - <<PROMPT
$assistant_role

Do your nightly run as described on your \`agent\` page. You are unattended: nobody reads this thread, so anything for Sumeet goes where that page says.
PROMPT
