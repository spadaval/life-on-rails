---
schema: atelier.review
schema_version: 3
round: 2
commit: 495ea786138e57afc803b650061cb0f4c413b7eb
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A54f36512-a47c-46a1-b517-3cbd5960e1d7
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-04T06:03:08.894795821Z
---

## Summary

All 11 tests passed in `pnpm test:db tests/db/undo.test.ts tests/db/fill.test.ts`. I checked the round-two diff, exercised the Undo input schema, and traced the other app and place rule replacement paths. I did not run the browser or repeat the full suite.

## Finding 1: Important: Undo loses a block confirmed before the migration
Recommendation: fix now
Was: 1-1qib.1
Response: fixed in a26c0d4a
Now: kept

The database helper restores the historical proposal if it receives it. Today's Undo button calls `undoBlockFn` at src/routes/index.tsx:156. I passed a snapshot containing a proposal through its Zod schema at src/server/functions/today.ts:128. The parsed keys were only block, commitments, links and after. Restoring the commitment still references a proposal deleted with the block, so Undo fails its foreign key check. Preserve proposals through the validator and exercise the validated snapshot in the historical delete-and-undo test.

## Finding 2: Important: Replacing an app or place rule leaves existing blocks labelled with the old intent
Recommendation: fix now
Was: 1-1qib.2
Response: fixed in a26c0d4a
Now: kept

The new test proves replacement via addRule. Two other owner actions still delete the old rule before preserving which labels were guesses. Updating a named place with an intent does this at src/server/places.ts:65. Choosing “remember” on a phone or place block does it at src/server/attribution/blocks.ts:209 and :216. The foreign key clears rule_id on other blocks and leaves their old intent. syncDerived then preserves that intent as an explicit owner choice at src/server/attribution/fill.ts:182. Cover replacement through those entry points with another guessed block and an owner-labelled block.

## Finding 3: Important: Rule edits can leave older blocks unlabelled even after a successful replacement
Recommendation: fix now

The UPDATE at src/server/places.ts:120 clears intent_id and rule_id on every uncommitted guess made by the replaced app rule, regardless of age. The place branch does the same at line 128. relabel at line 17 rebuilds only a bounded window starting 14 days ago. Replacing a rule used by a month-old block therefore erases its label without applying the replacement. The block updates also run before lockBlocks and commit separately from syncFill, so even recent guesses remain cleared if relabelling fails. Preserve a valid label for older guesses and perform the rule change and dependent block updates under the block lock in one transaction. Check a replacement against both a recent block and a month-old one.
