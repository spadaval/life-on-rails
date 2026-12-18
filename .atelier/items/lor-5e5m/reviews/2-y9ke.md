---
schema: atelier.review
schema_version: 3
round: 2
commit: d3a104d833866cfebb0df18a31dd91b314cbda68
reviewers:
- thread:delegated-task:command%3Amcp%3Af4fc1ed4-6f04-4d7c-90c3-5bb6afcb4872%3Adelegate-task%3A57889383-1263-4309-bb8c-6fc7992d5337
model: null
verdict: approve
created_at: 2026-12-18T04:08:02.054Z
---

## Summary

Checked the round 2 commits (`4a72980a`, `e76830b0`, and the `main` sync `c8f5550c`) and the full diff `main...d3a104d833866cfebb0df18a31dd91b314cbda68`.

- Verified `src/routes/calendar.tsx` replaces the controlled `onChange`-navigating date input with an uncontrolled `<form>` (`key={day.date}`, `defaultValue={day.date}`, `min="1000-01-01"`, `max="9999-12-31"`, `required`) and an explicit `Go` submit button, so typing partial year or full-date segments does not navigate or reset mid-entry, submitting via `Enter` or `Go` navigates when the date changed (retaining `at`/`data` via root search middleware), and stepping via `Previous day`/`Today`/`Next day` remounts the input to `day.date`.
- Inspected the updated synthetic captures (`tomorrow.png`, `tomorrow-phone.png`, `outside.png`) and `dates.log` in `/home/supadava/ade-session/2026-12-18/evidence/dates/`: the date input and `Go` button lay out cleanly at both desktop and 390px phone widths with no horizontal overflow.
- Ran `flock -o /tmp/ade-resource.lock pnpm typecheck` (passed) and `flock -o /tmp/ade-resource.lock pnpm exec vitest run --maxWorkers=1 --fileParallelism=false` (41 files, 362/362 unit tests passed).
- Under both `/tmp/ade-resource.lock` and `/tmp/ade-lor-verify.lock` (confirming `:3857` was free), ran `tests/db/today.test.ts` (12/12 passed, covering both DST transitions and open-timer preservation) and reproduced `verify-lor up`, `verify-lor screen dates`, and `verify-lor down` (`ok: true`, `browser_errors: false`, all 35 `dates.log` checks `ok`, including typing `2026` into the year segment and `04152026` into the full date field before pressing `Enter`, plus `Go` submission).

No remaining issues; all Done when lines hold.

## Finding 1: Important: Controlled Calendar date input breaks keyboard date and year entry
Recommendation: fix now
Was: 1-71c6.1
Response: fixed in 4a72980a080bd903da9b7b4c8db7efdc0f310dec
Now: fixed
Verified in `src/routes/calendar.tsx` and reproduced live in the `dates` browser flow: typing a four-digit year (`2026`) and an eight-digit date (`04152026`) keeps the draft editable without premature navigation until `Enter` or `Go` submits it, and `Go` submits filled dates cleanly at 390px and desktop widths.
