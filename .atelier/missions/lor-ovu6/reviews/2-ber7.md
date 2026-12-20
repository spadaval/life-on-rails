---
schema: atelier.review
schema_version: 3
round: 2
commit: 0ef97e2a8f0b5f8a5ac500365c812ff665e78326
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A5c27b58d-0dbb-4c5c-a98e-73c0d6bfd4c4
model: null
verdict: null
created_at: 2026-12-20T08:50:34.012Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

## Finding 1: Important: Name the Git admission transition so frozen membership stays the default
Recommendation: fix now
Was: 1-7m8d.1
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 2: Important: Specify serving scope, `owns()`, and the fail-closed set for non-`topics/` members
Recommendation: fix now
Was: 1-7m8d.2
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 3: Important: Publish one path function for authored working files and Git blobs
Recommendation: fix now
Was: 1-7m8d.3
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 4: Important: Name the durable reservation record and stop `open()` from finishing it
Recommendation: fix now
Was: 1-7m8d.4
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 5: Critical: Interim refusal after lor-prmg misses non-topics/ reads and Notes fallback in existing serving
Recommendation: fix now
Was: 1-qy27.1
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 6: Critical: Cold-start single-fault proof conflicts with "independently checkable membership evidence" and leaves the damaged-inventory boundary undefined
Recommendation: fix now
Was: 1-qy27.2
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 7: Important: Existing operator recovery commands (rebuild, restoreGuards, removeGuards) break on extended installations and are omitted from lor-prmg
Recommendation: fix now
Was: 1-qy27.3
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 8: Important: Safe exit before publication lacks its cutoff boundary, post-exit format state, and replay rules
Recommendation: fix now
Was: 1-qy27.4
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 9: Important: lor-prmg does not verify InstalledTopicWriter file-session and file-import hooks on admitted notes before lor-y3j5 runs in parallel
Recommendation: fix now
Was: 1-qy27.5
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->
