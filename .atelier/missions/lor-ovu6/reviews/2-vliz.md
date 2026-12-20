---
schema: atelier.review
schema_version: 3
round: 2
commit: 0e672564e3bdf165d96d173d7e332751d3eb4b81
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A41a6c21f-a98b-4141-b5dc-7bfd5bead1b5
model: grok-4.6
verdict: changes
created_at: 2026-12-20T08:51:02.426Z
---

## Summary

Round 2 recheck of the lor-ovu6 plan at 0ef97e2a (`mission.md`, `decisions.md`, and items lor-prmg, lor-quzl, lor-7c95, lor-y3j5, lor-ylym). That revision is the last plan-answer commit; 0e672564 only adds another round-2 review file, so the mission and items are the same. Checked those against the installed publisher and serving path ([scripts/page-writer-core.ts](../../../scripts/page-writer-core.ts), [scripts/page-backup-history.ts](../../../scripts/page-backup-history.ts), [scripts/backup-postgres.ts](../../../scripts/backup-postgres.ts), [src/server/memory/pageServing.ts](../../../src/server/memory/pageServing.ts), [src/server/memory/notes.ts](../../../src/server/memory/notes.ts)), the first installation contract ([docs/installed-topic-writer.md](../../../docs/installed-topic-writer.md)), and the remaining-pages boundary ([docs/remaining-wiki-recovery.md](../../../docs/remaining-wiki-recovery.md)). Did not open [2-ber7.md](2-ber7.md). No builds, tests, databases, live data, merge, or push.

The five-item split and one installed history still hold. Commit f383c4a1 names the Git admission field, dispatch/`owns()`/fail-closed predicate, authored path function, `admission` reservation, interim gates including `getNotes` fallback, SQL membership digest, extended rebuild/guards, cancellation cutoff at `allowPublication`, and file-session hooks on a nested addition. Those round-1 holes are closed in the plan text.

One shared contract is still missing. First reservation moves SQL `control.format` to 3 and keeps marker and file state at format 2, while every live and offline verifier today treats any pair other than SQL format 2 matching the marker as damage. A healthy extended install then cannot prove inventory, so unselected SQL siblings are withheld. Name the accepted format-3 SQL plus format-2 disk tuple in `decisions.md` and in the membership-discovery helper lor-prmg publishes.

## Finding 1: Important: Name the Git admission transition so frozen membership stays the default
Recommendation: no action
Was: 2-ber7.1
Now: withdrawn

The History contract now marks the parent→child step with `kind: "lor-note-admission-1"` on the installed topic manifest, freezes ordinary commits, and requires `PageWriter.chain` and `verifyHistory` to share one transition validator ([decisions.md](../decisions.md)).

## Finding 2: Important: Specify serving scope, `owns()`, and the fail-closed set for non-`topics/` members
Recommendation: no action
Was: 2-ber7.2
Now: withdrawn

Dispatch now defines possible members, `scopeFor`/`select`/`owns`, pending-group refusal, verified-inventory SQL siblings, and the damaged-inventory withholding rules that lor-quzl must implement ([decisions.md](../decisions.md), [lor-quzl](../../items/lor-quzl/item.md)).

## Finding 3: Important: Publish one path function for authored working files and Git blobs
Recommendation: no action
Was: 2-ber7.3
Now: withdrawn

Mapping now requires one relative path function whose working-tree and Git names are identical, maps additions to `<prefix>/authored/<slug>.md`, and lists commit, load, sessions, directory checks, `checkBackupPath`, restore, serving, and `lor-topic review` as callers ([decisions.md](../decisions.md)).

## Finding 4: Important: Name the durable reservation record and stop `open()` from finishing it
Recommendation: no action
Was: 2-ber7.4
Now: withdrawn

Reservation now names `lor_topic_writer.admission`, distinguishes settled from reserved members, and forbids `open`, `reconcile`, reversal, capture, and `resumePublication` from finishing a pending extension ([decisions.md](../decisions.md)).

## Finding 5: Critical: Interim refusal after lor-prmg misses non-topics/ reads and Notes fallback in existing serving
Recommendation: no action
Was: 2-ber7.5
Now: withdrawn

Rollout now puts interim gates in `pageServing.ts`, `client.ts`, `notes.ts`, `lor-topic.ts`, and the scheduled command, including Notes fallback, and lor-prmg owns proving `readPage`, `getNotes`, `lor-topic`, and `backup-postgres.sh` ([decisions.md](../decisions.md), [lor-prmg](../../items/lor-prmg/item.md)).

