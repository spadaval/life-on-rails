---
schema: atelier.review
schema_version: 3
round: 1
commit: b72016591b0c724a711a8a61e678cceaf7625d4b
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A2dd8559d-832e-40a8-b982-d1f47e84b091
model: null
verdict: changes
created_at: 2026-12-22T14:09:44.233Z
---

## Summary

The durable hold and read-only check address the duplicate handoff in the
trial. An automatic refresh can still leave someone unable to check an
untouched draft. I reviewed the mission, decisions and four items at
`545b38fd`. They are identical at Atelier's `b7201659`. I traced the web,
Android and server paths and tested router invalidation in memory. I did
not run the proposed app trials or read the other review before my verdict.

- **Complexity is high.** PostgreSQL, the CLI and both clients must agree on what one submission means.
- **Value is high.** The trial reproduced two deliveries with only one visible observation.
- **Risk of merging is high.** Losing the submission ID silently lets a second message reach the assistant.

## Finding 1: Important: Midnight can turn Check into a second Send
Recommendation: fix now

[The draft rule](../decisions.md#one-id-for-the-life-of-one-submission)
starts a new draft on any context change. Today refreshes every minute
and passes `Today, ${t.date}` to the mounted composer
(`src/routes/index.tsx:118-122,314-320`). With no date in the URL,
`resolveDate` follows the local clock. Lose a successful response just
before midnight and leave the field untouched. The refresh changes the
context, so the next click can get a fresh ID and deliver the same words
again. Both server holds would be valid.

In the decision and `lor-181w`, freeze the submitted date for Check across
automatic refreshes. Reserve a new submission for an intentional change.
Advance the test clock across midnight with a lost response and require
one handoff, one observation and a check of the original date and ID.

## Finding 2: Important: The restart trial can miss the refresh that loses the draft
Recommendation: fix now

`lor-08go` can pass by dropping the response, letting the page refresh
successfully, then restarting. Today and Search both call
`router.invalidate()` even after a failed send (`src/routes/index.tsx:114`,
`src/routes/search.tsx:47`). If the service is down for that refresh,
the root loader also fails (`src/routes/__root.tsx:33`). In an in-memory
test with failing loaders and the installed TanStack Router browser build,
invalidation put the root match into `error` on both routes. TanStack's
`MatchInner` throws that error to the boundary, which can unmount the
composer holding the client's only copy of the ID.

Have `lor-181w` and `lor-08go` cover an outage that spans the failed
send and the following refresh, including Today's periodic refresh.
After service recovery in the same tab, require the original draft and
Check to remain usable without retyping, reloading or another handoff.

## Finding 3: Useful: Check a reply that pushes its own quote out of view
Recommendation: defer

Reply to the oldest of 50 read messages. Committing that reply can evict
its target from `readInbox`. After a lost response, the web client refreshes
even on failure (`src/components/assistantClient.ts:384-388`), and
`AssistantInbox.tsx:89-93,248` disables submission for a missing target.
The server test in `lor-3k3v` cannot establish that the user can still
reach Check. Add this case to the client trials. Keep the original quote
ID for Check and require no cancellation or unquoted resend.
