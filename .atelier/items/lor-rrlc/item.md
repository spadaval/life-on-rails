---
schema: atelier.item
schema_version: 3
id: lor-rrlc
title: Keep the latest Notes draft editable when a stale write and its comparison both fail
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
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

## Scope
