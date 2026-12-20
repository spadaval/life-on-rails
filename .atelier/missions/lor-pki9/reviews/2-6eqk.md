---
schema: atelier.review
schema_version: 3
round: 2
commit: 7737f5a26c8634af40d0dcf9136885cc2254be50
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aafd9ee59-a86b-4dee-aed9-a4d24ba1cfa0
model: null
verdict: null
created_at: 2026-12-20T04:51:09.061Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

## Finding 1: Important: Post-reversal settings contract is unspecified across serving (`lor-jly1`), scheduled backup (`lor-uwx6`), and the shared env file
Recommendation: fix now
Was: 2-ciw1.1
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 2: Important: Adoption-time journal verification vs single-group outage isolation and shared-checkout disconnects are underspecified
Recommendation: fix now
Was: 2-ciw1.2
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 3: Important: Topic file-conflict recovery (`files-status` / `resolve-files`) and guard-repair commands are missing from `lor-zxxk`
Recommendation: fix now
Was: 2-ciw1.3
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 4: Important: Git exclusion / local path protection contract is ambiguous at the `lor-zxxk` / `lor-uwx6` seam and missing from `lor-uwx6`'s restore checks
Recommendation: fix now
Was: 2-ciw1.4
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 5: Important: Test and dev launchers are not updated in `lor-jly1` to clear `LOR_TOPIC_*`, risking live vault leakage into test runs
Recommendation: fix now
Was: 2-ciw1.5
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 6: Important: Pin one vault Git directory, two refs and two file prefixes
Recommendation: fix now
Was: 2-ciw1.6
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 7: Important: Refuse the current backup as soon as topic control exists
Recommendation: fix now
Was: 2-ciw1.7
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 8: Important: The operator confirms the complete eligible set, not a subset
Recommendation: fix now
Was: 2-ciw1.8
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->
