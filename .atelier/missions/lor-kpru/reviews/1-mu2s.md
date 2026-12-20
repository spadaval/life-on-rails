---
schema: atelier.review
schema_version: 3
round: 1
commit: 905a0d65e2ab8e12ade8efb0a37bada6f83ca475
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A15923db4-0725-4846-a33e-e9fb46baf291
model: null
verdict: changes
created_at: 2026-12-20T02:31:32.015Z
---

## Summary

The single transaction and fixed lock order address the stale read. Keep
the two trials separate. The plan needs stronger evidence at the first
mixed read, in the mounted editor and on the recovered copy.

- **Complexity: high.** Two Git histories share a SQL transaction, while
  file installation can survive its rollback.
- **Value: high.** The operator needs to see both accepted edits and be
  able to return topics to SQL without interrupting the journal.
- **Risk of merging it: high.** Shared read routing can silently serve
  stale text or lose a draft even if activation stays confined to tests.

I compared the mission, decisions and three items at Atelier's pinned
revision with 0a2ac04d. The plan files match. I traced the publisher,
Notes, backup, archive and context paths and their existing tests. This
was a repository-only plan review. I ran no builds or database trials.
I did not read the other round-one review before my verdict.

## Finding 1: Important: Make a real mixed read encounter both pending saves
Recommendation: fix now

lor-jryt lines 37–40 test pending publications. lor-u1zs lines 30–34
exercise the clients. Both can pass separately if startup repairs the
rows before Notes runs. In scripts/page-writer-core.ts:545–548,562–564,636–638
both open and status reconcile. Even a client that bypasses the mixed
transaction could then return the right rows. That misses the operator's
lost-reply demonstration in the Outcome.

Bind the clients first. Interrupt both saves after publication in each
order, confirm both SQL projections still lag, then make getNotes the
first gated call. Check both new head versions in that response. In a
coordinator test, fail the second repair and check that neither SQL
projection advanced before any scoped fallback or recovery. Keep the
lock order fixed in both cases.

## Finding 2: Important: Exercise a dirty topic editor through a focus refresh
Recommendation: fix now

lor-u1zs lines 30–34 require a mounted dated draft only. A topic save
can refuse correctly and still lose the typed text on focus. Notes
invalidates the route on focus and only retains a mounted day or week
(src/routes/notes.tsx:54–59,198–206). The fallback throws when its
ordinary list includes an enrolled topic (src/server/memory/notes.ts:20–30).
A successful API test or a mounted week cannot detect that loss.

Include a dirty enrolled topic in the two-writer UI exercise. Disconnect
each repository in turn, focus the window and check the exact CodeMirror
text after refresh and any refused save. Verify the draft reaches the
history once, retrying after reconnection if needed. Reuse the check in
tests/topic-client.browser.mjs:102–136.

## Finding 3: Important: Verify receipts and journal protection on the restored copy
Recommendation: fix now

lor-u1zs lines 35–41 capture receipts and a draft, compare page history
and check the repositories. A restored page can match exactly while an
append retry duplicates it or an old SQL client can write through a
missing guard. Receipts live in the Git manifest and enforcement lives
in SQL triggers (scripts/page-writer-core.ts:96–132,655–660). A new
successful save proves neither protection.

On the isolated restore, retry an identified request from each group
and require the original receipt with no new version. Carry a saved
draft through topic reversal. Compare its bytes and session, check that
an unregistered SQL write to a date still refuses, then save a different
date normally. Adapt tests/dated-writer/backup-postgres.test.ts:199–212.

## Finding 4: Important: Distinguish selecting the agent page from trusting its contents
Recommendation: fix now

lor-6a6z lines 31–35 use competing text in an ordinary note to support
“No file can replace the approved role.” That case tests selection only.
In a disposable target, applyArchive accepts a body edit to the existing
pages/agent.md with an unchanged manifest (scripts/page-archive.ts:325–348).
The digest reads the resulting body when flagged, and task context reads
it by slug (src/server/memory/context.ts:48–54, src/server/graph.ts:323–324).
The same role can therefore supply different guidance.

Pin the approved fictional body and digest membership for the successful
restore. Include a changed agent body in a separate isolated case and
record what the readers would load. Identify the approval needed before
adoption. Keep launchers stubbed and leave product behavior unchanged.
