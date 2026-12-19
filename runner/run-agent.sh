#!/usr/bin/env bash
# Mail runs headlessly to avoid a T3 thread for every burst of messages.
set -euo pipefail
here=$(dirname "$(readlink -f "$0")")
source "$here/model.sh"
assistant_dir=$(node "$here/launch.mjs" directory)
assistant_role=$(node "$here/launch.mjs" role)
cd "$assistant_dir"
# Codex chooses its session ID after launch. Log it beside the LoR run ID
# so a write can be traced back to a session with `codex resume <id>`.
LOR_THREAD="codex:$(cat /proc/sys/kernel/random/uuid)"
export LOR_THREAD
# Register provenance before the model can write. The API then refuses a
# message/task write without a Gmail ID, even if the model misses the prompt.
if [ "$#" -gt 1 ]; then
  lor mail begin "${@:2}" >/dev/null
fi
reply=$(mktemp)
trap 'rm -f "$reply"' EXIT

# Only the final answer may acknowledge messages. Progress and tool output
# can also contain "handled:" lines. Keep both out of the reply and journal.
node "$here/launch.mjs" exec codex exec --model "$assistant_model" --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox \
  --json --output-last-message "$reply" - <<PROMPT | jq -ner --arg run "$LOR_THREAD" '
  reduce inputs as $event ({};
    if $event.type == "thread.started" then
      ("run \($run) session \($event.thread_id)\n" | stderr) as $_ | .
    elif $event.type == "item.completed" and $event.item.status == "completed"
      and ($event.item.type == "command_execution" or $event.item.type == "mcp_tool_call")
    then .used_tool = true
    elif $event.type == "turn.completed" then .finished = true
    elif $event.type == "turn.failed" or $event.type == "error" then .failed = true
    else . end)
  | if .finished and .used_tool and (.failed | not) then true
    else error("run \($run) did not complete successfully with tool use") end
' >/dev/null
You are running unattended, outside T3. Nobody reads this output. LOR_THREAD is set for your lor writes. Follow the agent page to reach the owner. Use lor message for what cannot wait, a flagged task when he has something to do, and lor log for the rest.

$assistant_role

$1
PROMPT
cat "$reply"
