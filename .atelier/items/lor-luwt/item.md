---
schema: atelier.item
schema_version: 3
id: lor-luwt
title: Leave an interrupted publication untouched when checking an unrelated note without publisher settings
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T06:38:19.721Z
---

## Goal

Taken from deferred finding lor-quzl/2-jjoj.3, in .atelier/items/lor-quzl/reviews/2-jjoj.md:

> Finding 3: Useful: Disk inventory cross-check during a settings outage can settle a prepared ordinary publication
> Recommendation: defer
>
> In `src/server/memory/pageServing.ts`, `checkDiskInventory()` verifies a present marker during a settings outage (`c.active && found.invalid`) by opening a temporary `PageWriter.connectForCoordinator` and calling `inspectForCapture(probe)`. Inside `scripts/page-writer-core.ts`, `inspectForCapture()` calls `resumePublication()` whenever `c.active` is true.
>
> Reproduced on the disposable source database: after an active format-3 installation stops at `after-journal` during an ordinary edit (leaving two heads in `lor-topic-writer.json` and the private ref at the parent), reading an unselected SQL sibling (`projects/neighbor`) through a coordinator with `LOR_TOPIC_MODE`, `LOR_TOPIC_REPOSITORY`, and `LOR_TOPIC_PREFIX` all unset succeeds while advancing `refs/lor/topic-pages` and settling `lor-topic-writer.json` from 2 heads to 1.
>
> This is safe to merge as-is: `resumePublication()` runs under the topic advisory lock, validates the local database identity, Git identity, full chain, `checkAdmissionHistory`, and working-file parent state, and never touches pending or unrecorded admissions (`checkPendingForServing` is used when `found.pending`, and `checkAdmissionHistory` refuses any unrecorded admission). Still, a process with unset or mismatched `LOR_TOPIC_*` settings would ideally keep its disk cross-check strictly read-only rather than mutating `.git` pointers during an unrelated SQL sibling read.

## Ready for review

- [ ] Reproduce the interrupted ordinary publication above. A cold or warm
  read of an unrelated SQL note with settings missing leaves both Git heads,
  the journal, projection, files and receipts unchanged.
- [ ] Keep conflicting Git and SQL ownership claims unavailable in exact and
  partial reads. Keep the neighboring SQL page usable.
- [ ] Restore the settings and reconcile the pending ordinary operation
  exactly once. Pending admission still needs its explicit operator.
- [ ] Run typecheck, installed serving and writer tests and the archive suite
  on isolated fixtures. Document the behavior during a settings outage.

## Scope

Reuse the verified reader and the existing lock order. No new writers,
migration, setting changes, live installations or direct edits to Git state.
