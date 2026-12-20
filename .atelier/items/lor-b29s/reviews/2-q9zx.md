---
schema: atelier.review
schema_version: 3
round: 2
commit: 0e6198fe9d87de0dd38599db392d3e7974f10807
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A9a9e7faa-de5b-4e80-9194-2e3c6a3198b4
model: null
verdict: approve
created_at: 2026-12-20T07:49:57.564Z
---

## Summary

Reviewed round 2 (`main...0e6198fe9d87de0dd38599db392d3e7974f10807`, specifically the follow-up commits `d388d361`, `fd343b2c`, and `6622d438` plus the full change against the `lor-b29s` brief and mission `lor-pki9` `decisions.md`):

- Inspected the round 1-to-2 diff across `tests/installed-release/browser.mjs`, `tests/installed-release/exercise.mjs`, `docs/installed-page-release.md`, and `.atelier/items/lor-b29s/item.md`, as well as the full `scripts/serve.mjs`, `tests/installed-release/trial.sh`, `tests/mixed-page-writer/notes-stale.playwright.mjs`, `docs/installed-topic-writer.md`, `src/routes/notes.tsx`, and `src/server/memory/notes.ts`.
- Verified `main` is `134fd33084b23e47cb067c52ae82083221e75327`, no Vite/application build inputs changed in `main...0e6198fe`, and `/tmp/os-routing.6wpTxXxx/check-release` matches the checkout across `scripts/`, `tests/installed-release/`, `src/`, `cli/`, `runner/`, `drizzle/`, `package.json`, and `tsconfig.json` (only untracked `src/routeTree.gen.ts` differs).
- Ran `git diff --check main...0e6198fe9d87de0dd38599db392d3e7974f10807`, `bash -n tests/installed-release/trial.sh`, `node --check` on `scripts/serve.mjs`, `tests/installed-release/{browser,exercise}.mjs`, and `tests/mixed-page-writer/notes-stale.playwright.mjs`, and `node node_modules/typescript/bin/tsc --noEmit` with Node 22: all passed cleanly.
- Executed an independent repeat run of `PATH=/home/supadava/.local/opt/node-v22.20.0-linux-x64/bin:/usr/lib/postgresql/18/bin:/usr/bin:/bin bash tests/installed-release/trial.sh` in `/tmp/os-routing.6wpTxXxx/check-release`. It passed end to end in 3m9s, producing `/tmp/lor-two-histories.RlEsMEUr`. Compared all 15 phases of `/tmp/lor-two-histories.RlEsMEUr/evidence/status.json` against `/tmp/lor-two-histories.wPhGHuFZ/evidence/status.json`: exact match across every phase, count, version, cold-start connection list, and blocked-write total. Visually checked `topic-retained.png` and `ordinary-double.png`.
- Verified `/tmp/release-tests.7foC3LIK/results-release/*.txt` sums to 837 passing tests across the 10 named Vitest suites matching the report, and confirmed `item.md` now scopes the dated-only restore claim to `restoreBefore` in `evidence/status.json` (also resolving round 1's deferred finding `1-u0al.2`). Did not run any other database or Vitest suites, per review scope.

No new findings. Ready to merge.

## Finding 1: Important: Browser outage checks never verify omission of stale connections
Recommendation: fix now
Was: 1-u0al.1
Response: fixed in d388d3612f90ffbca933a4f87c4313d1b4a5fd8b
Now: fixed

Verified in `tests/installed-release/browser.mjs` and `tests/installed-release/exercise.mjs` and reproduced via the independent `trial.sh` run:
- `exercise.mjs` now seeds an explicit genuinely unwritten target (`[[notes/unwritten]]`) alongside the reciprocal links on `topics/airship`, `days/2026-12-01`, and `notes/control`, and every browser edit preserves those wiki links (`publishedLinks` / `controlLinks`).
- `connections()` in `browser.mjs` asserts exact `Links here` and `Links to` link targets and counts plus the `Not written yet` list inside the `Connections` panel.
- Both mounted disconnected editors verify `[ordinary]` + `['notes/unwritten']` before outage, empty lists (`[]`, `[]`) during single, dual, and remaining single marker outages after focus, and restoration of all three lists on reconnect.
- `notes/control` verifies `[]` + `['notes/unwritten']` before and after editing during the live double outage, and verifies the exact surviving links (`['days/2026-12-01']`, `['topics/airship']`, `[]`) plus `['notes/unwritten']` across all three cold restarts with missing settings, recorded under `cold` in `evidence/status.json`.
