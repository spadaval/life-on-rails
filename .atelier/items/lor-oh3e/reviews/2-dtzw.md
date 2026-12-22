---
schema: atelier.review
schema_version: 3
round: 2
commit: 77fb278dce0269e9cbaf9fec5fa11b1aa6c94558
reviewers:
- thread:delegated-task:command%3Amcp%3Ae7a710cf-0c55-49e9-9c25-4461ad81905b%3Adelegate-task%3Acaf1df61-38ed-415c-9a92-a68609c977f4
model: null
verdict: approve
created_at: 2026-12-22T19:30:00.673Z
---

## Summary

Reviewed round 2 of `lor-oh3e` (`main...77fb278dce0269e9cbaf9fec5fa11b1aa6c94558`), focusing on both round-1 fixes (`9eb2cc5a8fa718986b2882c623711e49eea35a4d` and `8c60399169cf44d5419db9a83f2a851620c26fd0`) and re-checking the full change against the goal and Done-when lines across server (`src/server/channel/submission.ts`, `t3-native.ts`, `channel.ts`, `assistantHttp.ts`, `env.ts`, `functions/today.ts`, `functions/graph.ts`), shared/web (`src/shared/assistantSubmission.ts`, `submissionComposer.ts`, `src/components/AssistantInbox.tsx`, `SubmissionControls.tsx`, `assistantClient.ts`, `src/routes/index.tsx`, `src/routes/search.tsx`), Android (`LorApp.kt`, `PanelBuild.kt`, `AssistantWrites.kt`, `LorClient.kt`, `AssistantSubmission.kt`, `AssistantView.kt`, fixtures and unit tests), `scripts/ui-check.mjs`, and docs.

- Ran `pnpm typecheck`, `pnpm test` (52 files, 504 tests passed), and `pnpm test:db:fast` (4 shards, 360 tests passed, including the updated `nativeFixture` HTTP test switching `LOR_CHANNEL_THREAD` before retry).
- Ran `git grep` across `src/`, `android/`, `docs/`, `scripts/`, `tests/`, and `.claude/` for removed controls, actions (`submission-check`), functions (`askAgentFn`), and old notice copy; only the intentional negative test vectors for `submission-check` remain.
- Built and ran `node .claude/skills/verify-lor/verify.mjs screen assistant` (passed) and `screen today` (every Ask Agent assertion passed, through `today-7-yesterday`, before hitting an unrelated `-122`/quota write error on the final screenshot).
- Could not check: Android Gradle build/tests on the Mac or the Android inbox UI on a live emulator.

No new findings; both round-1 findings are fixed.

## Finding 1: Critical: Retry with another thread configured fails through the real T3 native transport
Recommendation: fix now
Was: 1-78d9.1
Response: fixed in 9eb2cc5a8fa718986b2882c623711e49eea35a4d
Now: fixed

`localT3()` in `src/server/channel/submission.ts` validates the configured installation and thread on preflight and binds `localNative` to the saved command's `threadId` on dispatch, leaving `t3-native.ts` and WhatsApp's stricter thread check unchanged. Verified by the `nativeFixture` HTTP regression test in `tests/db/assistantSubmission.test.ts` (passes with `env.LOR_CHANNEL_THREAD` switched between first send and retry).

## Finding 2: Important: Web verification flows in scripts/ui-check.mjs still assert the removed composer notice copy
Recommendation: fix now
Was: 1-78d9.2
Response: fixed in 8c60399169cf44d5419db9a83f2a851620c26fd0
Now: fixed

`scripts/ui-check.mjs` now matches `"Sent. Replies arrive in Assistant"` and `"Not sent. The assistant is unavailable"` and drops the removed `"Start a new submission"` checks. Verified live in Chrome via `verify-lor screen assistant` and the Ask Agent assertions in `verify-lor screen today`.
