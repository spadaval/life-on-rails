---
schema: atelier.review
schema_version: 3
round: 1
commit: ce0142cab87df173bb0431f887a7e11143af6bd3
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A5739e0eb-6954-4c3e-91ca-484a36fd46e5
model: null
verdict: changes
created_at: 2026-12-19T20:11:02.985Z
---

## Summary

Blind round-1 plan review of mission `lor-wogz` at `ce0142cab87df173bb0431f887a7e11143af6bd3`, including `.atelier/missions/lor-wogz/mission.md`, `.atelier/missions/lor-wogz/decisions.md`, and items `lor-uda1`, `lor-dwp5`, and `lor-sknk`, cross-checked against `lor-c4tz` (`lor-a27b`, `lor-r2pv`) and the current codebase (`pages.ts`, `review.ts`, `review.tsx`, `notes.tsx`, `today.ts`, `api/v1.ts`, `lor.mjs`, `memory.ts`, `context.ts`, `changes.ts`, `search.ts`, `migrate.ts`, `backup-postgres.sh`). I did **not** read the other round-1 review before writing this assessment and recording my verdict. No code was modified or executed.

- **Complexity:** high — introduces a three-store publication model (Git ref, working-tree Markdown files, PostgreSQL view), per-note edit sessions, auto-enrolled new dated pages, cross-store backup/restore, and reversal across multiple clients.
- **Value:** high — the outcome directly requires daily and weekly notes to live as editable Git Markdown files without losing app/nightly/Review writes or breaking existing readers.
- **Risk of merging it:** high — split-brain between Git, working files, and PostgreSQL, lost editor drafts on failed refreshes, or broken unrelated readers/morning briefs would silently corrupt or block personal records.

The value justifies the mission scope and no `Shrink:` or `Reject:` cut is warranted, but the plan leaves critical contract boundaries underspecified across new-date creation, three-store interruption/file-race recovery, reversal guards, and cross-group reader gating.

## Finding 1: Critical: Three-store commit ordering, post-commit file-race semantics, and session/sync state ownership are unspecified across lor-uda1 and lor-dwp5

Recommendation: fix now

This breaks mission success criterion 2 ("Verify each consumer in decisions.md, including after interruption, file editing, rebuild and reversal. A missed reply, stale version or competing file edit cannot lose a draft or apply an append twice") and `decisions.md` ("Never claim success until the file and database view agree with Git").

`lor-c4tz` synchronized two stores (Git ref -> PostgreSQL view). `lor-wogz` adds a third store (working-tree `<prefix>/<slug>.md`) plus persistent per-note edit sessions, split across `lor-uda1` (Git + SQL writer/reconcile/rebuild/reverse) and `lor-dwp5` (file materialization + edit sessions), without pinning three load-bearing contracts:

1. **Three-store ordering and staleness detection:** If PostgreSQL commits before the working file is written and the process dies in between, `Git == SQL` on restart while `<prefix>/<slug>.md` remains on the previous version; a `lor-c4tz`-style freshness check sees a clean view while the file on disk is silently stale. Conversely, if the file writes before SQL commits, the plan must specify how interrupted half-published state is detected and converged on restart.
2. **Contradictory post-commit file-race rule:** `decisions.md` says both "Publishing a file must preserve any displaced bytes even in a race" and "Refuse an unrecognized destination or a conflicting file... When publication has happened, report an unresolved commit for reconciliation." Once the Git ref advances (the commit point), if an external editor concurrently replaced `<prefix>/<slug>.md`, it is undefined whether publication displaces the racing file to a private same-filesystem recovery path and finishes SQL projection, or refuses to overwrite the file and holds the commit unresolved (blocking affected readers until reconciled).
3. **Authoritative store for edit-session and file-sync state:** Neither `decisions.md` nor `lor-uda1` specifies where active edit sessions and file-sync state live (PostgreSQL control tables, under the Git ref, or local private metadata). If stored only in PostgreSQL, a database rebuild from Git loses active session ownership; if stored outside PostgreSQL, it is not atomic with write guards and reversal. Leaving this out of `lor-uda1` forces `lor-dwp5` to rework `lor-uda1`'s schema and transaction boundaries.

Suggested fix: Define in `decisions.md` and `lor-uda1` one explicit three-store publication order with tracked file-sync state, pick one unambiguous outcome for a post-commit file race (including the private same-filesystem recovery destination if displacing), and pin the authoritative store for edit-session ownership across restart, rebuild, backup/restore, and reversal.

## Finding 2: Critical: New-date creation has no idempotency receipt contract and external file creation/import metadata are undefined

Recommendation: fix now

This breaks mission success criteria 1 and 2 ("Prove new days and weeks use this same writer", "A missed reply, stale version or competing file edit cannot lose a draft or apply an append twice").

