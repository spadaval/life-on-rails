---
schema: atelier.review
schema_version: 3
round: 1
commit: e92c72f6fd3892606f36b1c4a10ba1b448e801ad
reviewers:
- thread:delegated-task:command%3Amcp%3A0e3c18ab-2602-4888-aa39-57785b7b58e8%3Adelegate-task%3Aa792090d-c301-4bbb-923f-ee3d23bfa133
model: null
verdict: approve
created_at: 2026-12-25T05:34:27.602Z
---

## Summary

- **Complexity:** low — small, self-contained edits across `runner/`, systemd units, `scripts/install-units.sh`, runner tests, and one spec sentence, adding only an 8-line failure script and its template unit.
- **Value:** high — restores Sumeet's nightly run and morning brief (broken for two days on Codex) and surfaces future brief/nightly failures instead of failing silently.
- **Risk of merging it:** low — provider and model selection live in two lines of `runner/model.sh`, `claudeAgent` / `claude-opus-5-6` is already working in the assistant's Holocron project, and `failed.sh` only posts to the in-app inbox on unit failure.

The value is clearly worth the change; it is minimal and matches the Goal and Ready-for-review lines with nothing to shrink or reject.

What I checked and how:
- Read the full diff (`main...e92c72f6fd38`), all `runner/*.sh` scripts, `runner/launch.mjs`, `scripts/install-units.sh`, `scripts/systemd/assistant-*.service`, `tests/runner.test.ts`, `cli/lor.mjs`, and the `POST /messages` / `postInbox` server path (`src/server/api/v1.ts`, `src/server/channel/channel.ts`). Confirmed `brief.sh`, `nightly.sh`, and `work.sh` use `$assistant_provider` (`claudeAgent`) and `$assistant_model` (`claude-opus-5-6`) from `runner/model.sh`, while `run-agent.sh` keeps `$mail_model` (`gpt-6.3-astra`), and no stale `--provider codex` or `assistant_model` references remain.
- Ran `./node_modules/.bin/vitest run tests/runner.test.ts` (29/29 passed) and `./node_modules/.bin/tsc --noEmit` (clean).
- Checked T3's live provider catalog (`orchestrator_capabilities`), managed policy (`t3 policy show`: none), and Holocron's project (`mcp:941c8ae7-a08c-48cb-91a6-0ac246125e06`, `/home/supadava/projects/Holocron` from `node runner/launch.mjs directory`): `claudeAgent` / `claude-opus-5-6` is enabled with no constraints and completed threads in Holocron on 24 December.
- Checked `systemd-analyze --user verify` on `scripts/systemd/assistant-nightly.service` and `scripts/systemd/assistant-brief.service` (exit 0), and on `scripts/systemd/assistant-failed@.service` (the only diagnostic is that `/home/supadava/projects/life-on-rails/runner/failed.sh` does not exist yet on `main` before merge). Confirmed `runner/failed.sh` is mode `100755` in git, `%n` -> `%i` preserves hyphens in the unit name, `journalctl`/`jq`/`lor` are all present in `assistant-failed@.service`'s `PATH`, and `LOR_THREAD=runner:failed lor message ...` posts to the in-app inbox without triggering quiet-hours or mail-provenance refusals.
- Ran the `jq` filter from `runner/failed.sh` against real `journalctl --user -u assistant-nightly.service` and `assistant-brief.service` output from the 23–24 December failures; both extracted `Provider instance "codex" is disabled for project mcp:941c8ae7-a08c-48cb-91a6-0ac246125e06.` while skipping `init.scope` lines.
- What I could not check: live execution of `runner/*.sh`, starting systemd units, or sending a real `lor message`, to avoid waking Sumeet at night.

## Finding 1: Useful: Scope failed.sh journal lookup to the failed invocation and skip blank lines

Recommendation: defer
Taken: lor-lc32 by ee14cbbd-8631-4c19-9315-bbfc61598fbf

In `runner/failed.sh`, `journalctl --user -u "$1" -n 40 -o json --no-pager` spans several prior invocations (each nightly run emits ~6 lines, so 40 lines covers multiple days). If a run fails without writing to stdout/stderr (for example, signal/OOM termination, `ExecStart` spawn failure, or a silent non-zero exit), the `// "no output"` fallback will never trigger once an earlier run has logged anything; instead `jq` will pick up the last line from the previous invocation (such as yesterday's completion summary) and report it as the failure reason. Similarly, a trailing empty or whitespace-only line printed before exit would be selected over the preceding error line.

In a follow-up, scope the `jq` filter to the latest invocation ID (`USER_INVOCATION_ID // _SYSTEMD_INVOCATION_ID`) and skip blank lines with `select(test("\\S"))` (tested against the live `assistant-nightly.service` journal). This does not affect tonight's scheduled run or normal error-printing failures, so it should not hold up the merge.