## Finding 6: Critical: Cold-start single-fault proof conflicts with "independently checkable membership evidence" and leaves the damaged-inventory boundary undefined
Recommendation: no action
Was: 2-ber7.6
Now: withdrawn

Proof now places `control.admission_digest` over the canonical admission row, states the single-fault SQL boundary versus jointly replaced SQL plus missing Git, and names the damaged-inventory keep/withhold set including bound and digest rows ([decisions.md](../decisions.md)).

## Finding 7: Important: Existing operator recovery commands (rebuild, restoreGuards, removeGuards) break on extended installations and are omitted from lor-prmg
Recommendation: no action
Was: 2-ber7.7
Now: withdrawn

Proof and lor-prmg now require extended `rebuild`, `restoreGuards`, and inactive `removeGuards`, including Git-only rebuild limits and refusal during a pending operation ([decisions.md](../decisions.md), [lor-prmg](../../items/lor-prmg/item.md)).

## Finding 8: Important: Safe exit before publication lacks its cutoff boundary, post-exit format state, and replay rules
Recommendation: no action
Was: 2-ber7.8
Now: withdrawn

Cancellation is now allowed only before `allowPublication`, stays on format 3 with both exclusions, records the cancel so stale resume refuses, and forbids observers from calling `resumePublication` ([decisions.md](../decisions.md)).

## Finding 9: Important: lor-prmg does not verify InstalledTopicWriter file-session and file-import hooks on admitted notes before lor-y3j5 runs in parallel
Recommendation: no action
Was: 2-ber7.9
Now: withdrawn

lor-prmg now exercises `filesStatus`, `beginSession`, `endSession`, `reviewFile`, `importReviewed`, and `resolveFiles` on a nested addition, including an open original-topic session and a separate unpublished draft, before the helper item starts ([lor-prmg](../../items/lor-prmg/item.md), [decisions.md](../decisions.md)).

## Finding 10: Critical: Format-3 SQL with format-2 disk has no accepted verifier state, so a healthy extended install cannot prove inventory
Recommendation: fix now

Outcome requires a neighboring page left in SQL to keep working ([mission.md](../mission.md)). Success criterion 3 requires removing one marker or setting, restarting cold, and keeping drafts without exposing stale copies. Dispatch serves unselected siblings from SQL only when inventory is verified; otherwise it withholds every possible member ([decisions.md](../decisions.md)). Proof moves SQL `control.format` to 3 on first reservation, adds `control.admission_digest`, and retains format 2 on disk for the marker and file state. It also says the extra table, field, and control format must agree, and to serve the resulting format 3 installation normally.

Every current verifier treats that pair as damage:

- `discover` refuses unless topic `control.format === 2` ([src/server/memory/pageServing.ts](../../../src/server/memory/pageServing.ts)).
- Scheduled capture refuses unless `c?.format === 2` ([scripts/backup-postgres.ts](../../../scripts/backup-postgres.ts)).
- `verifyHistory` requires `control.format === 2` and `marker.format === control.format` ([scripts/page-backup-history.ts](../../../scripts/page-backup-history.ts)).
- `TOPIC_GUARDS` creates `CHECK (format = 2)`, and `restoreGuards` requires `c?.format === 2` ([scripts/page-writer-core.ts](../../../scripts/page-writer-core.ts)).

A healthy format-3 reservation therefore cannot pass membership discovery. Inventory is never verified, so lor-quzl's damaged-inventory rule hides unselected nested SQL pages such as `notes/walks/harbor`. Offline restore of `lor-page-backup-2` cannot accept a capture whose SQL format 3 is supposed to disagree with marker format 2. An implementer can also read "the extra table, field and control format must agree" as requiring SQL and disk numbers to match, which contradicts "retain format 2 on disk."

Record one accepted tuple in [decisions.md](../decisions.md) and in the membership-discovery helper lor-prmg publishes: SQL `format = 3` with agreeing `admission` row and `admission_digest`; marker and file state remain format 2 with the authored subtree; that pair is verified inventory, not damage. Replace the `CHECK (format = 2)` DDL so the format-3 update can commit. `verifyHistory` and `backup-postgres` accept that pair for `lor-page-backup-2`. Disagreement of SQL identity, member rows, or `admission_digest` remains damage. Point lor-prmg, lor-quzl, and lor-7c95 at that helper before they fan out.
