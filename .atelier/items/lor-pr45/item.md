---
schema: atelier.item
schema_version: 3
id: lor-pr45
title: Prove Notes refused every retry before leaving a draft behind
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:18:27.288Z
---

## Goal

Taken from deferred finding lor-vvtl/1-c2gp.1, in .atelier/items/lor-vvtl/reviews/1-c2gp.md:

> Finding 1: Useful: Playwright retry assertions match `"Not saved yet"` and do not verify retry payloads
> Recommendation: defer
>
> In `tests/page-guard/notes.browser.mjs` (lines 28–34 and 53–57), after the `focus` reread sets the status banner back to `"Not saved yet"`, the manual-retry and blocked-navigation checks wait only on `writes === 2 && status().includes("Not saved")` and `writes === 3 && status().includes("Not saved")`, and the `window.fetch` wrapper only reads the response for `writes === 1`. Because `"Not saved yet"` already contains `"Not saved"`, a fast localhost round-trip could satisfy the `until` predicate before React renders the new `"Not saved. ... missing installation metadata ..."` error state, and the script does not directly assert that writes 2 and 3 submitted the newer `draft` text (rather than `"Earlier attempted draft\n"`) and received `{ status: "refused", code: "page-guard-damaged" }`.
>
> In practice, the end-of-run `status` string, blocked navigation, and unchanged DB snapshot already prove all three writes refused without mutating storage, so this does not block merging. Tightening those two waits to require `"missing installation metadata"` (and asserting the intercepted request body / refused response status for all three writes) would make the browser harness stricter.

## Ready for review

## Scope
