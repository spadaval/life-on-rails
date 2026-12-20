---
schema: atelier.review
schema_version: 3
round: 2
commit: a6998132da0e0763784aa86648c4dd09a43f06f4
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A806f3771-ca8a-45c6-b927-afe41e0de90e
model: null
verdict: approve
created_at: 2026-12-20T04:50:16.002Z
---

## Summary

Independently rechecked the `lor-pki9` mission plan at `a6998132da0e0763784aa86648c4dd09a43f06f4` (`mission.md`, `decisions.md`, `lor-zxxk`, `lor-jly1`, `lor-uwx6`, `lor-6h1r`, `lor-b29s`), including the round-1 findings (`1-iaxr.1`–`1-iaxr.5`, `1-rl6l.1`–`1-rl6l.3`) and the fixes in `86a38108c17217c977ee29bdfd3f82b11b5721d7` and `a6998132da0e0763784aa86648c4dd09a43f06f4`, cross-checked against the existing codebase (`scripts/{page-writer-core,dated-writer,dated-files,dated-pages,dated-backup,backup-postgres,lor-journal,ui-dev,ui-server}.*`, `src/server/{env,memory/client,memory/datedServing}.ts`, `.claude/skills/verify-lor/verify.mjs`, `.env.example`). Did not read any other round-2 review. Plan-only static review: no builds, database, services, or network were used. All eight round-1 findings are resolved consistently across the item seams, and no new material objections were found.

## Finding 1: Important: Post-reversal settings contract is unspecified across serving (`lor-jly1`), scheduled backup (`lor-uwx6`), and the shared env file
Recommendation: fix now
Was: 1-iaxr.1
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`decisions.md#settings-after-a-switch` now pins the full topic control × settings matrix for both the page service and scheduled backup using one shared env file (`LOR_TOPIC_MODE=off` with matching repo/prefix after reversal; all-unset on inactive control serves SQL topics while refusing backup; invalid/damaged combinations refuse), plus rebinding both active and inactive controls on verified restored copies. Aligned in `lor-jly1`, `lor-uwx6`, and `lor-b29s`.

## Finding 2: Important: Adoption-time journal verification vs single-group outage isolation and shared-checkout disconnects are underspecified
Recommendation: fix now
Was: 1-iaxr.2
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`decisions.md#installation-and-serving-boundaries` and `lor-zxxk` restrict journal identity verification to adoption (`inspect`/`activate`) while keeping post-activation exact operations independent per group (with cross-marker-absent reopen checks). Single-marker relocation and restoration in one shared checkout are specified for one-sided and dual outages across `decisions.md`, `lor-jly1`, and `lor-b29s`, matching `PageWriter.location()`/`marker()`.

## Finding 3: Important: Topic file-conflict recovery (`files-status` / `resolve-files`) and guard-repair commands are missing from `lor-zxxk`
Recommendation: fix now
Was: 1-iaxr.3
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`decisions.md#recovery-and-intermediate-releases` and `lor-zxxk` now require pinned `files-status`, `resolve-files` after a post-publication race (including change-between-inspect-and-resolve checks), `rebuild`, `restore-guards`, and inactive-only `remove-guards` preserving the inactive control; `lor-b29s` exercises file recovery after a racing save.

## Finding 4: Important: Git exclusion / local path protection contract is ambiguous at the `lor-zxxk` / `lor-uwx6` seam and missing from `lor-uwx6`'s restore checks
Recommendation: fix now
Was: 1-iaxr.4
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`decisions.md#installation-and-serving-boundaries` defines the exact invariant (literal anchored `/<topic prefix>/topics/` in `.git/info/exclude`, validated with system/global/inherited Git overrides disabled, empty index subtree, effective ignore for directory and destinations) and enforcement points (adoption, open, reconciliation, import, publication, backup, restore). `lor-zxxk`, `lor-uwx6`, and `lor-b29s` align on installing, verifying, and testing missing protection before writing restored destinations.

## Finding 5: Important: Test and dev launchers are not updated in `lor-jly1` to clear `LOR_TOPIC_*`, risking live vault leakage into test runs
Recommendation: fix now
Was: 1-iaxr.5
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`lor-jly1` scope and Done-when lines now explicitly clear all three `LOR_TOPIC_*` variables beside `LOR_DATED_*` in `scripts/ui-dev.sh`, `scripts/ui-server.sh`, and `.claude/skills/verify-lor/verify.mjs`, add blank entries to `.env.example`, and verify isolation with sentinels.

## Finding 6: Important: Pin one vault Git directory, two refs and two file prefixes
Recommendation: fix now
Was: 1-rl6l.1
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`mission.md`, `decisions.md#installation-and-serving-boundaries`, and `lor-zxxk` pin one canonical checkout and real Git directory shared with the verified active journal, refuse another repository, nested Git directories, overlapping prefixes, or trial markers/schemas, preserve the dated ref/branch/index, and pin both the working path and topic manifest Git body path to `<topic prefix>/<slug>.md`.

## Finding 7: Important: Refuse the current backup as soon as topic control exists
Recommendation: fix now
Was: 1-rl6l.2
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`decisions.md#recovery-and-intermediate-releases` and `lor-zxxk` add interim refusals blocking stale production reads on the normal app path and making the scheduled backup entry point refuse production or trial topic schemas under `(190027, 1)` then `(190027, 2)` without rotation or dated-only success. `lor-uwx6` replaces the production refusal with matched capture while keeping trial refusal.

## Finding 8: Important: The operator confirms the complete eligible set, not a subset
Recommendation: fix now
Was: 1-rl6l.3
Response: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
Now: fixed

`mission.md` Outcome, `decisions.md#installation-and-serving-boundaries`, `lor-zxxk`, and `lor-b29s` now state explicitly that the operator confirms the complete inspected eligible inventory and that a subset must refuse.
