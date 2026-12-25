#!/usr/bin/env bash
# brief.sh: the morning brief, as its own T3 thread. A systemd timer and not a
# T3 schedule: T3 prepares a worktree for a scheduled run, which fails because
# the assistant directory is not a git repo, and it skips a run it missed.
set -euo pipefail
here=$(dirname "$(readlink -f "$0")")
source "$here/model.sh"
assistant_dir=$(node "$here/launch.mjs" directory)
assistant_role=$(node "$here/launch.mjs" role)
cd "$assistant_dir"
exec node "$here/launch.mjs" exec t3 thread start . --provider "$assistant_provider" --model "$assistant_model" --title "Brief $(date +%F)" --wait - <<PROMPT
$assistant_role

Give the morning brief as described on your \`agent\` page. You are unattended: nobody reads this thread. Write \`briefs/YYYY-MM-DD\` first, then send the same text with \`lor message\`. If \`lor message\` refuses, the page still stands: \`lor log\` the refusal and finish.
PROMPT
