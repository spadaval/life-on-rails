---
schema: atelier.review
schema_version: 3
round: 2
commit: d1d5a8b90e868d4dd92d26eb28726ab177008ffa
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aca0f07f3-4e63-4d6c-a993-d45083fd2eb2
model: grok-4.6
verdict: approve
created_at: 2026-12-20T12:45:46.101Z
---

## Summary

Independent round-2 recheck of mission lor-lg93. Read the public plan at `0b40c065` (`mission.md`, `decisions.md`, items lor-6t5f, lor-w0fa, lor-zhbr, lor-yjyb, lor-s1cj) and the recorded answers on detached `41ba91c8`. Formed a view of that plan before reading round-1 reviews `1-e3pl` and `1-vxqg`. Checked the eight first-round findings against the revision and against the pre-implementation code at `07be2e7e` (`scripts/topic-admission.ts`, `scripts/page-writer-core.ts`, `src/server/memory/pages.ts`, `entities.ts`, `client.ts`, `pageServing.ts`, `src/server/intents.ts`, `graph.ts`, `people.ts`, `src/server/functions/memory.ts`, `runner/work.sh`, `docs/remaining-wiki-recovery.md`). Did not open another round-2 review. No implementation, builds, database, network, merge or push. Current code is the baseline; it is not expected to already offer the changes.

The revised contract is implementable. Historical approval keeps the original non-null subject link. Git page rows for completed subject members store both bindings null, including the marked child. Live SQL holds the current subject and is compared through one exported `subjectTextSnapshot` after the current map and real subject rows are verified. Transfer and history-free delete append a guarded SQL transition and must not fall through to `ON DELETE SET NULL`. Admission replay must not rewrite a SQL binding; an interrupted save after merge replays against the new link. Active restore checks origins, current map and inventory before rebind; inactive restore compares frozen Git history and later SQL independently. Partial evidence fail-closes possible members and refuses `lor context --task <id> --md` before Markdown. Proved nonmembers, journal, and unrelated operational work stay available. Authenticated readers named in the decisions, including the person hub, device, Next, History and Review, share the verified omission scope.

All eight first-round findings are fixed in `0b40c065`. No remaining fix-now issues.

## Finding 1: Important: Name how admission, Git, SQL and reconcile treat live links
Recommendation: fix now
Was: 1-e3pl.1
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

`decisions.md` ("Compare the same text at every boundary") exports `subjectTextSnapshot`. The immutable `lor-subject-admission-1` approval keeps the original linked snapshot; Git page entries for those IDs are both-null from the marked child onward; `admissionDigest` hashes that approval, cancellation and transition evidence. Callers named in the finding (`validateTopicTransition`, `checkedProjection`, `verifyHistory`, import, matched restore) plus ordinary save, receipts, reconciliation and reversal pass expected links into the same helper after verifying IDs, slugs and binding columns. Publishing still cannot insert or clear a live link. lor-6t5f, lor-w0fa and lor-yjyb now require that comparison, including a wrong current link that matches every other field.

## Finding 2: Important: Refuse enrolled merge and delete when the map cannot be written
Recommendation: fix now
Was: 1-e3pl.2
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

`decisions.md` ("Decide whether an operation may change a link") keeps today's SQL path for no subject pages, no installation, a verified earlier format, or positively excluded pages, including when disk is down. A possible member needs verified format-4 SQL evidence under the topic lock on the same connection; missing, stale, pending or conflicting evidence refuses the whole merge or delete and never uses `ON DELETE SET NULL`. Ordinary SQL cannot reassign, rewrite text, change the digest or linked-delete an enrolled page. Intermediate format-4 traces stay refused until lor-s1cj. lor-w0fa tests no-marker success for proved nonmembers, both pending-admission types, missing members and rollback without foreign-key fallback. Baseline `mergeEntities` and `deleteIntent` still omit that guard, which is the work.

## Finding 3: Important: Name the fail-closed set once bound rows can be members
Recommendation: fix now
Was: 1-e3pl.3
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Proven format 2 or 3 keeps today's non-`topics/` bound-row skip. Format 4 or an uncertain format treats every `validAdditionSlug` as a possible subject note (`people/` and `projects/` included; reserved `days`/`weeks`/`agent` families excluded by `validAdditionSlug` in `scripts/topic-admission.ts`). Matching is by live or surviving claim on page ID or slug, including after detachment. A missing membership row does not return the page to SQL. Unprovable inventory withholds all candidates. `lor context --task <id> --md` — the command `runner/work.sh` issues — must refuse before any Markdown. Directory names, waiting-on labels and unenrolled pages outside that set stay up. lor-zhbr inventories task context, cards, People, CLI and the helper on that reader.

