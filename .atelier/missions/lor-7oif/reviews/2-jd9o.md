---
schema: atelier.review
schema_version: 3
round: 2
commit: 0660770683e71821649b76fce4973478e3aa7ede
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A5725fea4-fd79-4033-aac2-c101492ca373
model: grok-4.6
verdict: approve
created_at: 2026-12-20T09:35:10.136Z
---

## Summary

Round 2 recheck of the lor-7oif plan as at `0660770683e7` (`mission.md`, `decisions.md`, and items `lor-i1a0`, `lor-o0yw`, `lor-nkfp`). The five formal responses in `mission.md` each say `fixed in c22e34af35c14ddc69e441d39cf97677a5c037be`; the later answer commits only append those lines. I read `c22e34af` against the round-1 findings in `1-aecb.md` and `1-fr87.md`, then checked the current phone and server path those findings named: `android/app/src/main/java/com/spadaval/lor/quicksend/QuickSend.kt`, `android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt`, `android/app/src/main/java/com/spadaval/lor/{LorApp.kt,data/Prefs.kt,net/LorClient.kt}`, `android/app/src/main/AndroidManifest.xml`, `android/app/build.gradle.kts`, `src/routes/device/$.ts`, `src/server/{device,access}.ts`, `src/server/memory/{pages,client}.ts`, and `tests/remaining-wiki/capture-recovery.trial.ts`. Plan review only: no builds, tests, emulator, network, live data, checkout switch, merge, or push. I did not open `2-48g6.md`.

The three-item split still matches the outcome. `c22e34af` does the work the five responses claim: still-open Save reuses the stored UUID, the digest is the frozen request, `save` looks up a receipt before instance or inbox checks, lor-o0yw supplies an isolated loopback test APK and lor-nkfp drives it through a host proxy, and Note gets its own validation, field, and busy state before freeze. Following that revised plan, a dropped reply, a second tap, a fold, a restart, or a later edit cannot append twice, and a matching receipt still recovers the first Note. A deliberate second copy still needs a fresh ID after the first attempt is cleared or retired.

The current code still duplicates (`QuickSend.save` plus `SheetView` passing only `text.trim()` into `POST /device/capture`, as the remaining-wiki trial pins). That is the pre-change baseline this plan is meant to replace, not a remaining hole in the plan.

## Finding 1: Important: A failed Save in the still-open sheet must reuse the stored ID
Recommendation: fix now
Was: 1-aecb.1
Response: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
Now: fixed

`decisions.md` now starts a fresh UUID only when no pending Note exists, and treats a second tap after a missing reply in the still-open sheet as recovery of that stored UUID, including after a fold, dismissal, or restart. `mission.md` requires a still-open retry, including after later typing. `lor-o0yw` proves the same bytes and UUID after a dropped response, including when the user changed and undid the text. A new ID after a validated receipt or explicit retirement still allows a deliberate second copy.

## Finding 2: Important: Digest and retry identity are the stored request, not a live generation
Recommendation: fix now
Was: 1-aecb.2
Response: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
Now: fixed

The digest is now SHA-256 over length-prefixed UTF-8 strings `1`, `note`, canonical lower-case inbox UUID, frozen submitted text, and frozen device label. No screen, current device setting, process, or editor generation enters it. Check and retry use the stored request. `lor-o0yw` dropped "wrong generation" and requires a matching receipt to clear, including after `instance_id` changes.

## Finding 3: Important: Instance-change and receipt precedence contradict across decisions.md, lor-i1a0, and lor-o0yw
Recommendation: fix now
Was: 1-fr87.1
Response: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
Now: fixed

After authentication and wire validation, `save` serializes by operation ID and looks up any receipt before current instance, inbox, or writer selection. A matching receipt is final after restart and is not appended onto a replacement inbox. `lor-i1a0` resubmits an accepted request with the old instance after `instance_id` changes and expects the original receipt, and refuses a missing receipt with a stale instance or changed inbox. `lor-o0yw` clears on a matching receipt even if `instance_id` changed, and requires explicit review when evidence is missing on a new instance. `check` still returns a prior receipt if the inbox later moves. `updatePageInTransaction` is the named append seam; the Note operation ID is not passed to `updatePage`.

## Finding 4: Important: Test APK isolation, live-server default (`Prefs.DEFAULT_SERVER`), and Home-launcher respawn are unplanned between lor-o0yw and lor-nkfp
Recommendation: fix now
Was: 1-fr87.2
Response: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
Now: fixed

`decisions.md` assigns lor-o0yw an isolated test APK: separate application ID, no Home or boot registration, no background collection, no production default server, unconfigured start, loopback fixture only, test-only build inputs. lor-nkfp provides the host loopback proxy that counts calls and withholds the post-commit reply; fault injection stays out of app and server release. `lor-o0yw` verifies the merged manifest, unique ID, loopback-only configuration, disabled collectors, and unchanged release configuration. `lor-nkfp` runs that package through the proxy, including a still-open dropped reply and process loss, and leaves the emulator's existing accounts and apps untouched. Production `Prefs.DEFAULT_SERVER` and Home on `com.spadaval.lor` stay off this path.

## Finding 5: Important: Pre-freeze Note validation and SheetView's shared field / global sending lock are unaddressed for lor-o0yw
Recommendation: fix now
Was: 1-fr87.3
Response: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
Now: fixed

Before freeze, the phone validates server settings and the Prefs device label (1 to 64 ASCII letters in lower case, digits, or hyphens), applies the server's ECMAScript trim once, and requires valid Unicode, no NUL, and 1 to 8,000 UTF-16 code units. Invalid input stays editable. Note has its own field state and busy status; `EXTRA_TEXT` and mode changes cannot replace a persisted Note or import Task or Ask into that storage. Durable local commits must finish before a transition; an asynchronous preferences apply cannot acknowledge persistence. `lor-o0yw` exercises the separate draft and sending state, shared text, mode changes, and Task and Ask while a Note is pending.
