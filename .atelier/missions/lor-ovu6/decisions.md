# How does an existing note join file editing without losing a version?

A fictional installation already has an editable topic, a journal session
and an unpublished Markdown draft. The operator wants to add
`projects/observatory` and `notes/walks/coast`, which have ordinary SQL
history. A similar project page is bound to an intent and must stay put.
A slug alone cannot tell us which pages the operator intends to move.

## Questions

1. Can we preserve the topic installation and original enrollment evidence
   when authors add selected existing notes? Compare one enlarged group
   with an independent publisher, including reversal and older backups.
2. If the operator stops between SQL and Git, how can the next process
   tell whether the selected rows are protected? Consider later ordinary
   writes, concurrent edits, saved drafts, missing sources and proof of
   the reviewed transition.
3. How should clients tell which pages are available on a cold start
   with a damaged installation? Keep the journal independent, protect
   the new pages and avoid hiding unrelated SQL unnecessarily.
4. Which inputs distinguish an ordinary reviewed page from guidance,
   generated summaries, the capture inbox and pages with operational
   bindings? Keep their consumers working without increasing authority.

## Serving and eligibility options

On restart, [pageServing.ts](../../../src/server/memory/pageServing.ts)
has no verified membership cached. Its prefix checks would send
`projects/observatory` straight to SQL. Trusting an incomplete membership
table could expose stale text. Hiding every project would hide unrelated
work too.

I recommend a separately verifiable inventory of active and pending page
IDs and slugs per installation. Compare it with SQL under the lock held
through the read. Protect matches on either ID or slug. If one publisher
is offline, keep confirmed SQL pages readable, even in the same folder.
If the inventory cannot be verified, withhold every page that writer
could own. Keep journal reads independent. Require a verified publisher
for member reads and saves. Refuse mixed search and context when freshness
is uncertain. [Notes](../../../src/server/memory/notes.ts) should omit
unavailable pages from history, links, graph and file destinations without
offering to recreate them.

The [archive](../../../scripts/page-archive.ts) labels even bound projects
`authored`. Admit only existing `notes/` and `projects/` pages explicitly
reviewed by ID, slug and content. Recheck those inputs under lock with
`in_digest=false` and both `entity_id` and `intent_id` null. Keep `agent`,
`me`, `messaging-rules`, unknown pages, [generated briefs](../../../runner/brief.sh)
and [inbox capture](../../../src/server/device.ts) with their current writers.
[Task context](../../../src/server/graph.ts) reads `agent` even outside
the digest. File edits must grant no role, digest membership or binding.

Restart without the note publisher’s marker. Verify `notes/walks/coast`
stays unavailable while its unselected sibling and the journal open.
Remove only the coast membership row and restart again. Its SQL history
must remain hidden. Separately, bind the observatory page to an intent
after review and verify that admission rejects the entire selection.

## Installation and recovery options

The fictional operator has an editable topic installation and wants `projects/observatory` and `notes/walks/coast` to keep their SQL versions while joining file editing. A nearby intent-bound project page must stay put.

Enlarging the existing group would add those identities to `lor_topic_writer.member` and later Git snapshots. Enrollment evidence survives because `enrollment_pin` fingerprints only the parentless baseline in `scripts/page-writer-core.ts`. Topic `chain` and `scripts/page-backup-history.ts` refuse any later membership change. Dated pages expand membership after publication; topics do not. `reverse()` deactivates the singleton control, so the new notes leave Git with the original topics. An older backup verifies the original pin and smaller member list; restoring it cannot create those files.

An independent publisher would leave that pin, prefix, marker and reverse surface untouched. It needs a second schema, lock and disjoint prefix. Mixed serving coordinates topic and dated publishers (`docs/mixed-page-writer.md`).

The discriminating check is that `enrollment_pin` still equals the baseline snapshot fingerprint, while SQL `member` rows equal `members` of the projected snapshot.

Stop writers first. Before changing membership, observatory and coast have no member row and ordinary SQL saves succeed. After a completed change both slugs appear in `member` and the projected Git snapshot, the pin still matches the original baseline, and an ordinary save raises that an enrolled topic requires the Git writer. A stop after SQL `register` and before Git publication leaves extra member rows, an unchanged Git head and a matching pin; the next process must refuse `open` as unfinished. Projection, a later ordinary write, a concurrent draft and a missing working file stay unresolved until the reviewed digest matches. Proof of the reviewed transition is the observed digest `importReviewed` rechecks under the publisher lock (`docs/installed-topic-writer.md`).
