# Goals (and tasks)

What the owner's time is for, and the work under it: each goal with hours in the last 7 days, a card for each project, and the tasks. There is no Tasks screen; `/tasks` redirects here.

## Reach it

- `/goals`. Route: `src/routes/goals.tsx`, data from `getGraphFn` in `src/server/functions/graph.ts` (`nodes`, and `cards` from `getProjectCards` in `src/server/graph.ts`).
- Query params: `id=<intent id or title>` opens a goal, project, habit or task in the side panel; `done=true` also shows later, paused and done; `edit=1` opens the selected one's editor.
- `/tasks` redirects to `/goals` and keeps `id=` (and `at=`, `data=`, `add=`), so an old task link opens that task. Route: `src/routes/tasks.tsx`.
- `q` on any screen opens the quick-add dialog (`QuickAddDialog` in `src/components/QuickAdd.tsx`, mounted in `src/routes/__root.tsx`); `Escape` closes the side panel when no field has focus. No other keys.

## What it does

- The page head counts open goals, projects and tasks. At rest the page has no select, no text field, no tabs and no side column.
- "Flagged for you" (a panel, only when a task is flagged): the task, the reason, "Done" and "Seen".
- One `section[aria-label="<goal title>"]` per top-level goal, sorted by hour target. Its header reads "<hours> / <target>h in the last 7 days" with a meter, or "No data yet · <target>h a week" (no meter) when no hours are committed.
- Under a goal, each project is a card, `section[data-project][aria-label="<title>"]`:
  - hours in the last 7 days, or "No data yet";
  - the outcome: the first paragraph of the page linked to the project (`page.intent_id`), if there is one;
  - "Last": `intent.last_change_summary` when set, else "Done: <task>" for the task finished last or "Worked <time> on <task or block title>" for the last committed time, whichever is newer, else "Nothing yet";
  - "Next": `intent.next_step_summary` when set (its checkbox, aria-label "Done: <text>", makes it the last change), else the first open task (its checkbox marks it done, its title opens it), else "No next action yet";
  - "+ Next action" (a field, aria-label "Next action"; Enter adds a task under the project), "<n> more open" (opens the project's panel) and "Edit" (aria-label "Edit <title>'s last change and next step": two fields, "Last change" and "Next step", and Save).
  - Never a count of tasks done, a ratio, a percentage or a chart.
- Habits, metrics and goals under a goal are rows; a habit row shows logged progress today or over the last 7 days and has "Did it" or "Log again" (notice `Logged “<title>”.`). Projects and habits under no goal are under "Not under a goal".
- "One-offs / Admin" (a panel): open tasks of the owner's that no shown project holds, rows `li[data-task]`, each naming what it counts toward, with "+ One-off".
- "With the agent" (a panel, only when the agent has a task): each with "Take back".
- The foot: "New goal, project or habit" (a form with `select[aria-label="Kind"]`, `input[aria-label="Title"]`, `select[aria-label="Counts toward"]`, `input[aria-label="Hours a week"]`, `Times`, `Per`, "Add"), the checkbox "Show later, paused and done" (adds the panels "Later", with "Bring back", and "Done lately"), and "Reset visibility" (moves everything past due to Later; notice "Moved <n> past due to Later. Nothing was deleted.").
- The side panel (`main aside`, present only while something is open): for a task, `TaskPanel` (`src/components/TaskPanel.tsx`: Title, Status, Due, For, Whose, Waiting on, Notes, Delete); for anything else its facts, the outcome and "Open its page", the Last change and Next step fields (projects), "Open tasks" (`li[data-task]`, the next one first, with an add field), "Did it" for habits, "Edit" (`IntentEditor`) and "Under it".
- History in the side panel (`src/components/History.tsx`, data from `intentHistoryFn`, `src/server/history.ts`). A goal or project: `[data-history=goal]` with four week bars (`[data-week]`, the last "Last 7 days"), Last progress, Next action (`[data-next-action]`), "Where the hours came from" (`[data-contributors]`), Sessions (`[data-sessions]`, each "In Time" opening `/?view=time&date=…&block=…`) and "Done in four weeks". A habit: `[data-history=habit]` with its progress (`[data-progress]`), a grid of 28 day cells (`[data-day=<date>]` with `data-logged` and `data-sensed`; a sensed day is a ring, never a log) and each week's done/of (`[data-week-done]`); a picked day's Did it, Log this day, Log again, Remove a log and Log yesterday (one write at a time); "Evidence shown" (`select[aria-label="Evidence shown beside this habit"]`: by title, steps and workouts, calls, sent messages, none); and Logs with Remove.

## Drive it

- `node .claude/skills/verify-lor/verify.mjs screen goals <out-dir>` runs the `goals` flow in `scripts/ui-check.mjs` against the test server on port 3857. It prints JSON (`ok`, `shots`, `log`, `browser_errors`) and saves the flow's console output to `<out-dir>/goals.log`. `verify.mjs screen /goals <out-dir>` instead takes one 1500x950 screenshot of that path without touching data.
- The flow first runs psql on `life_on_rails_test`: DELETE FROM `intent_link`, `commitment`, `time_block_observation`, `time_block`, `attribution_rule`, the page `projects/wedding-vendors` and non-system `intent` rows, after clearing `time_block.commitment_id`. It seeds goal "Neha and the wedding" (6 h/week); project "Wedding vendors" with a page and three tasks (one flagged, one due); "Book flights" under the goal; habit "Call Neha" with a task; project "Health admin"; a past-due task under nothing; a task given to the agent; and 1.5 committed hours yesterday on a task of the project.
- Each check prints `ok: <what>`; the first that fails ends the flow with `FLOW FAILED: expected <what>; found <what was there>` and `goals-FAILED.png`.
- Screenshots: `goals-1`, `goals-2-written`, `goals-3-selected`, `goals-4-editor`, `goals-5-task`, `goals-6-later`, `goals-7-quick-add`, `goals-8-1100`, `goals-8-412` (all `.png`).
- Console lines: `project card:` (the Wedding vendors card's text), `one-offs:` (the rows of One-offs / Admin), plus `shot <name>`.
- Set data up through the API instead (the API refuses writes without a `thread` field; `verify.mjs api` adds `"thread":"verify-lor"` when the body has none):
  - `verify.mjs api POST /intents --body '{"type":"goal","title":"G","weekly_hour_target":10}'` (also `project`, `habit` with `frequency` and `frequency_horizon`, `metric`, `task` with `due_at`, `assignee`, `flag`; all take `parent_id`).
  - `POST /intents/<id>/set` (`{"last_change":"...","next_step":"..."}`; either alone, `null` clears) writes a project card's two sentences. `lor intent set <id> --last-change "..." --next-step "..."` is the same call (`off` clears).
  - `POST /intents/<id>/done`, `/due`, `/status`, `/assign`, `/flag`, `/unflag`, `/habit`; `POST /links`; `GET /graph` (its `cards` hold every project's card), `GET /intents/<id>`.
  - `due_at` is parsed as an RFC 3339 time. A bare date means midnight UTC, which is the evening before in America/New_York.

## Proves it works

`screen goals` exits 0 with every check `ok`:

- `/tasks` lands on `/goals`, `/tasks?id=<title>` opens that task there, and the main rail reads Today, Calendar, Time, Goals, Notebook. Review, People, Assistant and status are secondary.
- At rest there is no select, text field, task tab or side panel.
- The wedding goal reads "1.5 / 6h in the last 7 days". The Wedding vendors card shows the page's first paragraph and nothing after it, "1.5h in the last 7 days", "Worked 1h 30m on Shortlist venues" as the last change, the flagged task as the one next action with "2 more open", and no chart, ratio or percentage. Health admin reads "No data yet", "Nothing yet", "No next action yet".
- One-offs / Admin lists exactly the three tasks under no project; Flagged for you and With the agent list theirs.
- Ticking the card's next action marks the task done, makes it the last change and moves the card to the next task. "+ Next action" adds a task under the project.
- `lor intent set` puts both sentences on the card; ticking the written step makes it the last change; Edit on the card saves a next step.
- A new goal with no hours reads "No data yet · 10h a week". "Did it" logs one `habit_completion`.
- Selecting the project puts its id in the link, marks its card, and opens the side panel with its three open tasks; a task opens in the same place; Escape closes it.
- Reset visibility moves the past-due task to Later; "Show later, paused and done" lists it; Bring back makes it active. Take back makes the agent's task the owner's.
- `q` on People adds a one-off; `q` on Goals with `#wedd` and a date adds a task under Wedding vendors.
- At 1280px with the inspector open and closed, at 1100px and at 412px, the next title has room for words and the parent and waiting facts fit. Enter opens a task and Escape restores focus. A simulated tap at 390px brings the editor into view. The flow also checks a full meter above target and the Monday to Sunday label in Review.

## Gotchas

- The flow sets the viewport to 1500x950. Cards fit as many columns of at least 23rem as the list can hold, with a single flexible column on narrower screens. The side panel sits beside the list from `xl`.
- `innerText` carries the CSS uppercase of titles and labels ("LAST", "KIND"); the flow matches those without case.
- The hours are the committed hours of the last seven local days (`weekHours` in `src/server/hours.ts`), computed on every load and stored nowhere. Only `time_spent` commitments count, for the hours and for the card's last change; an uncommitted block says nothing.
- A written next step hides the project's first task on the card; the card then counts every open task ("3 open tasks").
- A flagged task shows in Flagged for you and also in its own place (its card, or One-offs / Admin).
- The browser runs in America/Los_Angeles, but the server computes "today" and due dates in `LOR_TZ` (default America/New_York, possibly set in `~/.config/life-on-rails/env`). A date-only due is stored as 23:59 local in `LOR_TZ`.
- The test server and `life_on_rails_test` are one per machine with no lock: another thread's `up` replaces the server, and its flow empties tables mid-run. A flow that fails with `ECONNRESET`, "Failed to fetch" or a missing row may have been clobbered; check `ps` for another `ui-check.mjs` before debugging.
- The server and the flow run from a built copy of the checkout (`/tmp/lor-ui-<worktree>` by default), so a code change shows only after `verify.mjs up` again. Write evidence outside that copy, which `down` deletes.
