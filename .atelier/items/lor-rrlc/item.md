---
schema: atelier.item
schema_version: 3
id: lor-rrlc
title: Let Notes compare and autosave again after a stale save and failed head read
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A7a95d650-aa4b-465a-a13f-c04bb28884d5
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:23:27.044Z
---

## Goal

Taken from deferred finding lor-u1zs/1-ei3b.1, in .atelier/items/lor-u1zs/reviews/1-ei3b.md:

> Finding 1: Useful: `pageHeadFn` failure after a `stale-base` refusal latches the refused request into `attempt.current`
> Recommendation: defer
>
> In `src/routes/notes.tsx:640-676`, `LiveBody.write` awaits `pageHeadFn` inside the same `try` block as `savePageFn`:
>
> ```tsx
> if (r.code === "stale-base") {
>   // A stale retry found no receipt. Compare against the current head.
>   const head = await pageHeadFn({ data: { slug: view.slug } });
>   if (head.version > base.current) {
>     attempt.current = null;
>     mergeWith(head, input.body);
>     return;
>   }
> }
> ```
>
> If a fresh save receives a definite `{ status: "refused", code: "stale-base" }` from `savePageFn` (`attempt.current === null`) and the immediate follow-up `pageHeadFn` throws (for instance, a network blip or store outage in that window), control falls into `catch (err)` at line 670 and executes `attempt.current = input`. That latches a known-refused draft as if its save reply had been lost, temporarily blocking autosave on subsequent edits and preventing `reread()` from merging a different head until the user clicks "Try saving again" (which then receives `stale-base` again and recovers once `pageHeadFn` succeeds). No data is lost and the stale draft cannot publish, so this is safe to defer; isolating the `pageHeadFn` call from the `attempt.current = input` catch path would keep definite refusals cleanly separated from uncertain replies.

## Ready for review

- [ ] Reproduce a stale-base refusal followed by a failed head read.
  Demonstrate that a fresh save was definitely refused and the mounted
  editor still contains the latest text. A further edit must be able to
  autosave. A focus read or explicit reread must be able to compare the
  new head without first resending the refused request.
- [ ] Preserve an undo made during the stale write even if the comparison
  fails and the undo matches the previous base. Never overwrite different
  changes silently. Keep the navigation guard through unresolved edits.
- [ ] Cover a lost transport reply, pending publication and an outage
  during a retry. Preserve exact base, body and operation identity until
  resolved. Prove a successful retry makes no second publication.
- [ ] Add regression coverage and document an isolated browser check.
  Check the ordinary SQL editor and both Git-backed trial groups. Confirm
  no change in the Review editor or normal serving setup.

## Scope

Limit the fix to the Notes editor and necessary shared state helpers,
tests and repeat instructions. Use synthetic data only. Do not change
installed settings, ownership, database schema or backup behavior.
