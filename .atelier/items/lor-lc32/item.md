---
schema: atelier.item
schema_version: 3
id: lor-lc32
title: A run that fails without printing anything reports 'no output', not an older run's last line
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-25T05:38:36.622Z
---

## Goal

Taken from deferred finding lor-zgfv/1-7jmd.1, in .atelier/items/lor-zgfv/reviews/1-7jmd.md:

> Finding 1: Useful: Scope failed.sh journal lookup to the failed invocation and skip blank lines
> Recommendation: defer
>
> In `runner/failed.sh`, `journalctl --user -u "$1" -n 40 -o json --no-pager` spans several prior invocations (each nightly run emits ~6 lines, so 40 lines covers multiple days). If a run fails without writing to stdout/stderr (for example, signal/OOM termination, `ExecStart` spawn failure, or a silent non-zero exit), the `// "no output"` fallback will never trigger once an earlier run has logged anything; instead `jq` will pick up the last line from the previous invocation (such as yesterday's completion summary) and report it as the failure reason. Similarly, a trailing empty or whitespace-only line printed before exit would be selected over the preceding error line.
>
> In a follow-up, scope the `jq` filter to the latest invocation ID (`USER_INVOCATION_ID // _SYSTEMD_INVOCATION_ID`) and skip blank lines with `select(test("\\S"))` (tested against the live `assistant-nightly.service` journal). This does not affect tonight's scheduled run or normal error-printing failures, so it should not hold up the merge.

## Ready for review

## Scope
