---
schema: atelier.item
schema_version: 3
id: lor-pr45
title: Check the latest draft reaches both Notes retries when a page guard is damaged
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A3cc8b28a-87a0-458f-87ba-693064b3f98a
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:18:27.288Z
---

## Goal

A pending draft can say “Not saved yet” before a refusal arrives.
The [first review](../lor-vvtl/reviews/1-c2gp.md) showed how that text
could satisfy the retry check. Verify what the editor actually sends and
what the server returns on a manual retry and on navigation.

## Ready for review

- [x] All four missing-table cases show the earlier draft on the first request and the latest draft on both later requests. Each save returns the specific damaged-guard refusal without private SQL details.
- [x] The test waits for each new response and the actionable error. A pending status or an earlier refusal cannot satisfy either retry. The same editor stays on the page and the original SQL snapshot stays intact.
- [x] Run the four isolated browser cases and typecheck. Show that an old body or different reply on a retry makes the check fail.

## Scope

Keep this in the page-guard browser exercise and its test support. Use the
existing fictional data and loopback server. Keep the product, guards,
jobs and writer semantics unchanged.

## Report

Both Notes retries now prove they sent the latest draft and received a fresh
damaged-guard refusal. The exercise compares each cloned `savePageFn` request
with its forwarded body and decodes requests and complete replies with
TanStack's installed Seroval codec. It checks the exact slug, base and body:
earlier draft first, latest Unicode draft on manual retry and navigation.
All three replies must be HTTP 200 with `status: "refused"`,
`code: "page-guard-damaged"`, actionable recovery text and no SQL details.

Each reply is held until the editor shows `Saving…`. Releasing it must produce
that reply's actionable error and retry button, so neither `Not saved yet` nor
an earlier refusal can satisfy the check. Each delivery verifies the exact
latest draft and same CodeMirror view and DOM node. Navigation stays blocked,
and the SQL snapshot must remain unchanged.

Negative modes change the actual forwarded body to the earlier draft or change
only the returned refusal code while keeping the actionable message. Each run
must reject with its precise payload/refusal assertion; unrelated failures
cannot count as success.

Validation, run serially with fresh private test homes, Node 22.20.0,
PG18, the assigned synthetic socket and source/recovery/backup URLs, and
`LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1`:

- `node --import tsx tests/page-guard/notes.playwright.ts`: 4/4 cases passed.
- The same command with `LOR_GUARD_NEGATIVE=old-body` and
  `LOR_GUARD_NEGATIVE_ATTEMPT=2`, then `3`: 8/8 expected rejections,
  `save 2/3 did not submit latest draft`.
- The same command with `LOR_GUARD_NEGATIVE=different-reply` and
  `LOR_GUARD_NEGATIVE_ATTEMPT=2`, then `3`: 8/8 expected rejections,
  `save 2/3 did not return page-guard-damaged refusal`.
- All 20 cases retained the original SQL snapshot.
- `node node_modules/typescript/bin/tsc --noEmit`: passed.
- `git diff --check`: passed.

This exercise uses the existing fictional loopback Vite fixtures and its
development RPC format. It does not exercise a production bundle.
