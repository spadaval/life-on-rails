---
schema: atelier.review
schema_version: 3
round: 2
commit: c751c039300d53f1101de667f70de88f578ac349
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A129549e4-4fd7-40bb-9858-c5acb2e19fb4
model: null
verdict: null
created_at: 2026-12-20T05:50:31.758Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

## Finding 1: Critical: `adoptionJournal` mutates a pending journal during `inspect`, `activate`, and `rebuild`
Recommendation: fix now
Was: 1-3cp9.1
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 2: Critical: Guard verification omits `pg_trigger.tgattr`, allowing column-filtered `UPDATE OF` triggers to bypass protection
Recommendation: fix now
Was: 1-3cp9.2
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 3: Critical: `chain()` does not verify historical version retention across commits
Recommendation: fix now
Was: 1-3cp9.3
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 4: Important: `group()` uses database-collation `ORDER BY slug`, diverging from JS code-unit sort on non-C locales
Recommendation: fix now
Was: 1-3cp9.4
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 5: Important: `inspectForCapture()` requires active triggers unconditionally, breaking `filesStatus` and matched capture after inactive `removeGuards()`
Recommendation: fix now
Was: 1-3cp9.5
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 6: Important: `rebuild` / `rebind` accepts missing nested topic directories/files and retains stale source directory inodes
Recommendation: fix now
Was: 1-3cp9.6
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 7: Important: Scheduled backup refusal test omits valid dated settings and a positive control, so it does not prove the topic gate
Recommendation: fix now
Was: 1-3cp9.7
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 8: Important: `InstalledTopicWriter.reviewFile` returns stale pre-crash bytes while file installation is pending
Recommendation: fix now
Was: 1-3cp9.8
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->
