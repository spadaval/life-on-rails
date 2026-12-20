---
schema: atelier.review
schema_version: 3
round: 1
commit: 0a2ac04d1dc46b4ec1f797d2636bd3629df29880
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A4fd48c15-bd43-4186-bc00-78be63aeaad6
model: null
verdict: changes
created_at: 2026-12-20T02:31:27.063Z
---

## Summary

Reviewed the plan of mission `lor-kpru` as committed at `0a2ac04d1dc46b4ec1f797d2636bd3629df29880` (`mission.md`, `decisions.md`, `lor-jryt`, `lor-u1zs`, and `lor-6a6z`) against the existing repository code, prior mission records (`lor-c4tz`, `lor-wogz`, `lor-r2pv/reviews/1-ntqd.md`), tests, and docs (`src/server/memory/client.ts`, `notes.ts`, `pages.ts`, `search.ts`, `changes.ts`, `context.ts`, `datedServing.ts`, `src/routes/notes.tsx`, `src/server/api/v1.ts`, `src/server/review.ts`, `src/server/functions/today.ts`, `src/server/graph.ts`, `src/server/device.ts`, `src/server/channel/channel.ts`, `src/db/schema.ts`, `scripts/page-writer-core.ts`, `scripts/topic-writer.ts`, `scripts/dated-writer.ts`, `scripts/dated-files.ts`, `scripts/dated-backup.ts`, `scripts/page-archive.ts`, `runner/*`, and the existing test suites).

I did **not** read the other round-1 review (`.atelier/missions/lor-kpru/reviews/1-mu2s.md`) before writing this review and recording my verdict. Per review constraints, this was a static repository-file review only: no builds, tests, databases, services, or network calls were run.

### Size

- **Complexity:** high — introduces a multi-group coordination contract over `PageWriter` and `src/server/memory/client.ts` (shared transaction, dual advisory locks, single-group isolation, scoped outage fallback), plus an end-to-end dual-writer client/UI/backup/restore/reversal rehearsal and a separate remaining-wiki/role/capture audit across three items.
- **Value:** high — directly addresses the owner's 19 December 2026 direction and the multi-writer transaction blocker recorded in `lor-r2pv/1-ntqd.1` before expanding live Git ownership.
- **Risk of merging it:** medium — Authority keeps execution on fictional data, disposable local test databases, and loopback clients with no live activation or migrations, but the plan currently omits required product-code contract changes in `notes.ts`, `notes.tsx`, `client.ts`, and `page-writer-core.ts`, and leaves several verification contracts ambiguous, which would cause rework or break dated-outage draft preservation if implemented as written.

The overall direction and three-item split are proportional to the outcome, but the four fix-now contract gaps below need to be settled in the plan before implementation starts.

## Finding 1: Critical: Notes outage fallback and focus refresh fail when both groups are registered, breaking dated-outage and draft preservation

Recommendation: fix now

`mission.md` Success criterion 2 requires: *"Check which remain usable during either outage. Preserve the current dated outage behavior and editor drafts."* `lor-u1zs` Ready for review #2 requires: *"Check loss of either store. No fallback may expose a stale row. Verify ordinary and scoped edits and a mounted dated draft."*

As the codebase stands today, those lines cannot hold when both groups are registered on the same pool:

1. In `src/server/memory/notes.ts` (lines 12-30), `getNotes` catches `Refused` from `withPageRead` and falls back to `notesView(db, data, err.message)` with `ordinaryOnly = true`. `listOrdinaryPages` (`src/server/memory/pages.ts:410-421`) filters out only `days/%` and `weeks/%`, so it still returns enrolled `topics/*` rows. `notes.ts:28-30` then executes `if (ordinaryOnly && list.some(p => pageWriter(sql, p.slug))) { throw new Refused("topic-writer-unavailable", unavailable!); }`. Consequently, during a **dated** outage with a topic group also registered, `getNotes` throws instead of returning the dated-outage fallback.
2. In `src/routes/notes.tsx` (lines 55-59), `Notes` unconditionally runs `router.invalidate()` on `window.focus` (added in `lor-wogz`). When `getNotesFn` rejects on either a dated outage or a topic outage, focus invalidation fails the `/notes` route loader and unmounts `PagesView`/`LiveBody`, discarding any mounted dated or topic editor draft.
3. Even if `notes.ts` adds a scoped fallback, `src/routes/notes.tsx:96` hardcodes the status banner `"Dated pages unavailable... Other pages are still available."` and `src/routes/notes.tsx:200` retains `editor.current` only for `/^(days|weeks)\//`, not for enrolled topics during a topic outage.

