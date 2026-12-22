---
schema: atelier.review
schema_version: 3
round: 2
commit: 400784630e5bba310a71346773167dd7b8d42ba2
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A7374bf61-71d2-4a03-a58a-0fa4393ac6fa
model: null
verdict: approve
created_at: 2026-12-22T16:09:46.394Z
---

## Summary

Independently reviewed round 2 of `lor-c62r` at `400784630e5bba310a71346773167dd7b8d42ba2` across `main...400784630e5bba310a71346773167dd7b8d42ba2`, including the follow-up commit `cbb05c80` after [1-bjyw.md](1-bjyw.md) and the merged documentation result against `main` (`0ecc3449`), checked against [item.md](../item.md), [lor-3k3v](../../lor-3k3v/item.md), and [decisions.md](../../../missions/lor-6dc7/decisions.md#decisions).

### What was checked

- **Follow-up after round 1 (`cbb05c80`):**
  - Inspected [AssistantView.kt](../../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/lor/AssistantView.kt#L642-L660): `"Start over, keep words"` and `"Keep checking"` now sit in a `FlowRow` matching `QueuePane` and `WorkCard`, addressing round 1 Finding 1.
  - Inspected [LorClient.kt](../../../../android/app/src/main/java/com/spadaval/lor/net/LorClient.kt#L56-L73), [LorApp.kt](../../../../android/app/src/main/java/com/spadaval/lor/LorApp.kt#L69-L85), [ServerSettings.kt](../../../../android/app/src/main/java/com/spadaval/lor/net/ServerSettings.kt#L35-L51), and [AssistantSubmissionTest.kt](../../../../android/app/src/test/java/com/spadaval/lor/net/AssistantSubmissionTest.kt#L22-L32): `LorClient.assistantEndpoint()` routes through `deviceAddress("/device/assistant")` so invalid address or partial token configuration throws `LorFailure(ServiceState.Unconfigured, ..., said = ...)` identically before the first tap and on the wire, addressing round 1 Finding 3. Confirmed that during Check (`existing != null`), a bad address still maps to `ORIGINAL_SERVER` in `AssistantWrites.sendMessage()` and never sends.
- **Full wire contract, transport, controller, and UI review:**
  - Verified [AssistantSubmission.kt](../../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/lor/AssistantSubmission.kt) against [assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts), [assistantHttp.ts](../../../../src/server/assistantHttp.ts), and [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json): strict nested `version: 1` `app` payloads with explicit `reply_to` (UUID or `null`), lowercase canonical UUID rules (versions 1–8 including UUIDv8 observations, nil/max), exact 25-character ECMAScript `String.prototype.trim` parity verified exhaustively across all 65,536 BMP code units via Node, UTF-16 1–16,000 length and NUL/unpaired-surrogate checks, strict JSON parsing with flat-object colon-count duplicate-key rejection, and refusal rejection on `CHECK`.
  - Verified [LorClient.kt](../../../../android/app/src/main/java/com/spadaval/lor/net/LorClient.kt) checks `expectedEndpoint` before opening a connection, disables redirects, reads `409` bodies only for versioned submissions, requires exact HTTP status agreement (`200` accepted, `202` uncertain, `409` conflict/refused), and treats all other statuses, generic replies, and errors as uncertain.
  - Verified [AssistantWrites.kt](../../../../android/app/src/main/java/com/spadaval/lor/lor/AssistantWrites.kt), [PanelBuild.kt](../../../../android/app/src/main/java/com/spadaval/lor/agent/PanelBuild.kt#L104-L113), [LorReads.kt](../../../../android/app/src/main/java/com/spadaval/lor/net/LorReads.kt), [ServiceState.kt](../../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/agent/ServiceState.kt#L70-L78), and [DayApp.kt](../../../../android/app/src/main/java/com/spadaval/lor/DayApp.kt): process-scoped state survives reopen/tab switches/folds and failed refreshes (`PageGate.Stale`) with no on-disk queue and no automatic submit; `pending === operation && revision == operation.revision` blocks late responses even after editing away and back to identical text/quote; only a matching original `SUBMIT` preflight refusal (`assistant-unavailable`, or `quote-missing` when `replyTo != null`) clears `pending`; evicted quotes keep Check usable (`Reply to an earlier message`) while blocking fresh sends after `Start over` (`Quote no longer visible`); work actions, `Mark read`, Quick Capture, web runtime code, and manifest stay untouched.
  - Verified unit and controller test coverage in [AssistantSubmissionsTest.kt](../../../../android/app/src/test/java/com/spadaval/lor/lor/AssistantSubmissionsTest.kt), [AssistantWritesTest.kt](../../../../android/app/src/test/java/com/spadaval/lor/lor/AssistantWritesTest.kt), [AssistantSubmissionTest.kt](../../../../android/app/src/test/java/com/spadaval/lor/net/AssistantSubmissionTest.kt), [AssistantSubmissionTest.kt](../../../../android/homecore/src/commonTest/kotlin/com/spadaval/lor/lor/AssistantSubmissionTest.kt), and [assistantSubmission.test.ts](../../../../tests/shared/assistantSubmission.test.ts).
- **Combined merge result with `main` (`0ecc3449`):**
  - Ran `git merge-tree --write-tree --messages main 400784630e5bba310a71346773167dd7b8d42ba2`: exited `0` with clean auto-merge of [assistant-submissions.md](../../../../docs/assistant-submissions.md). Inspected the full combined document and the `docs/` diff on `main`. The stale `"No client UI switches to it in this item."` line is replaced cleanly by `0ecc3449`, with one non-blocking overview omission noted below.
- **Commands run:**
  - `pnpm typecheck` — passed (`tsc --noEmit`).
  - `pnpm test tests/shared/assistantSubmission.test.ts tests/assistant.test.ts` — passed (2 test files, 85 tests).
  - `git diff --check main...400784630e5bba310a71346773167dd7b8d42ba2` — clean; confirmed only [item.md](../item.md) changed between `cbb05c80` and `400784630e5b`, and cited commits (`cbb05c80`, `0ecc3449`, `fac251f2`, `b6d759c6`) resolve cleanly.

### What was not checked

- Gradle builds (`:app:assembleDebug`, `:app:assembleNoteRehearsal`), Android/homecore JVM and Wasm tests, release manifest verification, and the API 35 emulator trials were handled separately by the lead and not re-run in this review environment; their claims in [item.md](../item.md#report) were cross-checked against the committed source, tests, and reproduction steps in [assistant-submissions.md](../../../../docs/assistant-submissions.md#focused-checks-and-disposable-trial).

## Finding 1: Useful: Combined protocol overview still names only web composers after merging with main

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in 0e97df17. The protocol overview and product specification both include Android.

When `lor-c62r` merges cleanly with `main` (`0ecc3449`), lines 14–15 of [assistant-submissions.md](../../../../docs/assistant-submissions.md#L11-L15) read `"The three production web composers use this contract. Legacy endpoints remain available for earlier clients."` (and line 75 still says `"Kotlin must apply the same strict rules."`; [v2-product-engineering-spec.md](../../../../docs/v2-product-engineering-spec.md#L518) on `main` also lists only `"Today, Search and the web Assistant inbox"`). Because `## Android inbox` sits later in the same document and the old `"No client UI switches to it"` contradiction is gone, this does not block merging `lor-c62r`; updating the overview sentence and product spec to include the Android Assistant inbox can be folded into [lor-08go](../../lor-08go/item.md) or a small follow-up doc edit.