## Finding 4: Critical: `createPage` leaks hidden subject page names on outage and bypasses subject verification on non-candidate slugs
Recommendation: fix now
Was: 1-vxqg.1
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

`decisions.md` ("Prevent indirect disclosure") requires a subject `entityId` or `intentId` on `createPage` to be checked regardless of the new slug, including excluded roots. The subject's existing page is verified in the same transaction before a duplicate result. An unavailable or ambiguous target gets a fixed refusal with no `detail.existing`, slug, SQL or path, covering unique-violation races, API and CLI. Ordinary creation still enrolls nothing. lor-6t5f gates subject-bearing creates outside nested slugs; lor-zhbr and lor-s1cj exercise the withheld duplicate. Baseline `createInTx` in `src/server/memory/pages.ts` still echoes `taken[0].slug`; that is the implementation target.

## Finding 5: Important: Entity write paths calling `viewOf(tx, row)` either bypass verified page omission or invert the planned lock order
Recommendation: fix now
Was: 1-vxqg.2
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Publisher locks for `upsertEntity`, `updateEntity` and `mergeEntities` are taken at the outer operation boundary. `viewOf` receives a verified omission scope and must not take the topic lock after a row lock; a bare transaction cannot prove visibility. Uncertain `entity.page` and `detached_page` are omitted so the operational write can finish. A Git save that is ahead stays independent of the merge; the public result must not expose a withheld page. lor-w0fa owns those write transactions and fixtures; lor-zhbr replaces reader refusals without re-entering locks from write transactions. Baseline `withPageRead` is still a no-op on `tx`, which the plan now forbids as a proof of visibility.

## Finding 6: Important: Operational link transitions leave pending unbound admissions, missing-member damage, and SQL-only origin verification underspecified
Recommendation: fix now
Was: 1-vxqg.3
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

Any pending admission, unbound or subject, blocks a member transition; a pending ordinary edit does not. Nonmembership cannot be inferred from an absent row; a page that could be enrolled is checked against SQL inventory, surviving claims, map and guards, and damage cannot fall through to the ordinary path. Pure link changes are SQL-only: expected database URL from the caller's pool registration (boot settings for the application pool, explicit settings for a caller-owned pool), `checkConnection` on the actual transaction, including PostgreSQL 18's socket probe, and no Git, marker or working file required. Missing trusted locator or origin refuses the member transition. lor-w0fa names those cases.

## Finding 7: Important: Reader audit omits four live operational callers of `getProjectCards` and `listPeople` and the split-transaction `getPersonFn` hub
Recommendation: fix now
Was: 1-vxqg.4
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

The decisions now name Next (`nextAction.ts`), History, Review, device People, `peopleSection` inside `getContext`, and `getPersonFn`. The person hub is one verified read of entity, page, waiting tasks and directory data so a concurrent transfer cannot join two identities. `important` uses internal page presence before redacting the link, so a withheld note does not drop a page-only contact from that filter. Cards and directory facts stay available with omitted note fields; the weekly journal remains independent. lor-zhbr compares those callers and both the direct functions and their containing requests. Baseline `getPersonFn` still makes three unlocked calls and `taskContextMarkdown` still reads bodies from SQL; that is the work.

## Finding 8: Important: Parallel scheduling of `lor-w0fa` and `lor-zhbr` contradicts fixture ownership and temporary format-4 gate boundaries
Recommendation: fix now
Was: 1-vxqg.5
Response: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
Now: fixed

`mission.md` sequences admission, then link operations, then readers and recovery in parallel. `lor-zhbr` is blocked by `lor-w0fa`. lor-6t5f keeps temporary format-4 refusals at outer entity, deletion, worker and card entry points until the owning items replace them. lor-w0fa owns write-path `viewOf` / `detached_page` and publishes write fixtures and the verified projection interface before reader work. lor-zhbr then replaces reader refusals. lor-yjyb can proceed beside lor-zhbr; lor-s1cj still waits for all four.
