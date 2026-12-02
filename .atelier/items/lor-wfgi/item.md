---
schema: atelier.item
schema_version: 3
id: lor-wfgi
title: lor must report failed output writes instead of returning success
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-02T07:17:31.187728472Z
---

## Goal

When lor cannot write its output, the caller learns that the output is incomplete. A full filesystem must not look like a successful page export.

Found while reviewing lor-hnua: with a fake fetch response, `node cli/lor.mjs page read topics/big --md > /dev/full` returns 0 and writes no diagnostic. This also happens on main before lor-hnua, so it does not block that pipe-truncation fix. The new stream error listeners ignore all errors, and the exit helper ignores callback errors; intentional EPIPE from an early-closing reader needs different treatment from ENOSPC or EIO.

## Done when

- [ ] An output write that fails with ENOSPC or EIO yields a nonzero exit code and, when stderr is writable, a useful diagnostic.
- [ ] A reader that intentionally closes stdout early still ends lor quietly with its command's own exit code, including a nonzero command result.
- [ ] Long markdown, JSON, and stderr output still drain fully when the destination remains writable.
- [ ] Automated tests exercise both a failed output destination and an early-closing reader without contacting the real LoR.

## Scope

`cli/lor.mjs` output and shutdown handling; `tests/lor-cli.test.ts`.