1. **No `operation_id` or receipt on `createPage`:** `lor-c4tz` only enrolled existing topic pages and only defined `operation_id` / `--operation-id` on `PUT /pages/:slug` (`updatePage`) and `lor page update`. `lor-wogz` auto-enrolls new valid dates via `POST /pages`, `lor page create`, `saveWeekNote(base: null)` (`src/server/review.ts:613`), and `createPageFn`, but neither `decisions.md`, `lor-uda1`, nor `lor-sknk` extends `operation_id` and Git receipts to creates. After a lost reply on a new day or week create, retrying returns a generic `page-exists` (`"that slug is taken..."`, which also does not match `src/routes/review.tsx:482`'s `/not \d+|stale|exists/` check) and cannot distinguish the caller's own published create from a competing writer.
2. **External new-date file and import metadata:** `decisions.md` does not specify what happens if a user creates `<prefix>/days/YYYY-MM-DD.md` or `<prefix>/weeks/YYYY-wWW.md` in an editor before the page exists in LoR — whether edit sessions and import can enroll a brand-new date (and how `title` is derived) or must refuse. It also omits the `via`, `note`, and amend semantics for any imported file edit: using `via: "ui"` with an empty `note` silently amends a recent Notes save within the 10-minute window (`src/server/memory/pages.ts:294`), while introducing a new `via` value renders as `"unknown"` in `src/routes/notes.tsx:41`.

Suggested fix: Extend `operation_id` / `--operation-id` and Git receipts to `createPage` (`POST /pages`, `lor page create`, and `saveWeekNote` first save), explicitly state whether external sessions/imports may create a missing dated page (with default title rules) or refuse, and fix the `via`/`note`/no-amend contract for imported file edits in `decisions.md` and `lor-dwp5`.

## Finding 3: Important: Reversal lacks a production DB guard lifecycle and a fail-closed check against stale dated-mode writers

Recommendation: fix now

In normal operator rollback, reversing ownership back to PostgreSQL after a later edit leaves the frozen `refs/lor/dated-pages` ref and working-tree files on disk ("No destructive cleanup").

1. **Unclear production schema lifecycle:** `lor-c4tz` explicitly forbade a production migration and used a test-only control table/trigger removed on teardown. `lor-wogz` is the real opt-in operator path (which must survive `pg_dump`/`pg_restore` and future `pnpm db:migrate` runs), but neither `decisions.md` nor `lor-uda1` specifies whether the ownership table and PostgreSQL write/create guards (covering INSERTs of valid `days/YYYY-MM-DD` and `weeks/YYYY-wWW` slugs as well as enrolled IDs) are shipped in Drizzle migrations or installed dynamically by `activate`, or what state remains after `reverse`.
2. **Asymmetric split-brain protection after reversal:** The plan blocks an *unconfigured* process during active mode, but does not specify blocking a *still-configured* dated-mode server or file CLI after `reverse` releases PostgreSQL ownership (or while racing `reverse`). If a process still carries the dated-mode setting after reversal and ownership rows were simply removed, it could write to the frozen Git ref or overwrite retained vault files while ordinary PostgreSQL writes resume.

Suggested fix: Specify the production ownership schema/trigger lifecycle and a durable reversed/inactive marker in PostgreSQL, require dated-mode writers and file edit/import commands to verify active DB ownership under the writer lock (failing closed once reversed so the frozen ref and retained files stay untouched), and add a stale-configured-writer test after reversal in `lor-uda1`/`lor-sknk`.

## Finding 4: Important: Cross-group reader gating conflicts with unrelated work and risks unmounting unsaved Notes/Review drafts

Recommendation: fix now

When the dated Git projection is unavailable or divergent, single-date readers (`readPage`, `GET /day`, past-day `getTodayFn`, `getReviewFn`) are clearly affected, whereas `getNotesFn` (`src/server/functions/memory.ts:28`), `getContext` (`src/server/memory/context.ts:74`), `getChanges` (`src/server/memory/changes.ts:62`), `search` (`src/server/memory/search.ts:82`), and `find` (`src/server/find.ts`) query the entire `page` table across both dated and unrelated pages.

1. **Unrelated work and morning brief ambiguity:** The morning brief and every agent run call `lor context` and `lor changes --since 24h` (`src/db/pages/agent.md:72`), and `/notes` loads all pages even when opening an unrelated page. `decisions.md` simultaneously requires "Use ordinary SQL for unrelated work" and "report an unavailable or unverified projection to affected readers," without defining whether cross-group readers fail globally (breaking unrelated notes and the morning brief) or isolate/flag dated entries while keeping unrelated work available.
2. **Draft loss on background invalidation:** `LiveBody` (`src/routes/notes.tsx:621`) calls `router.invalidate()` on every window `focus` event, re-running `getNotesFn`. If `getNotesFn` (or `getReviewFn` in `src/routes/review.tsx:16`) throws when the dated projection is unavailable, TanStack Router's route error boundary will unmount the editor and discard an unsaved in-memory draft when the user switches tabs to check a file or terminal.

Suggested fix: Classify each consumer in `decisions.md` (single-date vs cross-group readers, plus `getTodayFn` for today where `record` is null), specify the exact degraded or fail-closed behavior for cross-group readers so unrelated work and the morning brief stay available, and require `lor-sknk` browser tests to verify that window focus/invalidation during an unavailable view preserves unsaved `Notes` and `Review` drafts.

## Finding 5: Important: Cross-store backup consistency and unowned-file import base checks are underspecified

Recommendation: fix now

In normal backup/restore and external editing without a checkout session:

1. **Backup snapshot skew:** `scripts/backup-postgres.sh` runs only `pg_dump`. A fresh backup spanning PostgreSQL, `refs/lor/dated-pages`, working files, and pending edit sessions is only safely restorable if PostgreSQL is never captured *ahead* of the Git ref (SQL at v2 with Git at v1 produces unrecoverable divergence on restore). The plan does not require serializing the backup under the writer lock (or quiescing/ordering SQL before Git) or clarify how it relates to `lor-backup.timer` / `scripts/backup-postgres.sh`.
2. **Silent overwrite risk on unowned external edits:** For an edit made without starting a session (`lor-dwp5`), no pinned session base exists. If an app edit advanced Git and disk from v1 to v2 while an editor already held v1 in an unsaved buffer and later saved over the file, importing without requiring an explicit base/expected-head check would silently overwrite v2.

Suggested fix: Require the backup command in `lor-dwp5` to take a write-serialized or ordered snapshot so SQL can never lead the Git ref on restore (and state its relationship to `scripts/backup-postgres.sh`), and require unowned external-file import to verify an explicit base/expected head (or require explicit conflict resolution against current head) before publishing.
