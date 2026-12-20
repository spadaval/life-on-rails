---
schema: atelier.review
schema_version: 3
round: 1
commit: 8d9ecc35bef9015c5b5b215e0dd830e0bc93393f
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A153e88fb-dfe8-4073-939d-1a04f7600106
model: grok-4.6
verdict: changes
created_at: 2026-12-20T12:31:59.856Z
---

## Summary

Reviewed the plan of lor-lg93 at 8d9ecc35bef9015c5b5b215e0dd830e0bc93393f: `mission.md`, `decisions.md`, and items lor-6t5f, lor-w0fa, lor-zhbr, lor-yjyb, and lor-s1cj. Checked those against current merge and delete ([src/server/memory/entities.ts](../../../src/server/memory/entities.ts), [src/server/intents.ts](../../../src/server/intents.ts)), page FKs ([src/db/schema.ts](../../../src/db/schema.ts), [drizzle/0001_amazing_the_fury.sql](../../../drizzle/0001_amazing_the_fury.sql)), the installed publisher ([scripts/page-writer-core.ts](../../../scripts/page-writer-core.ts), [scripts/topic-admission.ts](../../../scripts/topic-admission.ts), [scripts/page-backup.ts](../../../scripts/page-backup.ts)), serving ([src/server/memory/pageServing.ts](../../../src/server/memory/pageServing.ts), [src/server/memory/client.ts](../../../src/server/memory/client.ts)), task context ([src/server/graph.ts](../../../src/server/graph.ts), [runner/work.sh](../../../runner/work.sh)), reviewed admission ([.atelier/missions/lor-ovu6/mission.md](../lor-ovu6/mission.md), [decisions.md](../lor-ovu6/decisions.md)), and the remaining-wiki bound ([.atelier/items/lor-6a6z/item.md](../../items/lor-6a6z/item.md), [docs/remaining-wiki-recovery.md](../../../docs/remaining-wiki-recovery.md)). This is a plan review: no builds, tests, databases, live data, merge, or push.

I formed this assessment without opening [.atelier/missions/lor-lg93/reviews/1-vxqg.md](1-vxqg.md).

Complexity: high. Admitting bound person, org and project pages into a publisher whose snapshots, `validate`, `checkedProjection`, admission digest and matched backup all require `entity_id` and `intent_id` to be null is a new contract that merge, delete, serving, workers and recovery must keep.

Value: high. lor-ovu6 leaves bound pages on SQL; merge already detaches or transfers them; recovery already accepts a UUID of the wrong kind in the right table. The Outcome is the missing path for editable subject notes.

Risk of merging it: high. Agreeing the plan as written leaves three implementers free to pick incompatible representations of the live link, to let `ON DELETE SET NULL` detach an enrolled page with no transition, or to serve stale SQL bodies for `people/` and `projects/` pages. An implementer can pass the checklists with a writer that stores the original binding in Git, a merge that still uses the foreign key, or a reader that keeps today's non-`topics/` skip.

Keep the five-item split, one installed history, SQL-owned live links, and the explicit `subject-note` selection. Close the three holes below so a merge of Birch and Alder cannot revive the old link from Git, cannot drop Alder's page without a recorded detachment, and cannot hand a worker Birch's previous SQL body.

## Finding 1: Important: Name how admission, Git, SQL and reconcile treat live links

Recommendation: fix now

Outcome and success criterion 1 require the original page identity and text to survive, with Git holding no live binding and SQL holding the current one ([.atelier/missions/lor-lg93/mission.md](../mission.md) lines 31–33 and 39–42). Decisions require both: the immutable approval keeps the original non-null link, and the Git page projection stores both binding columns as null for those IDs only ([.atelier/missions/lor-lg93/decisions.md](../decisions.md) lines 86–96 and 111–118). lor-6t5f must prove writing, replay, import, reconcile and reverse cannot change a SQL binding ([.atelier/items/lor-6t5f/item.md](../../items/lor-6t5f/item.md) Ready for review 2–3).

