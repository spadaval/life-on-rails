---
schema: atelier.item
schema_version: 3
id: lor-uh4l
title: Manage multiple tasks from Goals and find or act from dashboard and launcher search
status: changes_requested
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-iwab
implementers:
- thread:delegated-task:command%3Amcp%3Ab5542b83-dd22-468d-a1cb-8d706ed3de60%3Adelegate-task%3Aa112aae0-22db-4e20-8657-9476914beb26
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.794522053Z
---

## Goal

Make a batch of task changes quick and let a single search entry point find or act at any width.

## Done when

- [x] Multi-select, bulk scheduling, moving and deferring, keyboard navigation, waiting, source, due, recent and completed filters are usable without adding controls to the default Goals view.
- [x] Search finds existing entities and offers explicit start, log, open, capture with date, and Ask Agent actions on both platforms. Ambiguity gives choices. Typing alone never writes, sends or starts work.

## Scope

Dashboard Manage tasks within Goals, search on web and launcher, existing Quick Capture routes. Retain ordinary app launching, task views and shortcuts.

## Report

Changing a dozen tasks no longer means opening each one. Press `m` on Goals, or click its "N open tasks" count, to get Manage tasks. One search box, on the web and in the launcher, now finds goals, tasks, habits, people and notes and acts on them, but only when the owner presses a button.

**Manage tasks** (`src/components/ManageTasks.tsx`, `src/shared/manageTasks.ts`, the `manage` search params in `src/routes/goals.tsx`):
- The view tabs are Open, Waiting, With the agent, Later and Done, each with a count. The filters are For (parent), Due (past due, today, next 7 days, has a date, no date), From (you, the agent, LoR) and "Last 7 days", plus a text filter on `/`. Every filter is in the URL.
- Select a row by its left edge, by Shift/Cmd-click or with `x`; `a` selects all.
- The bar acts on the selection: Done, Due (Today, Tomorrow, Monday or a date), Later until… or Bring back, Move to, Give to the agent or Take back, and Delete with a confirm.
- Keys: `j`/`k`/arrows, `Enter`/`o` opens, `d`, `l`, `?` lists the keys, `Esc` leaves.
- The default Goals view gains no controls. The existing task count became the link, and `m` is a key. The task panel still opens beside the list.
- `bulkTasksFn` now reopens done tasks through `reopenTask` before Later or Bring back. Before, they kept their `task_done` commitment.

