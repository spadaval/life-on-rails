---
schema: atelier.review
schema_version: 3
round: 3
commit: 344c803916c1e09d670da5e2d75930d978fd74d5
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A07d87456-8736-4b83-85a2-d2e682b3207c
model: gpt-6.2-astra
verdict: conditional
created_at: 2026-12-04T06:07:50.521209383Z
---

## Summary

All 11 database tests in fill.test.ts and undo.test.ts passed. Historical Undo restores the proposal through the same validator Today uses. I traced each rule replacement through replaceRule under the block lock. The tests cover a month-old guess, recent guesses and an explicit owner choice. I checked deletion by reading the SQL and fill logic. I did not run the browser or full suites in this round.

## Finding 1: Important: Undo loses a block confirmed before the migration
Recommendation: fix now
Was: 2-kciv.1
Response: fixed in af3f40b9
Now: fixed

## Finding 2: Important: Replacing an app or place rule leaves existing blocks labelled with the old intent
Recommendation: fix now
Was: 2-kciv.2
Response: fixed in af3f40b9
Now: fixed

## Finding 3: Important: Rule edits can leave older blocks unlabelled even after a successful replacement
Recommendation: fix now
Was: 2-kciv.3
Response: fixed in af3f40b9
Now: fixed

## Finding 4: Important: Deleting a rule turns older guesses into permanent owner labels
Recommendation: fix now

At src/server/places.ts:121, deleteRule clears guesses only inside the 14-day relabel window. For a month-old phone or place block, deleting the rule then sets rule_id to NULL through the foreign key and leaves intent_id pointing to the deleted rule's target. A later fill covering that date preserves the obsolete label as an explicit owner choice at src/server/attribution/fill.ts:182. Before this round the delete cleared both fields regardless of age.

On deletion, remove the time predicate from the UPDATE at line 121 so every uncommitted guess from that rule loses both fields. Keep the existing transaction and bounded fill. Add a database assertion that deleting the rule clears a month-old guess while preserving an explicit owner choice.
