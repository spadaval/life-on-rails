---
schema: atelier.review
schema_version: 3
round: 1
commit: a7662f48c8468494e445435ad28e235b244d6e44
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A78c0cc3c-392b-4fcb-b338-365c720be687
model: grok-4.6
verdict: changes
created_at: 2026-12-20T09:23:09.876Z
---

## Summary

The mission is the right split and worth doing: a dedicated Note route and SQL receipt before any inbox ownership change, then phone persistence that does not auto-send, then one cross-process proof. I reviewed the plan of lor-7oif at a7662f48c846: `.atelier/missions/lor-7oif/mission.md`, `.atelier/missions/lor-7oif/decisions.md`, lor-i1a0, lor-o0yw, and lor-nkfp. I checked those against the lost-reply trial, `deviceCapture`, the `/device/$` splat router, `cloudflareGate` / `isDevicePath`, `updatePage` / `requireOperationWriter` / `selectedPageWriter`, `QuickSend.save`, `SheetView`, `LorClient.request`, and `Queue`. Plan review only: no tests, builds, live data, push, or merge. I did not read `.atelier/missions/lor-7oif/reviews/1-fr87.md` before this verdict.

Complexity: high. A new authenticated contract, an additive receipt table that must commit with the inbox append, durable phone state separate from the editor, and restore rules other writers must not inherit.

Value: high. The current phone Note path duplicates on a lost reply in ordinary use, and a later inbox writer would inherit that ambiguity.

Risk of merging it: high. Agreeing the plan as written lets lor-i1a0 and a process-kill rehearsal pass while the sheet's existing Save-again path still mints a second ID, or while a fold/reopen retry hashes a live UI field and refuses the first receipt.

Close the two holes below so a dropped reply in the still-open sheet reuses the stored ID, and so a matching retry is defined only from that stored request.

## Finding 1: Important: A failed Save in the still-open sheet must reuse the stored ID
Recommendation: fix now

Outcome: checking or retrying the same submission cannot append twice ([.atelier/missions/lor-7oif/mission.md](../mission.md)). The lost-reply report is a committed append plus a second submit of the same words ([.atelier/items/lor-6a6z/item.md](../../../items/lor-6a6z/item.md) report). Decisions mint a UUID per deliberate Save and keep it when recovering; they persist that request before any network call ([.atelier/missions/lor-7oif/decisions.md](../decisions.md)).

Today the ordinary retry is not process death. `QuickSend.save` clears `_sending` after a dropped reply and calls `done` with the error ([android/app/src/main/java/com/spadaval/lor/quicksend/QuickSend.kt](../../../android/app/src/main/java/com/spadaval/lor/quicksend/QuickSend.kt)). The sheet stays open and the next tap calls `on.save` again with only `text.trim()` ([android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt](../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt)). lor-o0yw and lor-nkfp prove reopen after a kill, not that second tap.

Record in `decisions.md` and restated in lor-o0yw: while an unresolved Note attempt exists, Save note / check / retry send that stored operation ID. A new UUID is allowed only after a validated matching receipt or after explicit retirement. Drive the still-open sheet through a dropped reply and a second tap; one append, one receipt.

## Finding 2: Important: Digest and retry identity are the stored request, not a live generation
Recommendation: fix now

A matching save must return the original receipt after restart; a different digest on a used ID refuses ([.atelier/missions/lor-7oif/decisions.md](../decisions.md)). The digest tuple includes "UI provenance". The immutable phone record lists UUID, text, device provenance, and normalized origin, not provenance. The sheet already trims on send and keys `rememberSaveable` with `opened`, which bumps on each opening ([android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt](../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt)). lor-o0yw asks to preserve the attempt on "wrong generation" ([.atelier/items/lor-o0yw/item.md](../../../items/lor-o0yw/item.md)), which is the durable installation generation the decisions rejected in favor of a process-instance UUID.

A fold, recreation, or reopen can then hash a new `opened` value, the current device name, or untrimmed field text, refuse the used ID, and leave the first append unrecoverable. Server restart plus a save that still requires the checked instance can look the same if "generation" is implemented as a rotated install id.

Name the canonical UTF-8 encoding (ordered fields and length prefixes) in the published vectors. Bound the digest to protocol, kind Note, destination UUID, the exact save-body string, and the stored device label. Drop other provenance, or store that same string in the immutable request and reuse it on every check and retry. Restate lor-o0yw against process instance and receipt, not generation: matching digest after restart returns the original receipt; missing receipt on a new instance is ambiguous and must not write.

## Finding 3: Useful: Name the SQL append seam so the receipt cannot ride `updatePage`'s operation ID
Recommendation: defer

Decisions require one transaction for duplicate detection, the ordinary inbox append, and the receipt, and they refuse work if inbox ownership is no longer SQL ([.atelier/missions/lor-7oif/decisions.md](../decisions.md)). lor-i1a0 already injects errors between writes ([.atelier/items/lor-i1a0/item.md](../../../items/lor-i1a0/item.md)).

`updatePage(..., operationId)` on an unenrolled page throws `operation-id-unsupported` ([src/server/memory/client.ts](../../../src/server/memory/client.ts)). `updatePage` also opens its own transaction ([src/server/memory/pages.ts](../../../src/server/memory/pages.ts)). Enrolled writers keep a different receipt in Git state ([scripts/page-writer-core.ts](../../../scripts/page-writer-core.ts)). Inbox is not in that set today ([src/server/memory/pageServing.ts](../../../src/server/memory/pageServing.ts)).

Restate in lor-i1a0: if `selectedPageWriter` claims `inbox`, refuse; otherwise commit through `updatePageInTransaction` in the receipt transaction and never pass the Note operation ID into `updatePage`.
