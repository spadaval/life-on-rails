---
schema: atelier.review
schema_version: 3
round: 1
commit: e6530e2a2e0c0a10317efd6009b74fa83ae94699
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A0aa53c90-5331-46ee-8dc6-a0d4233a834f
model: grok-4.6
verdict: changes
created_at: 2026-12-19T20:11:10.555Z
---

## Summary

Reviewed the plan of lor-wogz at e6530e2a2e0c: `mission.md`, `decisions.md`, lor-uda1, lor-dwp5, and lor-sknk. Checked those against the lor-c4tz writer contract, `saveWeekNote`, `GET /day`, Today’s SQL day-page read, `POST /pages`, and the nightly `days/` / `weeks/` writes in `src/db/pages/agent.md`. Plan review only; no live data, builds, push, or merge. I did not open `.atelier/missions/lor-wogz/reviews/1-ku1k.md` before this verdict.

Complexity: high. File-session ownership, a second Git ref, auto-enrollment of new dates, and a reversible switch sit on the topic writer and must hold for Today, Review, Notes, and the agent.

Value: high. Daily and weekly notes are in current use, and a snapshot leaves the next nightly write in the old store.

Risk of merging it: high. Agreeing the plan as written lets an implementer pass isolated writer, import, and browser checks while ordinary editor saves and unattended first-creates still lose or duplicate a draft.

The split is right: enroll, then files, then clients and the switch. Close the three holes below so opening a materialized `.md` is the supported edit, recovery is proven across file and app drafts together, and the real nightly/Review create path is the proof.

## Finding 1: Important: Name the ordinary editor path; tempfile+rename is the happy path
Recommendation: fix now

Outcome: a user can safely edit the original in a text editor ([.atelier/missions/lor-wogz/mission.md](../mission.md) lines 24–27). Decisions require no plugin, materialize bodies at `<prefix>/<slug>.md`, and persist ownership *before* the editor writes ([.atelier/missions/lor-wogz/decisions.md](../decisions.md) lines 7–27). lor-dwp5’s goal is that a daily original opens as ordinary Markdown ([.atelier/items/lor-dwp5/item.md](../../../items/lor-dwp5/item.md) lines 19–22).

Those files will be opened and saved without the session command. That is the “edit made without a session” case the item lists but does not decide (lines 31–34). Vim and VS Code save by writing a tempfile and renaming over the target, which changes the inode. Decisions treat “external replacement” and exclusive creation as the race path (lines 29–35). A passing dwp5 test that copies bytes with the import command, or that treats rename as a conflict, still fails the Outcome on the first ordinary save.

Record one rule in `decisions.md` and restated in lor-dwp5: either materialized files are read-only until `edit` takes ownership, or a content change versus the pinned base *is* the session (without using mtime to infer close). Treat tempfile+rename on the owned path as a normal save. Preserve displaced bytes when an app publish races that save. Keep unsaved buffers as a documented limit.

## Finding 2: Important: Prove one recovery when a file draft and an app draft coexist
Recommendation: fix now

Success criterion 2: a missed reply, stale version, or competing file edit cannot lose a draft or apply an append twice ([.atelier/missions/lor-wogz/mission.md](../mission.md) lines 35–38). Decisions: import a known saved draft, preserve both versions, and refuse app writes while a file is owned (../decisions.md lines 19–27). lor-dwp5 tests file import, restart, and a sessionless edit in isolation. lor-sknk tests a stale version, lost reply, blocked save, and exact draft preservation in Today, Review, and Notes ([.atelier/items/lor-sknk/item.md](../../../items/lor-sknk/item.md) Ready-for-review bullet 3).

Those suites can both pass while the live case fails: Review or Notes holds a textarea, the same week’s `.md` is owned or was edited without a session, and the nightly job or `saveWeekNote` then runs. Blocked save in the browser does not prove the file bytes are still importable; file import does not prove the textarea is still the refused body. Name one combined trial: file session + Review/Notes draft + refused app write + import, with both drafts retained and no second append. Include GET `/day` JSON `page` (exact body) separately from the trimmed Markdown ([src/server/api/v1.ts](../../../src/server/api/v1.ts) lines 127–132).

## Finding 3: Important: The unattended first create is the writer under test
Recommendation: fix now

Success criterion 1: new days and weeks use this same writer (../mission.md lines 31–34). After activation, a new valid date enrolls on the normal create path ([.atelier/missions/lor-wogz/decisions.md](../decisions.md) lines 44–46). lor-c4tz refuses append without an operation ID on an enrolled page. The live writers do not send one: nightly `lor page create days/YYYY-MM-DD` and Monday `weeks/` ([src/db/pages/agent.md](../../../src/db/pages/agent.md) lines 34–36), `POST /pages` ([src/server/api/v1.ts](../../../src/server/api/v1.ts) lines 167–188), and Review’s first save via `createPage` ([src/server/review.ts](../../../src/server/review.ts) lines 608–614).

lor-uda1 and lor-sknk can pass with a test double that supplies an ID, or with updates to a frozen enrollment list, and still leave tonight’s agent retry to create the slug twice or skip the write. Specify how first create of `days/` and `weeks/` gets a stable operation ID (or an equivalent checked-base create), update the agent/CLI contract, and drive that path: lost reply, retry, ISO week year boundary, then a later file edit. Do not treat an isolated `createPage` helper as the nightly job.

## Finding 4: Useful: Say GET /day’s trim is not the Git original
Recommendation: defer

Decisions already note that the day API keeps the original body in JSON and trims the Markdown section (../decisions.md lines 81–82). A consumer compare that only diffs `markdown` or Today’s rendered “Day page” can pass after a file round-trip that dropped surrounding whitespace. Restate in lor-sknk that JSON `page` / Notes body must match Git bytes, and that trim is display-only.
