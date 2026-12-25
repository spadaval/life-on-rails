---
schema: atelier.item
schema_version: 3
id: lor-zgfv
title: Run the assistant on Claude, and say so when a run fails
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- ee14cbbd-8631-4c19-9315-bbfc61598fbf
ready: null
trivial: null
caused_by: null
created_at: 2026-12-25T05:31:37.315Z
---

## Goal

Sumeet gets the nightly run and the morning brief again. Both have failed since 23 December, first because Codex was out of quota and then because it is switched off for the assistant's project, and nothing told them. The brief, nightly and queued work now run on Claude Opus 5.6, and a failed brief or nightly sends Sumeet the reason.

Sumeet asked for the move on 25 December ("Also yes, do the other two things"), after being offered "Move LoR's scheduled runs off Codex, which has no quota until 27 December."

## Ready for review

- [x] The brief, nightly and work runners start on `claudeAgent` with `claude-opus-5-6`, set only in `runner/model.sh`.
- [x] Mail still runs on GPT-6.3 Astra. Its queue is empty, its success check reads Codex's output, and a failed run leaves mail queued, so it recovers when Codex does on 27 December.
- [x] When the brief or nightly fails, Sumeet gets a message naming the unit and the last line the run printed.
- [x] `scripts/install-units.sh` links the new unit. On this host it needs one `systemctl --user link` after the merge.

## Scope

- `runner/`, the brief and nightly units, the new `assistant-failed@.service`, `scripts/install-units.sh`, the runner tests and the spec's line on the runner.
- Out: moving mail off Codex; an alert for the work or mail runs (failed work already goes back to the queue with a note).

## Report

The brief, nightly and queued work start on `claudeAgent` with `claude-opus-5-6`. Mail still uses GPT-6.3 Astra through `codex exec`. When the brief or nightly unit fails, `assistant-failed@.service` runs `runner/failed.sh`, which sends Sumeet the last line the run itself printed, for example "assistant-nightly.service failed: Provider instance "codex" is disabled for project ...". systemd's own lines are skipped, because they name the unit and give no reason.

Checks: `vitest run tests/runner.test.ts` 29 passed, including a new test for the message; `tsc --noEmit` clean; `systemd-analyze --user verify` clean on the nightly unit. Not tested: a real failure message, because it would reach Sumeet's phone at night.

This undoes Sumeet's 13 December choice of Astra for these runs, which they agreed to on 25 December. To go back, change two lines in `runner/model.sh`.
