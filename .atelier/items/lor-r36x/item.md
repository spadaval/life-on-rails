---
schema: atelier.item
schema_version: 3
id: lor-r36x
title: 'Phase D1: Disjoint Agent & My Day pages, full-page auth/error gates, and unified Quick Capture sheet'
status: changes_requested
mission: lor-gu0r
labels:
- android
- redesign
- phase-d
priority: high
blocked_by:
- lor-gu38
- lor-3lm3
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Ae2c63c1f-4469-4c43-9862-50071a5aacfb
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.209455006Z
---

## Goal

Eliminate duplication between the `Agent` and `My Day (LoR)` pages, resolve Sumeet's `lor-hybv` feedback (break up walls of text and fix Fold inner-screen two-halves layout), replace per-section error/empty spam with calm full-page unauthenticated/disconnected gates and quiet stale-data banners, and unify `CaptureButton` and `QuickSend` into one clean, plainly phrased Quick Capture bottom sheet.

## Done when

- [x] `Agent` and `My Day (LoR)` have strictly disjoint content with scannable cards/spacing (resolving `lor-hybv`'s walls of text and Fold inner-screen awkward halves): **Agent** owns T3 threads, pending approvals, and running/queued agent work; **My Day** owns today's arc/schedule, due tasks, people, and LoR flags (appearing once, not duplicated across both pages).
- [x] `LorClient`, `LorReads`, and `AgentModel` expose typed per-service states (`Unconfigured`, `AuthRequired`, `Offline`, `Ready`). When a service has never loaded and fails or is unauthenticated, its page renders **one** calm full-page card with a direct CTA (`Open Settings` / `Pair with T3` / `Retry`) and hides broken sections and capture buttons; when cached data is stale, it renders **one** quiet top banner (`Last updated Xm ago · Retry`) with zero per-section error lines or raw HTTP/JSON strings.
- [x] `CaptureButton`'s `DropdownMenu`+`AlertDialog` and `QuickSend`'s clunky copy are merged into **one** clean Quick Capture bottom sheet with segmented chips (**Task** · **Note** · **Ask Agent**), plain human phrasing (no `"@project to name one"`, no `"The screen goes with it"`), and 48dp controls.
- [x] Dead pairing/debug copy (e.g. `PairView.kt:30` referencing the deleted debug screen) and duplicate pairing surfaces are cleaned up so Setup/Pairing points consistently to Settings.
- [x] `docs/v2-product-engineering-spec.md` and `android/homecore/STATES.md` add/update named fixtures for disjoint Agent/My Day, full-page unauthenticated gates, and unified Quick Capture; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and `T3_Phone_API35` emulator / lab screenshots verify every state.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/{agent/,lor/,quicksend/}`, `android/app/src/main/java/com/spadaval/lor/{agent/,lor/,net/LorClient.kt,net/LorReads.kt,quicksend/}`, `docs/v2-product-engineering-spec.md`, `android/homecore/STATES.md`, tests.
Out: Standalone Settings app & Timer widget (`lor-q5rj`).

## Report

Agent now shows only T3 and My Day only LoR, each page says one thing when its service is down, and capture is one sheet. Everything is built, tested, photographed in the lab, and verified on `T3_Phone_API35` (`emulator-5556`).

### What changed

- **Agent** (T3): Needs you (approvals, questions, failed turns, or one "All clear" card), Running, With the agent (LoR's `agent_queue`), Threads. **My Day** (LoR): Today with the timer, Needs you (LoR's flags), Tasks, People. No fact is on both pages. On the inner screen My Day is one page (Today across the top, flags and people beside all tasks) and the People/Tasks tabs are gone. A task shown as a flag card is left out of the Tasks card.
- **Typed states.** `ServiceState` (`Unconfigured`, `AuthRequired`, `Offline`, `Ready`) is in `homecore/agent/ServiceState.kt`; `LorClient.state`, `LorReads.state`, `AgentModel.lorState` and `t3State` say it. `Gates` turns it into a full-page card (never read), a banner (read before, down now) or nothing. `LorClient.describe` no longer returns status codes or reply bodies.
- **Quick Capture** (`quicksend/SheetView.kt`) replaces `CaptureButton`'s menu and dialog and the quick-send sheet: Task, Note, Ask Agent on a segmented control, 48 dp controls, one muted-red container for a failure.
- **Pairing** is in Settings only. `PairView.kt` and the page's pairing card are deleted; the Agent gate and the set-up card's T3 step both open Settings.
- Docs: the spec's phone section and two "Who is who" lines, `STATES.md` (11 new fixtures and a table of what each page says per state), `AGENTS.md`, `DESIGN.md`, `shots/lab.json`.

### Calls I made that you may want to overrule

1. **Ask Agent starts a T3 thread.** The old capture menu's "Ask agent" queued a LoR task for the next run (`/device/capture` kind `ask`). The phone no longer sends that kind; the server still accepts it. Giving a task to the agent is still a long press on the task.
2. **LoR's agent queue is on Agent, not My Day**, because the item gives "running/queued agent work" to Agent. Agent therefore reads one field of `/device/home`; when LoR is down the section is simply absent.
3. **Stale content is not greyed.** The banner is the only sign, as the item asks for one quiet banner.
4. **An unpaired or signed-out T3 always gets the card**, even if threads were listed before, since nothing listed is this phone's to show any more. Only a lost connection gets the banner.
5. **Home's `needs-you` block still mixes T3 cards and LoR flags.** It stands alone on Home with no page to belong to. Home blocks also keep one plain line each when their service is down ("LoR isn't answering."), since a block has no page to carry a gate.
6. The spec's settled choice "the agent page is the one place T3 and LoR cards sit side by side" is rewritten to say the two pages keep them apart.

### Verified

- `android/mac-build.sh "$PWD" /tmp/lor-r36x-build`: BUILD SUCCESSFUL. `assembleDebug`, `:app:testDebugUnitTest` and `:app:testReleaseUnitTest` pass; homecore passes 261 Android host tests and 259 Node tests, 0 failures. New tests: `GatesTest`, additions to `LabPanelsTest`, `LorDescribeTest` (no raw HTTP or JSON in any message), `LorReadsTest.eachReadLeavesItsStateTyped`, `LorTransportTest`.
- Lab, cover and inner, synthetic fixtures only, in `artifacts/`: `my-day` (01, 02), `agent-waiting` (03, 04), stale banners `my-day-stale` and `agent-t3-stale` (05 to 08), gates `my-day-unconfigured`, `my-day-signed-out`, `my-day-offline`, `agent-unpaired`, `agent-signed-out`, `agent-offline` (09 to 20), `quick-capture`, `quick-capture-task`, `quick-capture-unpaired` (21 to 26), `thread-long` (27, 28), `first-run` (29, 30).
- Lab gesture scripts pass: `scripts/lab/panels/capture.mjs` (new: My Day's button opens the sheet on Task, every control is at least 48 dp tall, Cancel closes it; `artifacts/capture-gesture-strip.png`), and `timer`, `tick`, `approve`, `answer` against the new pages.
- Emulator (`T3_Phone_API35`, `emulator-5556` on `mac`): installed `/tmp/lor-r36x-build/outputs/apk/debug/app-debug.apk` and verified five documented synthetic fixtures via `agent-device`: `artifacts/emu-my-day.png` (`my-day`), `artifacts/emu-agent-waiting.png` (`agent-waiting`), `artifacts/emu-agent-unpaired.png` (`agent-unpaired`), `artifacts/emu-my-day-signed-out.png` (`my-day-signed-out`), and `artifacts/emu-quick-capture.png` (`quick-capture`).

### Not verified

- Live network round-trips on the emulator against a running LoR test server and T3 daemon (the fixture renders and app-side unit tests `LorReadsTest`, `LorTransportTest`, `LorDescribeTest`, `GatesTest` pass; live device wiring will also be exercised in `lor-fbn7` on the Fold).

### Known rough edge

- On the inner screen the Agent page's capture button sits at the list column's bottom corner and covers the last thread row's time until the list is scrolled (the list has 120 dp of bottom padding for it).

### Responses

- 1-i9h4.1: fixed in 63b134ee5f950db6b1e29c720c0796452607be06
- 1-i9h4.2: fixed in 63b134ee5f950db6b1e29c720c0796452607be06
- 1-i9h4.3: fixed in 63b134ee5f950db6b1e29c720c0796452607be06
- 1-i9h4.4: fixed in 63b134ee5f950db6b1e29c720c0796452607be06
- 2-0n9r.5: fixed in 86749f589e8b948fb24efd54882c27e626aa2bd3
- 2-0n9r.6: fixed in 86749f589e8b948fb24efd54882c27e626aa2bd3
