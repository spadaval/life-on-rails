---
schema: atelier.review
schema_version: 3
round: 1
commit: 8784ebc82e65e6d008fe37f066749fb7329279a7
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A3e611ed8-084e-48ea-b36a-e3a35574424d
model: null
verdict: changes
created_at: 2026-12-20T12:31:43.062Z
---

## Summary

Reviewed the plan of mission `lor-lg93` as committed at `8784ebc82e65e6d008fe37f066749fb7329279a7` (`mission.md`, `decisions.md`, and items `lor-6t5f`, `lor-w0fa`, `lor-zhbr`, `lor-yjyb`, `lor-s1cj`) against the current codebase and prior `lor-ovu6` / `lor-6a6z` contracts. I did not read the other round-1 reviewer's file before writing this assessment and recording my verdict.

- **Complexity:** high — adds SQL control format 4, admission evidence format 2, an ordered link-transition ledger with microsecond subject-incarnation pins, normalized Git snapshots, `lor-page-backup-3`, guarded operational link mutations, and omission-aware serving across operational screens.
- **Value:** high — the mission outcome needs subject notes to survive contact merges, renames, project archives/deletes, outages, and relocated restores without handing workers stale or misbound context.
- **Risk of merging it:** high — gaps in lock ordering, outage withholding, operational evidence validation, or recovery checks risk deadlocks, leaked hidden page names, silent link corruption, or breaking unrelated operational views.

The core architecture (keeping mutable links in SQL with an ordered transition ledger, pinning original `(table, uuid, kind, created_at)` at microsecond precision, normalizing Git projections for subject members only, and requiring matched backups for subject history) is sound and worth building. Five concrete gaps in the plan need to be resolved before execution: one critical outage-leakage/verification bypass in `createPage`, plus four important gaps covering lock inversion / verification bypass in entity write paths, underspecified operational-transition safety boundaries, omitted operational callers of `getProjectCards`/`listPeople` and the split-transaction `getPersonFn` hub, and a dependency/gate contradiction between `lor-w0fa` and `lor-zhbr`.

## Finding 1: Critical: `createPage` leaks hidden subject page names on outage and bypasses subject verification on non-candidate slugs

Recommendation: fix now

`mission.md` (Success criteria: "A cold or warm failure cannot show stale text, submit a change to an unverified subject, leak hidden page names or select a different task's pages") and `lor-zhbr` ("Withhold possible members on damage") do not hold for `createPage` (`src/server/memory/pages.ts:136-195`).

`createPage` calls `selectedPageWriter(db, input.slug)`, which only inspects `input.slug`. If a caller submits `createPage` with a non-candidate slug (such as a root slug `alder` or a reserved prefix like `generated/alder`) together with `entityId` or `intentId` pointing to a subject whose enrolled page is `people/alder` or `projects/observatory`, `selectedPageWriter` returns `undefined` and skips the topic lock and evidence check completely. `createInTx` (`src/server/memory/pages.ts:183-195`) then queries `public.page` directly by `entity_id`/`intent_id` and throws:

```ts
Refused("page-exists", `${reason}: update ${taken[0].slug} instead`, { existing: taken[0].slug })
```

During a cold/warm outage or damaged format-4 inventory, this leaks the hidden enrolled page slug in both the error message and `detail.existing`, and permits writes/checks against an unverified subject without taking the topic lock. Neither `decisions.md` nor `lor-zhbr` covers `createPage` when `entityId` or `intentId` is supplied.