Today those three artifacts are required to be the same object:

- `validateAdmission` rejects any addition whose snapshot page has an `entity_id` or `intent_id` ([scripts/topic-admission.ts](../../../scripts/topic-admission.ts) lines 66–67).
- `validateTopicTransition` requires the Git child's added pages to equal `a.snapshot` ([scripts/topic-admission.ts](../../../scripts/topic-admission.ts) lines 160–163).
- `checkedProjection` requires the live SQL group to deep-equal the recorded Git snapshot ([scripts/page-writer-core.ts](../../../scripts/page-writer-core.ts) lines 840–843). `PageWriter.validate` also requires every topic page unbound (lines 74–77 and 230).
- `publish` writes every page field except `body` into `.lor/manifest.json` (lines 729–731), so a non-null link in the snapshot becomes Git history.

The conflict-update path already leaves SQL links alone ([scripts/page-writer-core.ts](../../../scripts/page-writer-core.ts) lines 825–829). That is not enough: the next ordinary save still runs `checkedProjection` before it writes. If Git has nulls and SQL has Birch, reconcile refuses. If the admission snapshot keeps Birch's link and Git stores nulls, the marked child fails `equal(added, a.snapshot)`. If Git stores the original link, a restore reapplies it and the remaining-wiki wrong-kind case returns.

Record one exported function in `decisions.md` and point lor-6t5f, lor-w0fa and lor-yjyb at it. Say:

1. Which object keeps the original non-null link (the `lor-subject-admission-1` approval, not the Git page row).
2. That every Git snapshot page for a completed subject member has both bindings null, including the marked admission child.
3. That `validateTopicTransition`, `checkedProjection`, `verifyHistory`, import and matched restore all call the same helper: verify the live SQL link against the current format-4 map and the real subject row, then compare the rest of the page to Git after those two columns are normalized to null.
4. That `additionDigest` / `admission_digest` hash the approval evidence, not a Git page row that still carries a live link.

Keep the existing `project()` conflict update. Never insert or clear a live link as part of publishing text, as already decided.

## Finding 2: Important: Refuse enrolled merge and delete when the map cannot be written

Recommendation: fix now

Outcome requires merge, archive and delete to keep today's transfer, detach, archive-with-history and history-free-delete effects, with a detached page still editable and no restored wording reattaching it ([.atelier/missions/lor-lg93/mission.md](../mission.md) lines 31–36). Decisions add a narrow link operation called only from `mergeEntities` and `deleteIntent`, clearing a reviewed link before the foreign key can, and appending one guarded transition when an enrolled binding actually changes ([.atelier/missions/lor-lg93/decisions.md](../decisions.md) lines 136–175). lor-w0fa owns that path ([.atelier/items/lor-w0fa/item.md](../../items/lor-w0fa/item.md)). Integration keeps the operation inaccessible outside tests until every contract works ([.atelier/missions/lor-lg93/decisions.md](../decisions.md) lines 221–226).

Today the foreign key already does the detach:

- `page.entity_id` and `page.intent_id` are `ON DELETE SET NULL` ([src/db/schema.ts](../../../src/db/schema.ts) lines 520–525; [drizzle/0001_amazing_the_fury.sql](../../../drizzle/0001_amazing_the_fury.sql) lines 52–53).
- `mergeEntities` updates or nulls the source page, then `DELETE FROM entity` ([src/server/memory/entities.ts](../../../src/server/memory/entities.ts) lines 356–369). It takes no topic lock and writes no publisher evidence.
- `deleteIntent` for a history-free project is a single `DELETE FROM intent` with no surrounding transaction and no page update ([src/server/intents.ts](../../../src/server/intents.ts) lines 481–492). The foreign key clears `intent_id`.

