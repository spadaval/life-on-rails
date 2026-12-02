---
schema: atelier.item
schema_version: 3
id: lor-hnua
title: lor's output over 64 KB is no longer cut off when piped
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:766c5c19-7a21-47da-bb41-3342b38b3af9
ready: null
trivial: null
caused_by: null
created_at: 2026-12-02T07:13:00.285171492Z
---

## Goal

`lor` prints all of its output when stdout is a pipe. Before this, anything past what the pipe took at once (64 KB) could be lost: the nightly of 2 Dec 2026 read the 97 KB `topics/projects-overview` through `| tail` and got 65,536 bytes, while `> file` gave all 96,864. A run that pipes a long page into an edit could have written a truncated page back.

The cause is `process.exit(code)` in `cli/lor.mjs`: Node writes to a pipe asynchronously and queues what the pipe does not take, and `process.exit` discards the queue. A file or a terminal is written synchronously, which is why a redirect was whole.

## Done when

- [x] `lor page read <page over 64 KB> --md | wc -c` gives the whole page, as does the JSON form.
- [x] A test pipes a page larger than 64 KB and fails on the old code.
- [x] A reader that stops early (`lor ... | head`) still ends lor quietly with its own exit code.

## Scope

`cli/lor.mjs`, `tests/lor-cli.test.ts`.

## Context

- LoR task 01a23593-c5c3-7fc7-a5ea-de9e3cdb36ff, filed by the nightly run of 2 Dec 2026.

## Report

`cli/lor.mjs` now exits through one `exit(code)` that waits for stdout and then stderr to take what was written (an empty write whose callback calls `process.exit`). Every exit path uses it, the usage and crash paths included, so a long error is not cut either.

Because lor now waits on the pipe, a reader that closes it early raises EPIPE on the stream, which unhandled would crash with a stack trace. Both streams get an error handler that ignores it: the write callbacks still run, so lor exits with the code it would have had (0 for `lor page read x --md | head -1`).

Tests, in `tests/lor-cli.test.ts`: a 245 KB page through a pipe arrives whole as markdown and as JSON (on the old code the markdown test got 146,174 of 243,898+ characters), and `| head -c 100` leaves exit code 0 and an empty stderr.

Checked: `pnpm test` (237 pass) and `pnpm typecheck` pass. By hand against a fake server: 300,038 bytes through `| (sleep 1; wc -c)`, `| head -c 5` exits 0, and a closed stdout (`>&-`) exits 0.

Not changed: other scripts in `scripts/` that call `process.exit` after printing. None was seen truncating; they print short output.
