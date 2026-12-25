#!/usr/bin/env bash
# weekly.sh: the review of every project, as its own T3 thread. Sumeet reads
# this one, so the report is the thread's last message. A run apart from the
# nightly, which has eleven steps and never opens the project trackers.
set -euo pipefail
here=$(dirname "$(readlink -f "$0")")
source "$here/model.sh"
assistant_dir=$(node "$here/launch.mjs" directory)
assistant_role=$(node "$here/launch.mjs" role)
cd "$assistant_dir"
exec node "$here/launch.mjs" exec t3 thread start . --provider "$assistant_provider" --model "$assistant_model" --title "Weekly $(date +%F)" --wait - <<PROMPT
$assistant_role

Do your weekly review as described on your \`agent\` page. Nobody is there to answer while you work, so don't ask questions midway. Finish it in this one turn: if you use child agents, wait for them before you end. Sumeet reads your last message here, so make that the report, and leave this thread unsettled.
PROMPT
