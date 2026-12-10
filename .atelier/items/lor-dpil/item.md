---
schema: atelier.item
schema_version: 3
id: lor-dpil
title: 'Phase 0: Add MacBook Android build script (android/mac-build.sh) with boat fallback and update AGENTS.md'
status: in_review
mission: lor-gu0r
labels:
- android
- redesign
- phase-0
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Af152eac9-7f27-48b6-9e17-031f4c5af22d
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:43:42.414414790Z
---

## Goal

Implement Sumeet's 2026-12-05 direction ("Android builds should preferentially go to the Macbook host, try that first") cleanly in the repository: add `android/mac-build.sh` targeting `mac` (`supadava-m-546y.tail47515a.ts.net`, OpenJDK 21 + `/opt/homebrew/share/android-commandlinetools`) with automatic fallback to `android/boat-build.sh` when `mac` is unreachable, and update `AGENTS.md` to document the Mac-first, boat-fallback policy.

## Done when

- [x] `android/mac-build.sh <checkout-root> <out-dir> [gradle tasks...]` mirrors `android/boat-build.sh`'s interface and outputs (`outputs/apk/debug/app-debug.apk`, test reports, `homecore/` test results, `lab/`), builds on `mac` under a lock when `mac` answers SSH, and falls back cleanly to `android/boat-build.sh` when `mac` is unreachable.
- [x] `AGENTS.md` ("The phone app" and "Rules") is updated to state that Android builds preferentially run on `mac` via `android/mac-build.sh` with `boat` as fallback (never on this Linux host).
- [x] Running `android/mac-build.sh` from this checkout produces `app-debug.apk` and passes `testDebugUnitTest`, `testReleaseUnitTest`, and `:homecore:allTests` on `mac`.

## Scope

In: `android/mac-build.sh`, `AGENTS.md`.
Out: App or launcher Kotlin changes (`lor-gu38`–`lor-q5rj`).

## Report

Android builds now go to the Mac first: `android/mac-build.sh <checkout-root> <out-dir> [tasks]` builds on ssh host `mac` and puts the same files in `<out-dir>` as `boat-build.sh`. If `mac` does not answer SSH in 5 s it says so and runs `boat-build.sh` with the same arguments.

What it does on the Mac: copies `android/` (without `local.properties`) to `~/w/<checkout>-<hash>/android`, writes `local.properties`, and runs `./gradlew --console=plain <tasks>` with the Homebrew JDK and SDK. macOS has no `flock(1)`, so `python3` holds an `fcntl` lock on `/tmp/lor-build.lock` while the build runs as its child; the kernel drops the lock however the build ends, and the Gradle daemon does not inherit it. Each run's files live in one directory, `~/lor-run-<...>`, which the exit trap removes; the trap also kills the remote process group if the script is interrupted.

Tested from this checkout, on `mac`:

- `android/mac-build.sh "$PWD" /tmp/lor-dpil-test assembleDebug testDebugUnitTest testReleaseUnitTest :homecore:allTests`: BUILD SUCCESSFUL in 1m 50s. Fetched `app-debug.apk` (44 MB), `reports/tests`, `test-results` and `homecore/test-results`. Results: `testDebugUnitTest` 143 tests, `testReleaseUnitTest` 143, homecore `testAndroidHostTest` 240, `wasmJsNodeTest` 238; no failures, errors or skips.
- The default tasks (adds `:homecore:wasmJsBrowserDistribution`): BUILD SUCCESSFUL in 1m 22s, and `lab/` arrived with `index.html`, `homecore.js` and the wasm files.
- Fallback: with `LOR_MAC_HOST=nohost.invalid` it prints "does not answer SSH; building on boat instead" and execs `android/boat-build.sh <root> <out> <tasks>` (seen with `bash -x`; no boat build was run).
- Lock: with the lock held on the Mac for 45 s, a `help` build waited 44 s and then ran.
- Interrupt: SIGTERM while waiting for the lock, and SIGTERM and SIGINT during `assembleDebug --rerun-tasks`, each left no `run.sh` or Gradle client process and no `~/lor-run-*` directory on the Mac.

Choices a reviewer may question:

- A build that fails on the Mac is not retried on boat. Falling back there would hide a real failure behind a slower second build.
- There is no timeout on the Mac build (boat-build gives up after an hour). SSH keepalives end the run if the Mac drops off the network.
- `LOR_MAC_HOST` overrides the host; it is what made the fallback testable.

Not changed, outside this item's scope: the verify skill (`.claude/skills/verify-lor/verify.mjs`, `SKILL.md`, `references/features/launcher.md`) still calls `boat-build.sh` directly, so `AGENTS.md` still says of it "it builds on boat". Moving it to `mac-build.sh` is a one-line change that needs its own item.

### Responses

- 1-n4n9.1: fixed in 114ea3a7b2f7d49bd7bbaaafe8f1b0c61cfb2383
- 1-n4n9.2: fixed in 114ea3a7b2f7d49bd7bbaaafe8f1b0c61cfb2383
- 2-utgt.1: fixed in 2f923c36041327625bf0ae28e162087a712df747
- 2-utgt.2: fixed in 2f923c36041327625bf0ae28e162087a712df747
