#!/usr/bin/env bash
# mail.sh: if LoR has mail waiting for the agent (and the burst has gone quiet),
# run the agent on it, then take off the queue the messages the agent says it
# handled. Costs nothing when the queue is empty. A failed run, one that never
# started, or a message the agent does not name stays queued for the next tick.
set -euo pipefail
here=$(dirname "$(readlink -f "$0")")
# Validate even with no mail, before reading the queue. run-agent also checks
# when called directly; pin this launch to the directory we just checked.
LOR_ASSISTANT_DIR=$(node "$here/launch.mjs" directory)
export LOR_ASSISTANT_DIR
# Serialize manual invocations with the timer. Only the next run can infer
# that a recorded effect is missing its final acknowledgement.
exec 9>>"$HOME/.lor-assistant-mail.lock"
flock -n -E 75 9 || { rc=$?; [ "$rc" = 75 ] && exit 0; exit "$rc"; }
pending=$(lor mail pending)
if jq -e '.recovery | length > 0' <<<"$pending" >/dev/null; then
  LOR_THREAD=runner:mail lor mail notify-held >/dev/null
fi
jq -r '.recovery[]? | "mail \(.gmail_id) held for recovery; inspect lor mail pending"' <<<"$pending" >&2
[ "$(jq -r .due <<<"$pending")" = true ] || exit 0
mapfile -t gmail_ids < <(jq -r '.messages[].gmail_id' <<<"$pending")
reply=$("$here/run-agent.sh" "$(jq -r .text <<<"$pending")

Read these in Gmail with the \`google\` skill and handle them as the Mail section of your \`agent\` page says.

For every lor message, lor task flag or lor intent create, pass --mail <gmail_id> for the message it handles. The server requires this provenance for this run. Use separate commands for distinct Gmail IDs. Mail with recorded effects is held for recovery rather than automatically replayed; do not release held effects from an unattended run.

End your reply with one line, \`handled: <gmail id> <gmail id> ...\`, naming only the messages you read and dealt with (deciding a message needs nothing counts). Leave out any you could not read: they stay queued for the next run." "${gmail_ids[@]}")
echo "$reply"
# The last `handled:` line names gmail ids; only those that were in this batch count.
handled=$(grep -i '^handled:' <<<"$reply" | tail -n 1 | cut -d: -f2- | tr -cs '[:alnum:]' '\n' || true)
done_ids=$(jq -r --arg handled "$handled" '
  ($handled | split("\n")) as $h
  | [.messages, .observation_ids] | transpose[]
  | select(.[0].gmail_id as $g | $h | index($g)) | .[1]' <<<"$pending")
if [ -z "$done_ids" ]; then
  echo "the run named no handled message; leaving the mail queued" >&2
  exit 1
fi
LOR_THREAD=runner:mail lor mail done $done_ids >/dev/null