Neither `lor-jryt` Scope (`"Shared publisher, memory registration, new trial entry point and focused tests"`) nor `lor-u1zs` Scope (`"Use synthetic, isolated Linux fixtures only..."`) assigns changes to `src/server/memory/notes.ts` or `src/routes/notes.tsx`, and `decisions.md` leaves open whether a dated outage serves ordinary pages plus verified topics or excludes all enrolled groups.

Update `decisions.md` to specify the exact `/notes` fallback contract for a dated outage, a topic outage, and both-store outages (including truthful UI outage messaging and mounted-draft retention on `window.focus` without exposing any unverified enrolled row), and explicitly assign the `src/server/memory/notes.ts` and `src/routes/notes.tsx` changes to `lor-jryt` or `lor-u1zs` while keeping dated-only production behavior unchanged.

## Finding 2: Critical: `client.ts` read/create routing cannot isolate single-group reads or handle non-dated creates through one registration

Recommendation: fix now

`lor-jryt` Goal states: *"A single topic query can still work while a journal is disconnected, and vice versa."* `lor-jryt` Ready for review #3 states: *"Route reads and mutations for each group through one registration. Keep single-group operations isolated. Route a first day or week create to the dated writer. New topics stay on SQL."* `decisions.md` states: *"Keep the one registration per pool in `client.ts`... A verified single slug or a group-only operation can use one publisher."*

Three current contracts in `src/server/memory/client.ts` and `src/server/memory/pages.ts` conflict with this unless explicitly updated:

1. `PageWriter.read` (`src/server/memory/client.ts:8-12`) accepts only `(reader: (tx: Tx) => Promise<T>)` with no slug or scope parameter, and `withPageRead(db, reader, slug)` (`client.ts:35-39`) calls `writer.read(reader)` without passing `slug`. With one composite writer registered via `registerPageWriter(db, coordinator, owns)`, `coordinator.read` cannot distinguish a single-topic read (`readPage(db, "topics/airship")`), a single-dated read (`readPage(db, "days/2026-12-19")`), and a mixed read (`slug === undefined`), so it cannot isolate single-group reads during an outage of the other store.
2. `createPage` (`src/server/memory/pages.ts:134-141`) routes any slug owned by the registered writer to `writer.create` whenever `writer.create` is defined (and `src/server/api/v1.ts:185` switches `POST /pages` to strict validation via `selectedPageWriter`). Because the composite writer defines `create` for first days/weeks and `owns(slug)` includes enrolled topics, calling `createPage` on an **already-enrolled topic slug** will enter `writer.create`. Delegating that to `DatedWriter.create` (`scripts/page-writer-core.ts:713`) would fail with `topic-writer-unavailable` (`"only a valid new date uses this writer"`) instead of preserving `page-exists` (or `operation-id-unsupported` if an `operationId` was supplied for a non-dated create).
3. `listPages(db, prefix = "")` (`src/server/memory/pages.ts:405-407`) always calls `withPageRead(db, ...)` with no scope argument, so group-only prefix calls (e.g., `listPages(db, "days/")` or `listPages(db, "topics/")`) currently act as mixed reads rather than single-publisher reads.

Specify the exact `client.ts` interface extension in `decisions.md` and `lor-jryt` (passing optional slug/scope into `PageWriter.read`, handling `create` ownership/delegation for existing enrolled topics vs. new topics vs. valid dates, and stating whether `listPages(db, prefix)` is scoped by prefix or intentionally treated as mixed).

## Finding 3: Important: Mixed-read lock-then-reconcile ordering risks AB-BA deadlock, and `PageWriter.guards` currently skips topic triggers

Recommendation: fix now

`decisions.md` specifies holding the topic lock `(190027, 1)` then the dated lock `(190027, 2)` in one transaction, and `lor-jryt` Ready for review #1-#2 require rejecting *"missing or altered guards before a mixed read"* and reusing reconciliation under both locks in a stable order.

Two concrete hazards in `scripts/page-writer-core.ts` and `scripts/dated-backup.ts` should be pinned down in the plan:

