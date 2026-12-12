---
schema: atelier.review
schema_version: 3
round: 2
commit: 55f5b6c431b496f856d9ab8edaa2bada284687c7
reviewers:
- thread:delegated-task:command%3Amcp%3Adbe76f62-897c-4735-a716-af3a34ece245%3Adelegate-task%3Ac687b7fc-4bab-46a3-a7ae-51ad75227199
model: gpt-6.1-sol
verdict: approve
created_at: 2026-12-12T20:00:58.107839220Z
---

## Summary

Checked the changes from `938704665c3e5f87628ca55ddd3d88df4629afb9` to `55f5b6c431b496f856d9ab8edaa2bada284687c7`, concentrating on carried finding `1-6hn4.1`: snapshot creation for stop, delete, relabel and uncommit; exclusion validation during Undo; server-function schema preservation; and the two new database regressions. The first round's scope and size judgments stand.

Independent checks passed: `pnpm test:db` (206 tests), `pnpm test` (286 tests), `pnpm typecheck`, and `git diff --check` for the reviewed range. Reran `/tmp/lor-verify/life-on-rails-lor-1jxb/review-stale/reproduce.mts`: both original stale Undos now refuse, restore zero counted seconds, and preserve the later exclusion. The new multi-piece regression proves that one stale piece rolls back the whole Undo, while the untouched piece remains independently undoable.

An additional database check passed through JSON serialization and `blockSnapshotSchema`: an exclusion predating the action remains after a successful Undo; a later adjacent exclusion also remains and does not prevent Undo; and a snapshot missing `exclusions_seen` refuses with the reload message without restoring a block. Exclusion creation and release share the block lock with snapshot creation and Undo, and the application has no in-place exclusion update path, so comparing the overlapping IDs detects the relevant intervening changes.

No new findings. This round changed no screen or Android code; I did not repeat the first round's browser or device assessment or assess live inference accuracy.

## Finding 1: Critical: Stale exclusion Undo can restore time over later corrections
Recommendation: fix now
Was: 1-6hn4.1
Response: fixed in fd5e8b625174b95e3bdcf85872ac0406e5b09c7e
Now: fixed

The snapshot now records every exclusion overlapping the time it would restore, after the change and under the block lock. Undo checks that the set remains identical before restoring a piece or removing its exclusions. Both reported stale sequences refuse, the multi-piece transaction remains all or none, and pre-existing exclusions are preserved. The second Done when line holds for the previously failing cases.
