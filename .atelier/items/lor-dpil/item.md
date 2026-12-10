---
schema: atelier.item
schema_version: 3
id: lor-dpil
title: 'Phase 0: Add MacBook Android build script (android/mac-build.sh) with boat fallback and update AGENTS.md'
status: building
mission: lor-gu0r
labels:
- android
- redesign
- phase-0
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Af152eac9-7f27-48b6-9e17-031f4c5af22d
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:43:42.414414790Z
---

## Goal

Implement Sumeet's 2026-12-05 direction ("Android builds should preferentially go to the Macbook host, try that first") cleanly in the repository: add `android/mac-build.sh` targeting `mac` (`supadava-m-546y.tail47515a.ts.net`, OpenJDK 21 + `/opt/homebrew/share/android-commandlinetools`) with automatic fallback to `android/boat-build.sh` when `mac` is unreachable, and update `AGENTS.md` to document the Mac-first, boat-fallback policy.

## Done when

- [ ] `android/mac-build.sh <checkout-root> <out-dir> [gradle tasks...]` mirrors `android/boat-build.sh`'s interface and outputs (`outputs/apk/debug/app-debug.apk`, test reports, `homecore/` test results, `lab/`), builds on `mac` under a lock when `mac` answers SSH, and falls back cleanly to `android/boat-build.sh` when `mac` is unreachable.
- [ ] `AGENTS.md` ("The phone app" and "Rules") is updated to state that Android builds preferentially run on `mac` via `android/mac-build.sh` with `boat` as fallback (never on this Linux host).
- [ ] Running `android/mac-build.sh` from this checkout produces `app-debug.apk` and passes `testDebugUnitTest`, `testReleaseUnitTest`, and `:homecore:allTests` on `mac`.

## Scope

In: `android/mac-build.sh`, `AGENTS.md`.
Out: App or launcher Kotlin changes (`lor-gu38`–`lor-q5rj`).
