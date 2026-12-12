---
schema: atelier.review
schema_version: 3
round: 2
commit: e2a90b89572972fb3661962c98cfa6123e0262df
reviewers:
- thread:delegated-task:command%3Amcp%3A2e96bef0-98d7-4c0e-843a-ec3a7694911d%3Adelegate-task%3Aeb716997-c19d-4fef-b340-d16d64947e93
model: gpt-6.1-sol
verdict: approve
created_at: 2026-12-12T23:16:29.601054809Z
---

## Summary

Reviewed the six carried findings and the code changed from 9ec2958e to e2a90b89. No new problems found in those changes. The measures-only parent traversal and local-day recent filter also match their new tests.

Independent checks: `pnpm typecheck`, all 310 pure tests, and all 225 database tests passed. A Playwright check against the existing throwaway server on `127.0.0.1:3857` and `life_on_rails_test` passed the date-entry, toolbar, narrow-row, web capture and device search/capture cases below, with no browser runtime errors. The relevant source files in the server's build copy match this checkout. Script and screenshots: `/tmp/lor-verify/life-on-rails-lor-uh4l/review-2/`.

Android's callback, capture serialization and parsing changes were checked in source, including the new failure/pending/success test in `LorWritesTest` and the modifier contract test in `SearchLorTest`. I did not run a fresh Android build or emulator check; the Mac was unreachable. The author's recorded emulator evidence was inspected, but does not substitute for an independent device run.

## Finding 1: Important: Bulk date entry saves the first year digit across the selection
Recommendation: fix now
Was: 1-mw1c.1
Response: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
Now: fixed

The native date field now holds a draft. Independently entered `12182026` one digit at a time with two tasks selected and checked Postgres after every digit: no dates changed and the selection remained. Set saved `2026-12-18` to both tasks. A separate draft applied with Enter saved `2027-01-09` to both.

## Finding 2: Important: Search capture discards assignment and waiting modifiers
Recommendation: fix now
Was: 1-mw1c.2
Response: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
Now: fixed

Independently added tasks from web search with `@agent` and a recognized `@Person`; read-back showed `assignee=agent` for the former and `status=waiting` with the correct person ID for the latter. Device search/capture also preserved the waiting ID through the write. The launcher parser, preview and JSON writer carry both modifiers, and the new database and Kotlin contract tests cover them.

## Finding 3: Important: Unrelated search hits can hide every match for the requested action
Recommendation: fix now
Was: 1-mw1c.3
Response: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
Now: fixed

Eligibility is now part of the SQL intent query before its limit. Independently seeded 20 matching people, 20 done intents, one active project and one active habit. The device's Start and Log searches each returned their eligible match with `fits=true`. The database suite also covers crowding and the fallback when nothing can take the verb.

## Finding 4: Important: Launcher Log announces success even when nothing was logged
Recommendation: fix now
Was: 1-mw1c.4
Response: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
Now: fixed

`HomeActivity` now reports the habit writer's completion: only the successful callback says Logged, and failure says why. A second tap while busy reports that the first write is still under way without sending another request. The request remains in the process-owned scope. The new `LorWritesTest` exercises delayed failure, a duplicate tap and success; this Android test was inspected rather than rerun here.

## Finding 5: Important: Waiting metadata makes task titles unreadable on a narrow dashboard
Recommendation: fix now
Was: 1-mw1c.5
Response: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
Now: fixed

Metadata can wrap below the title, and an absent date reserves no column. Independently checked a long task title waiting on a full name with a due date: at 412 px, with and without the task panel, the row was 101 px tall with a 329 px title area. With the panel at 1100 and 1500 px it was 38 and 60 px tall. Screenshots were inspected and there was no horizontal overflow.

## Finding 6: Important: Later offers an assignment action that always fails
Recommendation: fix now
Was: 1-mw1c.6
Response: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
Now: fixed

The toolbar offers Give to the agent only in Open and Waiting. Independently selected a Later task and confirmed that Bring back is present and Give to the agent is absent. The Later view also contains paused tasks, so they receive the same valid action set.
