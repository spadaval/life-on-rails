---
schema: atelier.review
schema_version: 3
round: 2
commit: 3bf3fe1d49f1ae00f8393ce4c4e1ad7a9469dad1
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aa016d2a6-dea0-4f0f-81b5-9b4907c3d502
model: null
verdict: null
created_at: 2026-12-20T02:43:01.202Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

## Finding 1: Critical: Notes outage fallback and focus refresh fail when both groups are registered, breaking dated-outage and draft preservation
Recommendation: fix now
Was: 1-du5q.1
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 2: Critical: `client.ts` read/create routing cannot isolate single-group reads or handle non-dated creates through one registration
Recommendation: fix now
Was: 1-du5q.2
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 3: Important: Mixed-read lock-then-reconcile ordering risks AB-BA deadlock, and `PageWriter.guards` currently skips topic triggers
Recommendation: fix now
Was: 1-du5q.3
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 4: Important: `lor-6a6z` leaves incompatible subject bindings, `"on both sides"`, and server launcher coverage ambiguous against existing code
Recommendation: fix now
Was: 1-du5q.4
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 5: Important: Make a real mixed read encounter both pending saves
Recommendation: fix now
Was: 1-mu2s.1
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 6: Important: Exercise a dirty topic editor through a focus refresh
Recommendation: fix now
Was: 1-mu2s.2
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 7: Important: Verify receipts and journal protection on the restored copy
Recommendation: fix now
Was: 1-mu2s.3
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 8: Important: Distinguish selecting the agent page from trusting its contents
Recommendation: fix now
Was: 1-mu2s.4
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->