Fix: Extend `decisions.md` ("Select readers from verified membership") and `lor-zhbr` (plus `lor-6t5f`'s temporary format-4 gates) so any `createPage` carrying `entityId` or `intentId` enters the topic lock and evidence scope regardless of `input.slug`, refuses when subject membership cannot be verified, and never echoes a withheld slug in `page-exists` messages or `detail.existing`.

## Finding 2: Important: Entity write paths calling `viewOf(tx, row)` either bypass verified page omission or invert the planned lock order

Recommendation: fix now

`src/server/memory/entities.ts` calls `viewOf(tx, row)` — which directly queries `SELECT slug FROM page WHERE entity_id = ${e.id}` (`entities.ts:136`) — inside write paths:

- `upsertEntity` (`entities.ts:178-222`) opens `db.begin`, acquires `FOR UPDATE` on `entity`, updates the row, and calls `viewOf(tx, row)` inside that transaction.
- `updateEntity` (`entities.ts:287-315`) accepts `db: Tx`, updates `entity`, and calls `viewOf(db, ...)`.
- `mergeEntities` (`entities.ts:333-391`) mutates `entity` and `page` under `tx` and returns `{ entity: await viewOf(tx, row), detached_page: detached }`.

Because `withPageRead(db, ...)` (`src/server/memory/client.ts:52-66`) is a no-op when passed a transaction handle `tx` (`!("begin" in db)` and `clients` is keyed by the pool `Sql`), wrapping `viewOf` in `withPageRead` silently skips verification inside `upsertEntity` and leaks an unavailable `entity.page` slug during an outage. Conversely, acquiring the topic advisory lock `(190027, 1)` inside `viewOf(tx, row)` after `upsertEntity` already holds `entity FOR UPDATE` inverts the plan's lock order (`decisions.md`: topic advisory lock before subject rows) and can deadlock with `mergeEntities` and `approveAdmission`. The plan also leaves undefined what `entity.page` and `detached_page` `mergeEntities` should return when a Git save is ahead (`decisions.md` allows a pure merge without reconciling Git) or when serving/disk state is degraded.

Fix: Specify in `decisions.md`, `lor-w0fa`, and `lor-zhbr` how `upsertEntity`, `updateEntity`, and `mergeEntities` populate `entity.page` (and `detached_page`) without lock inversion or verification bypass — for example, acquire the topic lock before locking `entity` when `lor_topic_writer` is present, or commit the entity write first and resolve `page` in a verified omission-aware read — and define the exact return contract for `mergeEntities` when disk/serving state is degraded or a Git save is ahead.

## Finding 3: Important: Operational link transitions leave pending unbound admissions, missing-member damage, and SQL-only origin verification underspecified

Recommendation: fix now

Three edge cases in `decisions.md` ("Verify each link change in the operational transaction") and `lor-w0fa` can cause wrong behavior or contradictory implementations in normal use:

1. **Pending unbound admissions:** `decisions.md` says to "Refuse pending subject changes" before mutating a member link, whereas format 4 continues to allow later unbound admissions (`lor-note-admission-1`). Allowing `mergeEntities` or `deleteIntent` to append a link transition while an unbound admission is pending mutates `lor_topic_writer.admission` and `control.admission_digest` mid-reservation, violating the pending-admission freeze.
2. **Damaged SQL evidence when a `member` row is missing:** `decisions.md` requires verified evidence "for a change to a member" and states "A merge or delete that does not change a member binding does not append a transition," while elsewhere noting "A missing membership row or an empty cache proves nothing." If `lor_topic_writer.member` is missing an enrolled subject's row (or `lor_topic_writer.admission` is damaged) and the operational helper only checks `member` to decide whether the page is enrolled, `mergeEntities` or `deleteIntent` will silently transfer, detach, or delete the subject of an enrolled page.
3. **"Verified installation" and "stale origin" on SQL-only callers:** `decisions.md` requires "verified installation and current SQL evidence under lock" and `lor-w0fa` requires rejecting "stale origin," yet `mergeEntities(db, ...)` and `deleteIntent(db, ...)` only receive `db: Sql` (no `ServingSettings`, `DATABASE_URL`, or vault path), and PostgreSQL 18 hides `unix_socket_directories` from ordinary owners (`scripts/page-archive.ts:122`). It is unspecified whether operational transitions verify SQL-only evidence (and how `db: Sql` learns the expected database identity on custom/test pools without reading global `env`) or also require verified disk/settings (which determines whether a marker-only outage blocks merges on enrolled contacts).

Fix: Clarify in `decisions.md` and `lor-w0fa` that: (a) **any** pending admission (`evidence.pending !== null`, unbound or subject) refuses link transitions; (b) whenever `lor_topic_writer` traces exist and an affected subject has a `page` row at a `possibleTopicMember` slug, full `discoverTopicEvidence` validation runs first and refuses on damage (while subjects with no page or positively excluded non-member pages stay operational); and (c) define the exact boundary between SQL-only evidence verification and disk/settings/origin verification for `mergeEntities` and `deleteIntent`, including how expected database identity is supplied to a caller-owned `Sql` pool.

## Finding 4: Important: Reader audit omits four live operational callers of `getProjectCards` and `listPeople` and the split-transaction `getPersonFn` hub

Recommendation: fix now

`decisions.md` ("Select readers from verified membership") and `lor-zhbr` omit several active callers that read `public.page` through `getProjectCards` (`src/server/graph.ts:136`) and `listPeople` (`src/server/people.ts:125`), and do not address how operational hubs survive a topic outage:

- `getProjectCards` is also called by `dayNext` (`src/server/nextAction.ts:238` — Today / My Day), `intentHistory` (`src/server/history.ts:165` — 4-week Intent History and `lor intent history`), and `weeklyReview` (`src/server/review.ts:363` — Weekly Review, alongside `readWeekNote` for the independent dated journal).
- `listPeople` is also called by `devicePeople` (`src/server/device.ts:352-353` — phone People screen) and `peopleSection` (`src/server/memory/peopleSection.ts:7-8` — invoked inside `getContext`'s already-open transaction).
- `getPersonFn` (`src/server/functions/memory.ts:36-55`) makes three separate unlocked calls (`showEntity`, `readPage`, `listPeople`). If the person's note is unavailable or detaches concurrently, `readPage` throws and crashes the entire Person hub instead of returning operational directory facts with `page: null`.
- `listPeople`'s `important(p)` filter (`src/server/people.ts:121-123`) includes `Boolean(p.page)`. Omitting `p.page` on outage drops page-only Google contacts from the default `important` list; the plan does not state whether that omission is intentional (to avoid leaking hidden page existence through filter membership).

If `getProjectCards` or `listPeople` simply wraps in `withPageRead` (which throws `topic-writer-unavailable` on topic outage), a topic outage breaks Today, My Day, Weekly Review (including the weekly journal), Intent History, Goals, People, and Phone People — violating `mission.md` ("Keep unrelated operational work and independent journal use available") and `decisions.md` ("Keep operational cards and directory facts available").

Fix: Add `nextAction`, `history`, `review`, `devicePeople`, `peopleSection`, and `getPersonFn` to the `decisions.md` and `lor-zhbr` reader inventory. Specify an omission-aware degraded read path for `getProjectCards`, `getIntentDetail`, `listPeople`, and `getPersonFn` (using one lock/transaction for `getPersonFn`, remaining reentrant inside `getContext`'s transaction for `peopleSection`, and keeping operational fields plus the weekly journal available with omitted `page`/`outcome` on outage), and explicitly state the expected `important(p)` filter behavior when a page is withheld.

## Finding 5: Important: Parallel scheduling of `lor-w0fa` and `lor-zhbr` contradicts fixture ownership and temporary format-4 gate boundaries

Recommendation: fix now

`mission.md` ("Its checked interfaces let operations and serving proceed in parallel") and `lor-zhbr` (`blocked_by: [lor-6t5f]`) schedule `lor-zhbr` in parallel with `lor-w0fa`, yet:

1. `lor-w0fa` explicitly states under Scope: *"Supply fixtures for the reader and backup exercises."* A parallel `lor-zhbr` cannot consume reader fixtures produced by `lor-w0fa`.
2. `lor-6t5f` puts temporary format-4 refusal gates across both *"ordinary serving... and direct operational readers and writers"*, while `lor-w0fa` runs `mergeEntities` (which calls `viewOf`, an operational reader) and compares links/cards/previews before `lor-zhbr` lifts the reader gates.

Fix: Resolve the ownership boundary before starting implementation: either (a) have `lor-6t5f` publish the shared transfer/detachment fixture builders that `lor-zhbr` consumes, narrow `lor-w0fa`'s Scope to operational-path fixtures for `lor-yjyb`, and state explicitly which temporary format-4 gate covers `viewOf` during `lor-w0fa` vs `lor-zhbr`; or (b) add `lor-w0fa` to `lor-zhbr`'s `blocked_by` list if `lor-zhbr` is expected to consume real `mergeEntities`/`deleteIntent` fixtures from `lor-w0fa`.
