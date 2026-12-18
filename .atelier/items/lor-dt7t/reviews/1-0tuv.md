---
schema: atelier.review
schema_version: 3
round: 1
commit: ef16ad28dd203a9bf50e7542cd9a83a7a4e59582
reviewers:
- thread:delegated-task:command%3Amcp%3Abcaa5149-0f61-4fbd-bde4-f8f76bb389f4%3Adelegate-task%3A5f7b3281-e888-40db-b02f-b082a4b1c74a
model: gemini-4-neon
verdict: approve
created_at: 2026-12-18T03:17:14.049Z
---

## Summary

Reviewed the full diff `main...ef16ad28dd203a9bf50e7542cd9a83a7a4e59582` across all 17 changed files against the item's Goal, Scope, and Ready-for-review checklist, plus related server and router internals (`src/server/google/calendarSync.ts`, `src/server/nextAction.ts`, `src/server/memory/pages.ts`, `src/server/attribution/intervals.ts`, `src/components/IntentEditor.tsx`, and `@tanstack/react-router` / `@tanstack/history`'s `useBlocker` and `enableBeforeUnload` handling).

Checks run and inspected:
- `pnpm typecheck`: passed with 0 errors.
- `pnpm test --maxWorkers=2`: 40 test files, 351 tests passed.
- `pnpm test:db`: 28 test files, 252 tests passed (including the new running-timer history/edit tests and `calendarDay` overlap, focus-time, DST, and source-status tests in `tests/db/today.test.ts`).
- Inspected the recorded `verify-lor` flow logs (`today`, `notes`, `goals`, `assistant`, `clock`) and screenshots (`today-1-open.png`, `today-2-running.png`, `today-13-on-task.png`, `calendar-today.png`, `calendar-phone.png`, `notes-1-search.png`, `notes-capture-phone.png`, `notes-read-phone.png`, `notes-long-phone.png`, `assistant-desktop.png`) under `/home/supadava/ade-session/2026-12-18/evidence/lor-web/`. I did not re-run `verify-lor` myself since the evidence was captured against `7144e9eb` (identical code to `ef16ad28`, which only adds `item.md` and feature doc updates) and the full typecheck/unit/DB suite passed on `ef16ad28`.

Verified every Ready-for-review line:
- Today leads with time, calendar commitment, and actionable `NextUp` (`Start` + `Done`), followed by `Your tasks`, `Habits`, `Needs you` (when flagged), `Goals this week`, `Where today went`, brief, and `Ask`, with `Session details` collapsed in `<details>` and Assistant queue/delegated tasks kept off Today. Secondary routes (`/review`, `/people`, `/assistant`, `/status`) sit cleanly in the rail and under mobile `More`, and old links (`/notes`, `/tasks`, `/?view=time`) stay intact.
- `/calendar` reads the local mirror via `calendarDay`, shows timed events and waking gaps in local time, reserves busy focus time without counting it as actual time, labels stale gaps, and withholds gaps for `unavailable`, `partial`, and `outside` days. The open-interval Postgres fixes in `blocks.ts` and `today.ts` remove `new Date(8.64e15)` cleanly.
- Notebook (`/notes`) combines local title/slug filtering with debounced Postgres full-text search + snippets (`searchNotesFn`), shows creator and version author provenance (`created_via`, `history.at(-1)?.via`), allows body-only note capture with automatic non-colliding `notes/` slugs, and uses `useBlocker` with `enableBeforeUnload: pending` so in-app navigation awaits saves and keeps save errors, clashes, or concurrent typing mounted.
- `docs/v2-product-engineering-spec.md` and `.claude/skills/verify-lor/references/features/{today,notes,goals}.md` match the implementation.

### Sizing

- **Complexity:** medium — adds `/calendar` and a shared `calendarDay`/`calendarSource` reader, reshapes Today and the navigation shell, and adds full-text search, provenance, quick capture and navigation-blocking saves to Notebook without schema changes.
- **Value:** high — directly satisfies the personal next-action, calendar-gap, and calm searchable Notebook goal while keeping agent work in Assistant and Goals.
- **Risk of merging it:** low — storage and existing routes are preserved, Calendar is read-only over the existing mirror, Notebook blockers fail safe by keeping editors mounted, and unit, DB, and browser checks pass.

The value clearly outweighs the cost; no shrink or rejection is warranted.

## Finding 1: Useful: Unticked calendars stay in `google_sync_state` and can make `calendarSource` report stale or outside forever

Recommendation: defer
Dropped by mcp:launch:52c3a51bd857358f97048b5c97b8b30ca25f8c5b6a323f5322b477c0398755bb: Commit 40f410d5 fixed this before merge. The regression covers deselection, retained history and re-selection.

`calendarSource` (`src/server/calendarDay.ts:44-57`) reads every row in `google_sync_state` and sets `outside` or `stale` whenever *any* row's `last_polled_at` fails the window or freshness check (`polls.some(...)`). However, when the owner unticks a calendar in Google Calendar, `syncCalendars` (`src/server/google/calendarSync.ts:170-180`) cancels that calendar's future events in `google_event` without removing its row from `google_sync_state`.

If a calendar is ever unticked, its frozen `last_polled_at` remains in `google_sync_state`, so `calendarSource` will soon report `"stale"` and after two days `"outside"`, withholding all waking gaps on `/calendar` and showing `"Check calendar sync"` on Today until that row is manually deleted. Deleting dropped calendars from `google_sync_state` in `syncCalendars` (or marking them inactive) would prevent this cleanly.
