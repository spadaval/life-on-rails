---
schema: atelier.review
schema_version: 3
round: 1
commit: 27ed627568352957c0c7d9dffb229fcf5a4ad939
reviewers:
- thread:delegated-task:command%3Amcp%3Ab19b45f7-d28c-45a0-beb4-11b23cf59816%3Adelegate-task%3A15b677f5-fdc5-4f41-b490-e416f0ed02ad
model: claude-opus-5-5
verdict: approve
created_at: 2026-12-13T06:40:53.257000979Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->
I read the full diff at 27ed6275 against main and checked it against each Done when line.

- Brief, nightly and work all source `runner/model.sh` and pass `--provider codex --model gpt-6.3-astra` to `t3 thread start`. `t3 thread start --help` confirms both flags. `codex` is a provider instance in `~/.t3/userdata/settings.json`, and `gpt-6.3-astra` is in T3's model manifest.
- Mail runs `codex exec --model gpt-6.3-astra` in `~/google/assistant`. Codex reads that directory's `AGENTS.md`, and the `lor` and `google` skills are installed under `~/.codex/skills`, so the unattended run has what the old Claude run had.
- Timers are unchanged. Only two service `Description=` lines changed. Nothing touches T3 or Codex user settings.
- Attribution: `LOR_THREAD=codex:<uuid>` is exported before `codex exec`. The jq filter logs `run <id> session <codex thread id>` to stderr. I checked that jq 1.8.1's `stderr` prints the string raw, so the journal line reads cleanly. `TaskPanel.madeBy` accepts both `claude:` and `codex:` prefixes. Nothing else in `src/` or `cli/` parses the prefix.
- Acknowledgement: only the `--output-last-message` file reaches `mail.sh`, and the JSONL stream goes to `/dev/null`. The run must emit `turn.completed`, include at least one completed `command_execution` or `mcp_tool_call`, and emit no `turn.failed` or `error`. A non-zero codex exit fails the pipeline under `pipefail`. `mail.sh` still acknowledges only gmail ids from the batch.
- Tests: `npx vitest run tests/runner.test.ts` passed 7 of 7. The stubs cover the three T3 launchers, the mail success path (an id named only in a progress message is not acknowledged) and the no-tool, incomplete and failed exits. Every run uses a temporary HOME and stubbed `lor`, `t3` and `codex`, so no live queue is touched.

What I could not check: I did not run real Astra, a timer or the full 331-test suite. I also could not confirm from the 0.177.1 binary whether Codex emits a top-level `error` event for non-fatal stream retries. If it does, a run that finished its work would leave its mail queued and handle it again on the next tick. That fails safe and is not worth blocking on. Watch the journal for runs that print `did not complete successfully` after a good result.

No findings.