1. **AB-BA deadlock if topic reconciliation runs before acquiring `(190027, 2)`:** `PageWriter.enroll`, `rebuild`, `restoreGuards`, and `teardown` (`scripts/page-writer-core.ts:312, 529, 572, 602, 812`) and `withBackupLock` (`scripts/dated-backup.ts:26-27`) acquire `pg_advisory_xact_lock(190027, 2)` and then `LOCK TABLE public.page, public.page_version IN SHARE/EXCLUSIVE MODE`. If a mixed read acquires `(190027, 1)`, reconciles topics (acquiring `ACCESS SHARE` / `ROW EXCLUSIVE` on `public.page` and `public.page_version`), and only then requests `(190027, 2)`, it can AB-BA deadlock against a concurrent dated table-locking operation. In addition, `PageWriter.reconcile(tx)` (`page-writer-core.ts:441, 457-478`) leaves `this.schema + '.writing'` set until `PageWriter.read` clears it (`line 630`). The plan should require acquiring **both** `(190027, 1)` and `(190027, 2)` before touching `public.page` for either group, and clearing each group's `.writing` GUC immediately after its own reconciliation as well as before the callback.
2. **Missing topic trigger check in `PageWriter.guards(tx)`:** `scripts/page-writer-core.ts:279-284` currently returns early when `!this.opts.dated`, so `TopicWriter` does not verify that its four triggers (`lor_topic_guard` and `lor_topic_truncate` on `public.page` and `public.page_version`, `tgenabled = 'O'`) exist and remain enabled (and `lor_topic_trial.control` has no `format`/`marker` columns). `lor-jryt` should explicitly note adding topic guard verification in `page-writer-core.ts` alongside `datedGuardsEnabled` so missing or disabled topic triggers are actually rejected.

## Finding 4: Important: `lor-6a6z` leaves incompatible subject bindings, `"on both sides"`, and server launcher coverage ambiguous against existing code

Recommendation: fix now

Three parts of `lor-6a6z` Ready for review do not line up cleanly with the current codebase and `lor-6a6z`'s own `Scope` (*"No new activation path, change of authority, personal examples or new behavior in production... Propose any needed product fix separately."*):

1. **Incompatible subject bindings (Ready for review #1):** `scripts/page-archive.ts:73-75` refuses pages with both `entity_id` and `intent_id` set or duplicate subjects, and `src/db/schema.ts:520-525` enforces foreign-key existence (`REFERENCES entity(id)` / `intent(id)`). `page-archive.ts` does **not** check whether an existing target UUID has a compatible subject `kind`, `type`, or `status` (e.g., `people/fiction` linked to an `org` entity or `projects/fiction` linked to an archived/system intent). Since `lor-6a6z` forbids new production behavior, clarify which incompatible-binding refusals are verified against `page-archive.ts` (absent UUID, dual subject, duplicate subject, cross-table UUID) and record semantic subject-kind mismatch as a documented limitation/blocker rather than an unstated refusal requirement.
2. **Ambiguous `"on both sides"` and missing server launcher path (Ready for review #2):** `lor-6a6z` has `blocked_by: []`, so `"through actual digest and task context readers on both sides"` should explicitly state it means **source and restored archive databases** (not Git-backed vs. SQL-backed dual-writer stores, which depend on `lor-jryt`). Also, `runner/launch.mjs` (`assistantRole` and `assistantDirectory`) is invoked not only by the four shell timer launchers (`runner/brief.sh`, `nightly.sh`, `mail.sh`/`run-agent.sh`, `work.sh`), but also by the server's `t3StartThread` in `src/server/channel/channel.ts:58-79` (while `t3Handoff` at `channel.ts:45-55` sends to `LOR_CHANNEL_THREAD` without `assistantRole`). Including `channel.ts`'s launcher/handoff paths in the trace avoids a blind spot in the authority matrix.
3. **Undefined `"generated slugs"` and overlap with existing suites:** `scripts/page-archive.ts:43-52` (`pageGroup`) defines `guidance`, `inbox`, `daily`, `weekly`, `brief`, `authored`, and `unknown` (there is no `"generated"` group), and `tests/page-archive/archive.test.ts` and `tests/runner.test.ts` already cover the 12-slug round-trip and the four timer scripts. Naming the concrete new fixtures `lor-6a6z` adds (e.g., nested `topics/a/b`, competing role text in an ordinary note verified through `getContext` and `taskContextMarkdown`, and `POST /device/capture` uncertain-reply retry behavior against `src/server/device.ts:398-410`) will keep the item focused and avoid duplicating existing suites.

## Finding 5: Useful: Clarify post-reversal coordinator teardown vs. stale-writer refusal in `lor-u1zs`

Recommendation: defer

`lor-u1zs` Ready for review #4 asks to *"Reverse only topics after a later edit, verify history exactly and try a stale writer. Confirm ordinary topic writes and journal saves still work."* Once topics are reversed, keeping the dual coordinator registered on the pool would cause ordinary writes to the reversed topic slugs to route through the stale coordinator and refuse. Clarifying that the trial verifies refusal on the stale topic writer / stale dual coordinator first, then detaches the dual registration and binds only the active dated writer so ordinary SQL topic writes and dated Git saves both succeed, will avoid any temptation to make a stale coordinator silently fall through to SQL.