**Find and act:**
- The server is `src/server/find.ts` with `src/shared/find.ts`. A leading verb (start, log, open, add, ask, and synonyms) narrows the hits to those that can take it.
- Several fits come back as choices ("Which one? 2 can start"), and nothing is picked for the owner. When nothing fits, everything found is shown with its own actions ("nothing to log").
- Add reads the words as quick add does, so a date in words becomes the due date and `#parent` sets the parent. Words that start with "ask" offer the agent, not a task.
- `search()` now also matches entity names and page titles by substring, so "gym" finds "Gymnast Gina".
- On the web, `/search` (`src/routes/search.tsx`, `findFn`) has the buttons Start/Switch, Log, Open, Add task and Ask Agent. Ask Agent queues an agent task (`askAgentFn`). Below `lg` the header gets a Search button, so the search works at any width.
- In the launcher, the drawer's search asks `GET /device/search` 300 ms after typing stops. LoR's block shows each hit with Start/Log/Open, then Add task (with due and parent, through `POST /device/capture`'s new `due` and `parent_id`) and Ask (which opens T3 Quick Capture with the words and sends nothing until Send).
- Go still opens only what the phone found. With no server, LoR's block is one line and the phone's results stay. Two lab states were added: `search-lor` and `search-lor-offline`.

**Checks** (test database, `LOR_FAKE_NOW=2026-11-17T15:00`):
- `pnpm typecheck` is clean. `pnpm test` passed 309 tests in 36 files. `pnpm test:db` passed 222 tests in 26 files, run before the last commit; `tests/db/find.test.ts` (5 tests) passed after it.
- homecore: `:homecore:wasmJsNodeTest` ran here in the capped scope, and SearchLorTest passed 10 of 10. The boat builds (Mac down) of 5ea64e41 and 434c3eb5 passed `assembleDebug testDebugUnitTest testReleaseUnitTest` plus homecore's tests, and so did ba563753 (3m38s), which is the build on the emulator.
- Web, a Playwright script against :3857 (`/tmp/lor-verify/life-on-rails-lor-uh4l/uh4l/web-check.mjs`, screenshots beside it):
  - The default Goals view shows no Manage section. `m` opens it.
  - `j`/`x` selected 2 tasks, and Due rescheduled them.
  - Next 7 days, Select all and Later moved 11 tasks (Later went from 4 to 15), and Bring back returned them.
  - Shift-click two, then Move to, moved them. From, Last 7 days and Done filtered.
  - Search "start bookshelf" gave 2 choices, and Start ran the timer on the chosen one. "log run" logged the habit.
  - "add call the plumber friday" added a task due Fri 20 Nov. Ask Agent queued an agent task.
  - At 600 px wide, the header's Search button reaches all of this.
- Emulator, debug build on T3_Phone_API35 on boat against :3857, screenshots in `/tmp/lor-verify/life-on-rails-lor-uh4l/uh4l/emulator/`:
  - Typing "start bookshelf" wrote nothing: no block started and the intent count was unchanged. It showed "Which one? 2 can start", and Start started the timer on Walnut bookshelf.
  - "add call the plumber friday" then Add created the task due 2026-11-20.
  - "log stretch" then Log added a commitment (5 to 6).
  - With the tunnel down, the drawer showed the one-line note, and the apps and Go still worked.
  - The emulator found two defects, both fixed in ba563753 and checked on its build. First, "Nothing matches" showed under LoR's hits. Second, "ask what is due friday" offered "Add task “what is”" and no LoR Ask row. Now "ask …" offers only Ask, which opened Quick Capture on Ask Agent with "what is due friday", and nothing was sent or written (70 intents before and after).

**Limits:**
- The bulk ops run per task, not in one transaction. A failure partway leaves the earlier tasks changed and shows the error, so the list then shows what changed.
- Typing on `/search` before the page hydrates can drop keystrokes. The check script waits for hydration.
- In the launcher, a Start button doesn't turn into "Running" after a tap; the bar confirms it.
- The lab's `search-lor` reply is fixed whatever is typed.
- Ask differs by surface. On the web it queues the words for the agent's next run. In the launcher it opens T3 Quick Capture, the existing route, where Send is explicit.

**Round 1** (d3bbf60e) fixes all eight findings, including the two marked defer:
- 7: For follows `measures` links only, through `countsToward` in `src/shared/manageTasks.ts`.
- 8: Last 7 days compares `changed_local`, the local day of `updated_at` computed on the server.

The date input is now a draft. Nothing is written until Set or Enter, and only a full four-digit year enables Set. "start …" and "log …" filter in SQL (`search()`'s `actionable`) before the limit. Search's Add keeps `@agent` and `@Person` on the web and through `POST /device/capture` (`assignee`, `waiting_on_id`). The launcher's Log reports how its write ended, and a second tap while one is under way says so.

Checks after it:
- `pnpm typecheck` is clean. `pnpm test` passed 310 tests and `pnpm test:db` 225, with new tests for the crowd-out and the modifiers.
- The boat build of d3bbf60e passed. LorWritesTest passed 10 of 10, including a habit log that fails, and SearchLorTest 11 of 11 on Android and wasm.
- `/tmp/lor-verify/life-on-rails-lor-uh4l/uh4l/review-fix-check.mjs` passed, with screenshots in `review-1-fixes/`:
  - Typing 12/18/2026 wrote nothing and kept the selection, and Set wrote 2026-12-18 to both tasks.
  - Later's bar has Bring back and no Give to the agent.
  - A waiting row with a 46-character name and a date stays readable: at 412 px it is 98 px tall with a 329 px title, also with the panel open, and at 1100 px with the panel it is 60 px.
- The original web check passed again.
- On the emulator, Log with LoR unreachable said "Can't log it: LoR didn't answer…" and nothing else. With LoR back it said "Logged “Stretch”." and the commitments went from 5 to 6.

### Responses

- 1-mw1c.1: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
- 1-mw1c.2: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
- 1-mw1c.3: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
- 1-mw1c.4: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
- 1-mw1c.5: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
- 1-mw1c.6: fixed in d3bbf60e7e9ebee23ea396142b08f2b71f7c2132
