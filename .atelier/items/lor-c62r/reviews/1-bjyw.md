---
schema: atelier.review
schema_version: 3
round: 1
commit: a6f8e91235715e1614b7c5bcfe578d479c5b93bc
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A4b76f11f-952d-4423-8d1d-d2ab56fcbd95
model: null
verdict: approve
created_at: 2026-12-22T15:46:35.078Z
---

## Summary

Reviewed round 1 of `lor-c62r` at `a6f8e91235715e1614b7c5bcfe578d479c5b93bc` across `main...a6f8e91235715e1614b7c5bcfe578d479c5b93bc`, checking the implementation, tests, shared fixtures, and documentation against the Goal, Ready-for-review checklist, and Scope in [item.md](../item.md), the server contract in [lor-3k3v](../lor-3k3v/item.md), and [decisions.md](../../../missions/lor-6dc7/decisions.md#decisions).

### Size

- **Complexity:** medium — adds a shared Kotlin V1 wire model/parser, strict HTTP result handling, and a process-scoped pending-submission state machine across `homecore` and `app`, with no new persistence layer, service, or manifest changes.
- **Value:** high — delivers the phone half of the mission outcome so a lost response in the Android Assistant inbox can be checked without sending a second message.
- **Risk of merging it:** medium — switches the Android inbox composer from legacy `send` to versioned `submission-submit` / `submission-check`, so a contract mismatch or stale-response bug would reach users, though strict parsing and controller guards default every ambiguous outcome to read-only uncertainty rather than automatic retry.

The value outweighs the complexity and risk; no smaller change achieves the required composer, quote-eviction, and contract guarantees.

### What was checked

- **Wire contract and server parity:** Inspected [AssistantSubmission.kt](../../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/lor/AssistantSubmission.kt), [assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts), [assistantHttp.ts](../../../../src/server/assistantHttp.ts), [submission.ts](../../../../src/server/channel/submission.ts), and [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json). Verified via Node against the installed Zod and ECMAScript runtime that `submissionUuid` matches `z.string().uuid().regex(/^[0-9a-f-]+$/)` (versions 1–8, variants `89ab`, nil/max UUIDs, lowercase only), `trimSubmissionText` matches the exact 25 ECMAScript `String.prototype.trim` whitespace code units, and `submissionTextProblem` enforces 1–16,000 UTF-16 code units while rejecting NUL and unpaired surrogates. Confirmed `SubmissionResult.parse` rejects duplicate keys (including Unicode-escaped keys) via exact colon count on the flat V1 schema, rejects trailing bytes or single-quoted JSON via strict `kotlinx.serialization.json.Json`, and refuses `refused` outcomes on `CHECK`.
- **Transport boundary:** Inspected [LorClient.kt](../../../../android/app/src/main/java/com/spadaval/lor/net/LorClient.kt) and [ServerSettings.kt](../../../../android/app/src/main/java/com/spadaval/lor/net/ServerSettings.kt). Confirmed `assistantSubmission` checks `expectedEndpoint` before opening a connection, disables redirects (`instanceFollowRedirects = false`), reads 409 bodies only for versioned submissions, enforces exact HTTP status agreement (`200` accepted, `202` uncertain, `409` conflict/refused), and treats all other statuses, generic replies, and transport failures as uncertain.
- **Controller lifetime and composer rules:** Inspected [AssistantWrites.kt](../../../../android/app/src/main/java/com/spadaval/lor/lor/AssistantWrites.kt), [AssistantView.kt](../../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/lor/AssistantView.kt), [LorApp.kt](../../../../android/app/src/main/java/com/spadaval/lor/LorApp.kt), [PanelBuild.kt](../../../../android/app/src/main/java/com/spadaval/lor/agent/PanelBuild.kt), [DayApp.kt](../../../../android/app/src/main/java/com/spadaval/lor/DayApp.kt), [LorReads.kt](../../../../android/app/src/main/java/com/spadaval/lor/net/LorReads.kt), and [ServiceState.kt](../../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/agent/ServiceState.kt). Confirmed:
  - Process-scoped state in `LorApp.assistantWrites` survives screen close/reopen, tab switches, folds, and failed refreshes (which keep `PageGate.Stale` over the last good inbox), with no on-disk queue and no automatic submission on reopen, refresh, or network recovery.
  - `pending === operation && revision == operation.revision` prevents late submit/check responses from clearing or altering later typing or quote changes, even when edited back to identical words/quote, while keeping the duplicate warning intact while a prior send is still in flight.
  - Only a matching original-`SUBMIT` preflight refusal (`assistant-unavailable`, or `quote-missing` when `replyTo != null`) clears `pending` and permits another `Send`; `Conflict`, check refusals, and impossible `quote-missing` refusals keep `Check`.
  - Eviction of the quoted message from the latest 50 keeps `Check` enabled with the frozen ID and quote (`Reply to an earlier message`), while `composerProblem` blocks a fresh `Send` after `Start over` until the quote is replaced or removed.
  - `Start over…` requires an explicit duplicate-risk confirmation (`Start over, keep words`), preserves the draft and quote, sends nothing, and requires a separate `Send`.
  - Pending state retains only the endpoint URL (never credentials or a settings snapshot), blocks `Check` if the configured device URL changes, and leaves work actions, `Mark read`, Quick Capture, web runtime code, and `AndroidManifest.xml` unchanged.
- **Tests, docs, and hygiene:** Inspected [AssistantSubmissionsTest.kt](../../../../android/app/src/test/java/com/spadaval/lor/lor/AssistantSubmissionsTest.kt), [AssistantWritesTest.kt](../../../../android/app/src/test/java/com/spadaval/lor/lor/AssistantWritesTest.kt), [AssistantSubmissionTest.kt](../../../../android/app/src/test/java/com/spadaval/lor/net/AssistantSubmissionTest.kt), [AssistantSubmissionTest.kt](../../../../android/homecore/src/commonTest/kotlin/com/spadaval/lor/lor/AssistantSubmissionTest.kt), [assistantSubmission.test.ts](../../../../tests/shared/assistantSubmission.test.ts), and [assistant-submissions.md](../../../../docs/assistant-submissions.md). Verified referenced commits (`3529e31f` is the last code/test commit; only `item.md` and `docs/assistant-submissions.md` changed afterward).
- **Commands run:**
  - `pnpm typecheck` — passed (`tsc --noEmit`).
  - `pnpm test tests/shared/assistantSubmission.test.ts tests/assistant.test.ts` — 85 passed (70 shared contract/UTF-16 vector tests + 15 Assistant tests).
  - `git diff --check main...a6f8e91235715e1614b7c5bcfe578d479c5b93bc` — clean; no private paths or live credentials in the diff.

### What was not checked

- Local Gradle Android/homecore builds and JVM/Wasm test runs, build-host manifest verification, and emulator execution against a live local server/PostgreSQL/recording-receiver harness were not run in this review environment; those results are taken from the report in [item.md](../item.md#report) and cross-checked against the committed test suites and reproduction steps in [assistant-submissions.md](../../../../docs/assistant-submissions.md#focused-checks-and-disposable-trial).

## Finding 1: Useful: Start-over confirmation buttons sit in a non-wrapping Row

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in cbb05c80. Both Start over choices wrap on narrow screens.

In [AssistantView.kt](../../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/lor/AssistantView.kt#L648-L651), `"Start over, keep words"` and `"Keep checking"` are placed inside a plain `Row`. On narrow phones with enlarged accessibility font scales, the second pill can be squeezed or clipped, whereas `QueuePane` and `WorkCard` in the same file use `FlowRow` for side-by-side action pills.

## Finding 2: Useful: Overview still says no client UI switches to version 1

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: The web client change in 0ecc3449 removed the obsolete sentence. The combined overview now names both clients.

Line 14 of [assistant-submissions.md](../../../../docs/assistant-submissions.md#L11-L14) still states `"No client UI switches to it in this item."`, which now conflicts with the `## Android inbox` section added later in the same document. Updating that line when `lor-181w` or `lor-08go` touches the doc will keep the overview accurate for the next reader.

## Finding 3: Useful: Raw endpoint validation errors on a fresh send fall through as offline

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in cbb05c80. An invalid address before the first send now gives the same setup guidance as the network client.

In [LorApp.kt](../../../../android/app/src/main/java/com/spadaval/lor/LorApp.kt#L77), `deviceEndpoint` calls `prefs.serverSettings.deviceUrl("/device/assistant").toExternalForm()` directly without wrapping `IllegalArgumentException` in `LorFailure(ServiceState.Unconfigured, ...)`. If `existing == null` in [AssistantWrites.kt](../../../../android/app/src/main/java/com/spadaval/lor/lor/AssistantWrites.kt#L141-L143), `LorClient.describe(e)` maps a raw `IllegalArgumentException` to `"LoR didn't answer..."` instead of the address problem. `SettingsScreen` validates settings before saving so this is not hit in normal use, and no request is sent.
