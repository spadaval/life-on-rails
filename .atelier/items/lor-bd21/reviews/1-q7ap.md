---
schema: atelier.review
schema_version: 3
round: 1
commit: 4b70b76ccaea1a33af57b13c58473b8ab6168c44
reviewers:
- thread:delegated-task:command%3Amcp%3Aa751991c-5b6f-4a4d-b7db-648e836ef102%3Adelegate-task%3A28c29996-d857-4597-be68-ebfb606a1f2b
model: gemini-4-neon
verdict: approve
created_at: 2026-12-18T03:43:49.019Z
---

## Summary

- **Complexity:** low — localized presentation updates across Today, Calendar, Goals, and Notebook, one pure excerpt helper (`wikiExcerpt`), and one read-only clock bound (`elapsedEnd` on phone stats), with no new state or moving parts.
- **Value:** high — puts the morning priority and next available stretch at the top of Today, resolves future-time and expired-gap ambiguity on Today/Time/Calendar, makes Notebook excerpts readable, fixes reopened text-only note headings/accessible names, and exposes Markdown files only on explicit opt-in.
- **Risk of merging it:** low — no changes to how time is counted, local note storage, or owner configuration; original block bounds remain intact for editing, and any issue is visible and cheap to undo.

Value clearly outweighs complexity and risk; no shrink or rejection is warranted.

### What was checked

- Inspected the full diff `main...4b70b76ccaea1a33af57b13c58473b8ab6168c44` (commits `f8a2f43a`, `7b31ed03`, `e0b4cf44`, `6d380b4e`, `4b70b76c`) against the Goal, Scope, and all three Ready-for-review lines, plus surrounding callers (`src/routes/index.tsx`, `src/routes/calendar.tsx`, `src/routes/goals.tsx`, `src/routes/notes.tsx`, `src/routes/notebook-files.tsx`, `src/components/NoteEditor.tsx`, `src/components/ui.tsx`, `src/server/today.ts`, `src/server/functions/memory.ts`, `src/server/notebookFiles.ts`, `src/shared/wiki.ts`, `src/styles.css`, and `docs/v2-product-engineering-spec.md`).
- Verified `git diff --check main...4b70b76ccaea1a33af57b13c58473b8ab6168c44 -- . ':!.atelier'` exited clean.
- Ran `flock /tmp/ade-resource.lock pnpm typecheck` (passed, exit 0) and `flock /tmp/ade-resource.lock pnpm test -- --maxWorkers=1` (41 test files, 359/359 tests passed).
- Verified commit `40f410d5` on `main` backs the dropped finding record in `.atelier/items/lor-dt7t/reviews/1-0tuv.md`.
- Reviewed the existing browser logs (`today.log`, `goals.log`, `notes.log`, `clock.log`, `disabled.log`, `enabled.log`, `integrated.mjs`) and visually inspected the screenshots (`today-0900.png`, `today-0900-390.png`, `choices-390.png`, `clock/clock-time-0900.png`, `calendar-0900.png`, `today/calendar-today.png`, `notes/notes-1-search.png`, `notes/notes-read-phone.png`, `notes/notes-2-page.png`, `notebook-local-only.png`, `notebook-files-disabled.png`, `notebook-with-files.png`, `notebook-with-files-390.png`, `files-reader-390.png`) in `/home/supadava/ade-session/2026-12-18/evidence/lor-web/followup/`.
- Could not re-run `pnpm test:db` or live `:3857` Playwright flows because the shared `life_on_rails_test` database and demo server are in active use; confirmed that no server or database code changed after `f8a2f43a` (the commit tested by the reported 253 passing DB tests) and relied on the recorded browser evidence.

All three Ready-for-review criteria hold. Two minor deferred polish items are noted below.

## Finding 1: Useful: Exact-boundary closed blocks render as zero-minute entries when start equals now

Recommendation: defer
Dropped by mcp:launch:52c3a51bd857358f97048b5c97b8b30ca25f8c5b6a323f5322b477c0398755bb: Fixed before landing by 240a7f68 with a regression covering the boundary

In `src/routes/index.tsx:150-151`, elapsed clipping filters with `Date.parse(b.t_start) <= now` and clamps `t_end` to `now` when `Date.parse(b.t_end) > now`. If a closed fill block begins at the exact timestamp `now` (e.g., opening a fixed-clock URL like `/?at=09:00` on a schedule that has a `09:00–09:30` calendar event), the block passes the filter and is clamped to `09:00–09:00`, appearing as a `0m` row in `Sessions` and a minimum-width sliver on `Actual` and `DayArc`, while `dayBreakdown` (`s > 0`) and `getToday`'s phone query (`t_start < elapsedEnd`) exclude it.

Filtering closed blocks with `b.t_end === null ? Date.parse(b.t_start) <= now : Date.parse(b.t_start) < now` keeps newly started running timers while excluding zero-elapsed future closed blocks. This does not occur in the 09:00 demo (next event is at 09:30) and is negligible under a live millisecond clock, so it can be deferred.

## Finding 2: Useful: Past-day briefs lose their Panel framing outside `.day-focus`

Recommendation: defer
Dropped by mcp:launch:52c3a51bd857358f97048b5c97b8b30ca25f8c5b6a323f5322b477c0398755bb: Fixed before landing by 240a7f68 which restores the Panel for earlier briefs

`Brief` (`src/routes/index.tsx:800-822`) replaced `<Panel bodyClass="py-3">` with `<section className="day-brief">`, whose border and spacing rules live under `.day-focus > .day-brief` (`src/styles.css:310`). On Today (`t.is_today && !time`), `Brief` renders inside `.day-focus` as intended, but on a past day that has a `briefs/<date>` page (`src/routes/index.tsx:287`), `Brief` renders directly in the outer page container without panel background or border. Wrapping past-day briefs in `<Panel>` (or keeping a `panel` fallback when rendered outside `.day-focus`) would keep past-day styling consistent.
