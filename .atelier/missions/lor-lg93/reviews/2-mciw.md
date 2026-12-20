---
schema: atelier.review
schema_version: 3
round: 2
commit: 41ba91c8992f27aacaf057913305174eeb0a28d2
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aaa4950e8-d47d-4d8a-8d72-c1cc4dc988be
model: null
verdict: approve
created_at: 2026-12-20T12:45:06.716Z
---

## Summary

Completed an independent round-2 plan review of mission `lor-lg93` at `41ba91c8992f27aacaf057913305174eeb0a28d2` (`mission.md`, `decisions.md`, and items `lor-6t5f`, `lor-w0fa`, `lor-zhbr`, `lor-yjyb`, and `lor-s1cj`), verifying all eight responses to both round-1 reviews (`1-e3pl.md` and `1-vxqg.md`), plan revision `0b40c065`, and dependency update `07be2e7e`.

Checked the revised plan against concrete public source in this checkout (`scripts/page-archive.ts`, `scripts/page-writer-core.ts`, `scripts/topic-admission.ts`, `src/db/client.ts`, `src/db/schema.ts`, `src/server/env.ts`, `src/server/intents.ts`, `src/server/graph.ts`, `src/server/people.ts`, `src/server/nextAction.ts`, `src/server/history.ts`, `src/server/review.ts`, `src/server/device.ts`, `src/server/find.ts`, `src/server/api/v1.ts`, `src/server/functions/memory.ts`, `src/server/functions/graph.ts`, `src/server/functions/today.ts`, `src/server/google/contactsSync.ts`, `src/server/memory/client.ts`, `src/server/memory/pages.ts`, `src/server/memory/entities.ts`, `src/server/memory/peopleSection.ts`, `src/server/memory/context.ts`, `src/server/memory/search.ts`, `src/server/memory/changes.ts`, `src/server/memory/timeline.ts`, `cli/lor.mjs`, and `runner/work.sh`), and against the pending serving and backup submissions in the same object store (`29b46ae3` and `ff978937`).

This is a plan review only: no builds, tests, databases, services, network, or other round-2 reviews were accessed.

All eight round-1 findings are concretely fixed and the five-item plan is actionable, dependency-consistent, and aligned with the codebase:

- **Identity on saturated transaction pools:** `checkConnection` in `scripts/page-archive.ts` verifies PostgreSQL 18 backends via an independent socket probe connection outside the caller's pool, avoiding pool starvation when `db` is saturated; explicit URL registration for caller-owned pools vs boot `DATABASE_URL` for `sql` is cleanly specified.
- **Non-candidate slugs on subject creates:** `createPage` (`src/server/memory/pages.ts`) now gates any request carrying `entityId` or `intentId` regardless of slug (including excluded roots), verifies existing subject pages in the same transaction, and returns a fixed refusal with no `detail.existing`, slug, SQL, or path across API and CLI.
- **Write results:** `upsertEntity`, `updateEntity`, and `mergeEntities` (`src/server/memory/entities.ts`) take publisher locks at the outer operation boundary, pass the verified omission scope to `viewOf` and `detached_page`, keep bare transactions fail-closed by omitting uncertain page references, and preserve full internal merge observations without exposing withheld slugs.
- **Task context:** `taskContextMarkdown` (`src/server/graph.ts`) shares the verified reader under the same lock as selection and refuses `lor context --task <id> --md` before emitting Markdown when any required page or selection is uncertain, without expanding selection or breaking unrelated tasks.
- **Operational readers:** All live callers of `getProjectCards` (`nextAction.ts`, `history.ts`, `review.ts`, `graph.ts`) and `listPeople` (`people.ts`, `device.ts`, `peopleSection.ts`, `api/v1.ts`, `functions/memory.ts`) plus a single-transaction `getPersonFn` hub are accounted for, with the `important` filter behavior explicitly decided (preserve filter and counts via internal presence before redacting the link).
- **Restore semantics:** `subjectTextSnapshot` separates the immutable linked approval, null-bound Git projection, active SQL links, and post-reversal SQL independence; `lor-page-backup-3` verifies origins, microsecond UTC subject incarnations, transitions, and SQL inventory before rebinding `repository` and `database_identity`.

No new material findings.

## Finding 1: Important: Name how admission, Git, SQL and reconcile treat live links
Recommendation: fix now
Was: 1-e3pl.1
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `decisions.md` ("Compare the same text at every boundary") and items `lor-6t5f`, `lor-w0fa`, and `lor-yjyb`. A single pure `subjectTextSnapshot` exported from `scripts/topic-admission.ts` verifies IDs, slugs, and expected binding columns without mutating inputs before normalizing only those two columns to null. The immutable `lor-subject-admission-1` approval retains the original non-null link (covered by `admissionDigest`), Git snapshots store null bindings for subject members including the marked child, online `validateTopicTransition` and offline `verifyHistory` share the comparison, active SQL checks current map + real subject rows first, and reversed restores compare historical Git and later SQL independently.

