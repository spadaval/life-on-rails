---
schema: atelier.review
schema_version: 3
round: 1
commit: ec8f99ac1a7a095eaedd6cfbd4495add73fb2d24
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A8fe73ebb-b62b-4e63-8e35-74c27b84c147
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-04T05:58:03.739545709Z
---

## Summary

Complexity is high. Timer writes, undo, attribution rules, and the migration share a data contract with existing rows.

Value is high. The reset needs direct time commitments and weekly hours, and removes four retired features.

Merge risk is high. An ordinary delete followed by Undo can lose previously confirmed time.

I checked the migration, timer and rule writers, weekly aggregation, jobs, API, CLI, and web changes against the item. All 256 unit tests and 158 database tests passed. The worktree built and typecheck passed with the generated route tree. Typecheck before route generation hit the known fresh-checkout issue lor-iurl. I did not repeat the browser flows or access the live database. I reproduced both findings on life_on_rails_test in a transaction that was rolled back.

## Finding 1: Important: Undo loses a block confirmed before the migration

Recommendation: fix now

At src/server/attribution/blocks.ts:323 the delete snapshot saves the commitment, including its historical proposal_id, but omits its proposal. Deleting the block cascades to the proposal. Undo then tries to insert the commitment at line 377. I seeded a manual block with an accepted proposal and its time_spent commitment, called deleteBlock and then undoBlockChange, and got PostgreSQL 23503 on commitment_proposal_id_proposal_id_fk. The delete has already succeeded when the owner clicks Undo, so the block and its counted hours stay gone. Preserve the linked historical rows through delete and undo and test the pre-migration case.

## Finding 2: Important: Replacing an app or place rule leaves existing blocks labelled with the old intent

Recommendation: fix now

At src/server/attribution/fill.ts:182 a non-null intent with a null rule_id is treated as an owner label. Replacing the rule in src/server/places.ts:112 deletes the original rule, and the new foreign key sets rule_id to null before relabelling runs. I created a ten-minute phone session under app rule A, then called addRule for the same package with intent B. The existing block still had intent A and a null rule_id. The same delete-and-insert path handles place rules. Preserve the distinction between a replaced rule's guess and an owner label so existing guesses follow the replacement and explicit owner choices survive. Cover both behaviours with database tests.
