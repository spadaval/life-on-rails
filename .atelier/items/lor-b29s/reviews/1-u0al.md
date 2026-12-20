---
schema: atelier.review
schema_version: 3
round: 1
commit: a129437d9194481e6b2eeede96f42ec36031de54
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A336a1543-0332-42f2-a8f9-1c06f0f02cb0
model: null
verdict: changes
created_at: 2026-12-20T07:38:08.541Z
---

## Summary

Reviewed `main...a129437d9194481e6b2eeede96f42ec36031de54` against the `lor-b29s` brief, mission `lor-pki9`, and `decisions.md`:

- Inspected the full diff (`scripts/serve.mjs`, `tests/installed-release/{trial.sh,exercise.mjs,browser.mjs}`, `tests/mixed-page-writer/notes-stale.playwright.mjs`, `docs/installed-page-release.md`, `docs/installed-topic-writer.md`, and `.atelier/items/lor-b29s/item.md`) and verified `srvx`'s `serve().ready()` behavior in `node_modules/srvx/dist/adapters/node.mjs` plus `src/routes/notes.tsx` and `src/server/memory/notes.ts`.
- Verified `main` is `134fd33084b2` and no Vite build inputs changed between `134fd33084b2` and `a129437d9194`. Compared `/tmp/os-routing.6wpTxXxx/check-release` against the checkout (`scripts/`, `tests/installed-release/`, `src/`, `cli/`, `runner/`, `drizzle/`, `package.json`, `tsconfig.json`); all inputs matched (only untracked `src/routeTree.gen.ts` existed in the checkout).
- Ran `git diff --check`, `bash -n tests/installed-release/trial.sh`, `node --check` on all four modified/added `.mjs` files, and `tsc --noEmit` with Node 22: all passed cleanly.
- Executed an independent repeat run of `PATH=/home/supadava/.local/opt/node-v22.20.0-linux-x64/bin:/usr/lib/postgresql/18/bin:/usr/bin:/bin bash tests/installed-release/trial.sh` in `/tmp/os-routing.6wpTxXxx/check-release`. It passed end to end in 3m2s, producing fixture directory `/tmp/lor-two-histories.dzHuqN7X`. Checked its `evidence/status.json`, server logs, and screenshots (`topic-retained.png`, `ordinary-double.png`, `web-and-file.png`) against `/tmp/lor-two-histories.4b64pduY/evidence/status.json`: all counts, versions, blocked writes, and outcomes matched identically.
- Checked `/tmp/release-tests.7foC3LIK/results-release/*.txt`: the 10 Vitest suites sum to 837 passing tests matching the report (49 + 34 + 37 + 78 + 110 + 37 + 1 + 27 + 21 + 443 = 837). Did not re-run the Vitest suites or touch any other servers or databases, per review scope.

- **Complexity:** medium — adds a Bubblewrap-isolated end-to-end production release harness (`trial.sh`, `exercise.mjs`, `browser.mjs`), fixes async listener readiness in `scripts/serve.mjs`, updates Playwright's Chromium import fallback, and adds the operator release runbook (`docs/installed-page-release.md`).
- **Value:** high — the mission outcome requires proving the shipped production bundle, Notes editor resilience, helper imports, and offline recovery/reversal before operator adoption, and the harness already caught and fixed a real startup-readiness bug in `scripts/serve.mjs`.
- **Risk of merging it:** low — runtime code changes are confined to awaiting `serve(...).ready()` in `scripts/serve.mjs` (failing fast on a busy primary port while keeping optional-listener errors non-fatal); the remaining changes are test harnesses and docs.

The value outweighs the cost; no shrink or reject finding is needed. One proof gap in `tests/installed-release/browser.mjs` needs a fix before merging.

## Finding 1: Important: Browser outage checks never verify omission of stale connections

Recommendation: fix now

The third `Ready for review` line in `.atelier/items/lor-b29s/item.md` requires:

> Disconnect each group and then both. Wait for the route and editor head reads to settle after focus. Check the same editor and unsaved bytes, **omission of stale connections**, history and graph, safe navigation, unaffected saves and recovery. Repeat cold with missing settings.

`tests/installed-release/exercise.mjs:55-56` seeds bidirectional wiki links between `topics/airship` (`[[notes/control]]`), `days/2026-12-01` (`[[notes/control]]`), and `notes/control` (`See [[topics/airship]] and [[days/2026-12-01]].`), which populate the `Connections` panel (`Links here`, `Links to`, and `Not written yet` in `src/routes/notes.tsx:508-522`). However, `tests/installed-release/browser.mjs` has no assertions on the `Connections` panel anywhere:

- On the mounted disconnected editors (`tests/installed-release/browser.mjs:175-214`), after disconnecting a group and focusing, the test checks history (`a[href*="version="]`) and destination (`destination(page, slug, false)`), but never verifies that `Connections` drops `notes/control` during the outage (nor that `notes/control` was present before and returns after recovery).
- On `notes/control` during the double outage (`tests/installed-release/browser.mjs:253-267`), the test opens `notes/control` while its body still links to `[[topics/airship]]` and `[[days/2026-12-01]]`, then immediately overwrites it on line 256 without asserting that `Connections` omits `topics/airship` and `days/2026-12-01` from `Links here`, `Links to`, and `Not written yet`.
- Because line 256 overwrites `notes/control` with text containing no wiki links, the subsequent cold-start checks (`tests/installed-release/browser.mjs:113-149`) also never observe or assert omitted connections on `notes/control` (or on any healthy page).

Code inspection of `src/routes/notes.tsx:207-209,394,508-522` and `src/server/memory/notes.ts:73,88-89` indicates the application itself clears `backlinks`, `linksOut`, and `missing` for unavailable pages, so this is a gap in the browser proof rather than a known product defect. Add DOM assertions scoped to the `Connections` panel in `tests/installed-release/browser.mjs` covering the mounted disconnected editors, `notes/control` during single/double outages (before overwriting or while preserving its wiki links), and cold starts with missing settings.

## Finding 2: Useful: Unreproducible dated-only regression claim in the report

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: The corrected report at 0e6198fe cites the reproducible restoreBefore evidence and leaves out the separate local trial.

`.atelier/items/lor-b29s/item.md:125-126` states: "An additional dated-only production regression restored 34 tables, two drafts and an existing receipt." Unlike the `trial.sh` pre-adoption dated restore (34 tables, 10 pages, 16 versions, run before any drafts or receipts exist) and the 10 named Vitest suites, no command, script, or artifact is recorded for this extra check, so a reader cannot reproduce it from `docs/installed-page-release.md` or the report. Either cite the exact command/test or drop the unreferenced sentence.