## Finding 2: Important: Refuse enrolled merge and delete when the map cannot be written
Recommendation: fix now
Was: 1-e3pl.2
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `decisions.md` ("Decide whether an operation may change a link"), `lor-6t5f`, and `lor-w0fa`. Unenrolled operations and verified earlier formats keep today's SQL path without requiring Git or disk; possible members require verified SQL inventory, surviving claims by ID and slug, map, and guards under the topic lock on the same connection before changing anything; failures refuse the entire merge or delete with no `ON DELETE SET NULL` fallback; and `lor-6t5f` keeps temporary refusals at outer entity and deletion entry points until replaced.

## Finding 3: Important: Name the fail-closed set once bound rows can be members
Recommendation: fix now
Was: 1-e3pl.3
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `decisions.md` ("Prevent indirect disclosure"), `lor-zhbr`, and `lor-s1cj`. Format 2 and 3 keep the non-topic bound-row exception only with positive proof (a missing schema with configured storage or newer visible Git history cannot establish the older format, closing the `29b46ae3` `discover` edge case). For format 4 or uncertain format, every `validAdditionSlug` is a candidate, surviving claims match by ID or slug (including after detachment), unprovable inventory withholds all candidates including bound rows and absent targets (leaving only proved digest exclusions without a claim), and `lor context --task <id> --md` refuses before emitting Markdown.

## Finding 4: Critical: `createPage` leaks hidden subject page names on outage and bypasses subject verification on non-candidate slugs
Recommendation: fix now
Was: 1-vxqg.1
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `mission.md`, `decisions.md` ("Prevent indirect disclosure"), `lor-6t5f`, `lor-zhbr`, and `lor-s1cj`. Any `createPage` carrying `entityId` or `intentId` now checks subject membership in the same transaction regardless of slug (including excluded roots), returns a fixed refusal with no `detail.existing`, slug, SQL, or path when the target is unavailable or ambiguous, covers racing unique violations plus API and CLI (where `cli/lor.mjs` prints `error.detail`), and preserves ordinary non-subject creation.

## Finding 5: Important: Entity write paths calling `viewOf(tx, row)` either bypass verified page omission or invert the planned lock order
Recommendation: fix now
Was: 1-vxqg.2
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `decisions.md` ("Prevent indirect disclosure"), `lor-6t5f`, `lor-w0fa`, and `lor-zhbr`. `upsertEntity`, `updateEntity`, and `mergeEntities` acquire publisher locks at the outer operation boundary before row locks, supply the verified omission scope to `viewOf` and filter `detached_page`, never acquire locks from a row-locked formatter, omit uncertain page references on bare transactions rather than leaking or blocking writes, keep the internal merge observation intact, and never replay a committed operation to refresh its reply.

## Finding 6: Important: Operational link transitions leave pending unbound admissions, missing-member damage, and SQL-only origin verification underspecified
Recommendation: fix now
Was: 1-vxqg.3
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `decisions.md` ("Decide whether an operation may change a link") and `lor-w0fa`. All three edge cases are resolved: (a) any pending admission (unbound or subject) blocks a member transition while a pending ordinary edit does not; (b) absent `member` rows never imply nonmembership and damaged evidence on a possible member refuses rather than routing to the ordinary path; and (c) SQL-only verification receives the expected local database URL from boot settings (`sql`) or explicit caller pool registration, validates the live transaction backend via `checkConnection` (without borrowing another pool slot on PostgreSQL 18), checks database fingerprint, installation ID, original database, and approval lineage, and requires no Git/marker/working file for a pure link change.

## Finding 7: Important: Reader audit omits four live operational callers of `getProjectCards` and `listPeople` and the split-transaction `getPersonFn` hub
Recommendation: fix now
Was: 1-vxqg.4
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `decisions.md` ("Prevent indirect disclosure"), `lor-zhbr`, and `lor-s1cj`. `getPersonFn` (`src/server/functions/memory.ts`) is placed in one verified transaction across entity, page, waiting tasks, and directory data; `peopleSection.ts`, `device.ts`, `nextAction.ts`, `history.ts`, and `review.ts` are all explicitly included and tested directly and through containing requests on a saturated pool; and the `important` filter behavior is explicitly settled (preserve operational filter and counts using internal presence before redacting the link).

## Finding 8: Important: Parallel scheduling of `lor-w0fa` and `lor-zhbr` contradicts fixture ownership and temporary format-4 gate boundaries
Recommendation: fix now
Was: 1-vxqg.5
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Verified in `07be2e7e` (`lor-zhbr` now has `blocked_by: [lor-6t5f, lor-w0fa]`), `mission.md` Scope ("Implement link operations next. Once the transactional helpers and fixtures are available, readers and recovery can proceed in parallel"), and the gate/fixture handoff across `lor-6t5f`, `lor-w0fa`, and `lor-zhbr`.