If production merge keeps that DELETE while a format-4 member exists, Alder's enrolled page detaches with no transition. Recovery then treats the original approval as current. If instead every merge takes the topic advisory lock whenever `lor_topic_writer` exists, a topic outage after lor-ovu6 blocks merging ordinary unenrolled contacts, which is not today's effect.

Name the rule in `decisions.md` and lor-w0fa:

1. Unenrolled person, org and project operations keep today's SQL result without the topic publisher. A format-3-only installation is unenrolled for this purpose.
2. A change to a completed subject member requires verified format-4 evidence under the topic lock on the same connection. If that evidence is missing, stale, pending or incomplete, refuse the merge or delete. Do not fall through to `ON DELETE SET NULL`.
3. SQL guards refuse a direct `DELETE` or link rewrite of an enrolled page from any other statement on the pool, including jobs-off callers.
4. Until lor-s1cj removes the temporary refusal, production merge and delete treat format-4 traces the same as incomplete: refuse member changes, leave unenrolled rows on the existing path.

Keep the existing two-page detach and source-only transfer results, including mixed enrollment, as already decided.

## Finding 3: Important: Name the fail-closed set once bound rows can be members

Recommendation: fix now

Success criterion 3 and the reader policy require withholding stale or unverified subject text, including task context, while keeping operational names and unrelated work ([.atelier/missions/lor-lg93/mission.md](../mission.md) lines 47–50; [decisions.md](../decisions.md) lines 193–215). lor-zhbr must remove the bound-row exception wherever format 4 is possible and refuse `lor context --task` with no partial Markdown ([.atelier/items/lor-zhbr/item.md](../../items/lor-zhbr/item.md) Ready for review 2–3). The worker asks for that command ([runner/work.sh](../../../runner/work.sh) line 20).

Today a bound `people/` or `projects/` page is SQL-owned even when its slug is already a possible topic member:

- `possibleTopicMember` is `topics/` or any nested addition slug ([scripts/topic-admission.ts](../../../scripts/topic-admission.ts) lines 16–19), so `people/mira-vale` already takes the topic lock ([src/server/memory/pageServing.ts](../../../src/server/memory/pageServing.ts) line 151).
- Discovery then skips every exact non-`topics/` slug (`empty()` at lines 123–125). `owns` and `select` still require `topics/` (lines 152–167).
- `taskContextMarkdown` reads `agent` and related page bodies from SQL with no serving check ([src/server/graph.ts](../../../src/server/graph.ts) lines 318–339). Remaining-wiki showed that reader following a UUID of the wrong kind ([docs/remaining-wiki-recovery.md](../../../docs/remaining-wiki-recovery.md) lines 56–59).

"Remove the bound-row exception where a subject installation is possible" can mean three different predicates. If it means every `possibleTopicMember` slug, a damaged topic inventory hides unenrolled people and project pages that today stay up. If it means only enrolled IDs, an enrolled person page whose membership row is missing is served from SQL and a worker gets the old body. If it applies on format-3 installations, lor-ovu6's unbound notes and this mission's bound pages share one outage set before format 4 exists.

State in `decisions.md` and lor-zhbr:

1. Format 4 is the only installation that treats a currently bound slug as a possible member. Format 2 and 3 keep today's non-`topics/` skip for bound rows.
2. On a format-4 installation, match on verified membership ID or slug, including a detached member whose SQL link is null. A missing membership row does not return the page to SQL.
3. When format-4 inventory cannot be established, withhold every slug `possibleTopicMember` could admit as a subject-note (person, org, project pages in the explicit families), and refuse `lor context --task <id> --md` if any selected page is in that set. Keep directory names, waiting-on labels, intent titles and unenrolled SQL pages whose slugs are outside that predicate.
4. `getIntentDetail`, project cards, People, search, CLI `lor page read` and the helper use the same reader as Notes. `taskContextMarkdown` must not keep a private SQL body query.

Keep the launch contract and role prompt unchanged, as already decided.
