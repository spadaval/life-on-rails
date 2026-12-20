---
schema: atelier.item
schema_version: 3
id: lor-rrlc
title: Let Notes compare and autosave again after a stale save and failed head read
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A7a95d650-aa4b-465a-a13f-c04bb28884d5
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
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

- [x] Reproduce a stale-base refusal followed by a failed head read.
  Demonstrate that a fresh save was definitely refused and the mounted
  editor still contains the latest text. A further edit must be able to
  autosave. A focus read or explicit reread must be able to compare the
  new head without first resending the refused request.
- [x] Preserve an undo made during the stale write even if the comparison
  fails and the undo matches the previous base. Never overwrite different
  changes silently. Keep the navigation guard through unresolved edits.
- [x] Cover a lost transport reply, pending publication and an outage
  during a retry. Preserve exact base, body and operation identity until
  resolved. Prove a successful retry makes no second publication.
- [x] Add regression coverage and document an isolated browser check.
  Check the ordinary SQL editor and both Git-backed trial groups. Confirm
  no change in the Review editor or normal serving setup.

## Scope

Limit the fix to the Notes editor and necessary shared state helpers,
tests and repeat instructions. Use synthetic data only. Do not change
installed settings, ownership, database schema or backup behavior.

## Report

Notes can compare and autosave again after a definite stale-base refusal
whose immediate head read fails. Only a missing write outcome enters the
unconfirmed-request catch. A separate comparison marker retains the refused
text until a newer head is compared, without retaining its operation for
replay. Further typing can autosave a new request, and focus or explicit
reread can compare without resending the refused request.

The comparison marker also keeps an undo deliberate when it matches the old
base. Save reads the head instead of declaring those bytes saved, and the
navigation guard remains active. A different head requires a clash choice.
Lost replies and pending publications still retain the exact original base,
body and operation ID through a refused outage retry and another lost reply.

Before the fix, the new isolated browser regression failed on the ordinary
SQL editor: the stale reply was definite, the refused text was not published,
the latest text remained in the same editor, but a further edit could not
autosave. After the fix, all 26 browser cases pass: 8 ordinary SQL, 9 topic,
and 9 dated. They cover further-edit autosave, explicit reread and focus,
undo during the stale write, recovery through reread/save/navigation,
conflicting changes, and lost replies. Both Git-backed editors also cover
pending delivery, a real repository outage during retry, exact payload
identity across retries, and acknowledgement of the original version.
The only later head advance is the intentional undo, not a second publication
of the retried request. Every case preserves the mounted CodeMirror instance.

Validation ran serially with the documented guarded synthetic database
environment and isolated loopback browser contexts:

- `pnpm test --maxWorkers=1 --no-file-parallelism`: 442 tests in 48 files pass.
- `pnpm test:mixed-page-writer`: 37 tests in 3 files pass, including real
  interrupted publisher boundaries and exact receipt replay for both groups.
- `pnpm typecheck`: passes.
- `git diff --check`: passes.

Repeat instructions and the browser runner are in `docs/mixed-page-writer.md`
and `tests/mixed-page-writer/notes-stale.playwright.mjs`. The browser pending
case simulates delivery status after a real durable save; actual publication
interruptions are covered by the mixed-writer suite. Browser requests are
restricted to the guarded fixture origin, service workers are disabled, and
each editor group uses a new disposable context. Both fixture repositories
were restored, the browser and fixture server stopped, and the selected
temporary fixture removed after verification.

The Review editor, normal serving setup, installed settings, ownership,
schema and backup behavior are unchanged. No production build, app install,
live service, real data, merge or push was used. A future separate topic
installation remains outside this fix.
