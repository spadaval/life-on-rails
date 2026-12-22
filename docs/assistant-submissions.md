# Sending a message to the assistant

If the reply to a Send is lost, press Send again. The message can't arrive twice.

Today, Search, the web inbox and the Android inbox all work this way. The client gives each
message an id and keeps it until LoR answers. Editing the words or changing the quote makes
a new message with a new id. The id lives in memory, so reloading the page or ending the
app process starts over.

## Request

`POST /device/assistant` from the app and the web inbox, `submitAskAgentFn` from Today:

```json
{
  "version": 1,
  "action": "submission-submit",
  "submission": {
    "id": "10000000-0000-4000-8000-000000000001",
    "origin": "app",
    "text": "Fictional question about the paper moon.",
    "reply_to": null
  }
}
```

A dashboard message has `"origin": "dashboard"` and `"about": "Today, 2026-12-22"` instead
of `reply_to`. Text is 1 to 16,000 UTF-16 units after trimming, without NUL or unpaired
surrogates, which Postgres cannot store. `src/shared/assistantSubmission.ts` is the schema,
and `android/fixtures/assistant-submission-v1.json` is tested by both languages.

## Answer

Each answer has `version: 1` and the message's `submission_id`.

| `outcome` | HTTP | Meaning |
| --- | --- | --- |
| `accepted` | 200 | T3 has the message and it is in the inbox, as `observation_id`. |
| `uncertain` | 202 | No answer from T3. Send the same submission again. |
| `refused` | 409 | Nothing was sent: `code` is `assistant-unavailable` or `quote-missing`. |
| `conflict` | 409 | This id already belongs to other words. |

Anything else, or no answer, means the same as `uncertain`.

## How it stays single

`src/server/channel/submission.ts` saves the exact T3 command in `sync_cursor` as
`assistant_send:<id>` before sending it. Its `commandId` comes from the message id, and T3
accepts a `commandId` once, so a repeat gets the first acceptance back. The message is then
recorded in the inbox and the saved command deleted, in one transaction. A retry repeats the
saved command unchanged, even if the thread, the quote or the time has moved on.

This needs `LOR_CHANNEL_T3_NATIVE_BASE_DIR` and `LOR_CHANNEL_T3_NATIVE_URL`
([setup](whatsapp-native.md)). Without them, or while T3 is down, a Send is refused and
nothing is saved. A message waits its turn in the thread; it doesn't answer a question
T3 is holding open there.

`{"action": "send", "text": "…"}` still works for phones with an older app. It has no id, so
a retry there can send twice.
