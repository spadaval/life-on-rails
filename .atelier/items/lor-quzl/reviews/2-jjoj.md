---
schema: atelier.review
schema_version: 3
round: 2
commit: 9ced3e05e3a937a8fa8fbd9647bbeac5a9da0c8c
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aefb77f05-594c-4ec8-b4c2-3cf4a92c3969
model: null
verdict: null
created_at: 2026-12-20T14:21:49.482Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

## Finding 1: Important: Closing a superseded writer handle under the topic advisory lock deadlocks competing saves across format 2 to 3
Recommendation: fix now
Was: 1-tm55.1
Response: fixed in 27ccccb064713b8a14c017703c0eacddf2fc4c40
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 2: Important: Synchronous `owns` (`pageWriter`) contradicts `select`/`readScoped` on cold and damaged format 2 installations
Recommendation: fix now
Was: 1-tm55.2
Response: fixed in 27ccccb064713b8a14c017703c0eacddf2fc4c40
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->
