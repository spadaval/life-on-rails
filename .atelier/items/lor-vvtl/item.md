---
schema: atelier.item
schema_version: 3
id: lor-vvtl
title: Explain when a damaged page guard blocks an unrelated save and verify recovery on a copy
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aa9bfc061-78ab-453e-869d-49d0f360eca1
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T06:45:55.444Z
---

## Goal

If a damaged restore leaves a guard trigger but drops its control or member
table, a save to an unrelated SQL note can fail with PostgreSQL `42P01`.
The reader can still display that note. Give the author a clear refusal
that preserves their latest edit, and let the operator verify a repair on
a copy before replacing anything.

## Ready for review

- [x] Reproduce both missing tables independently for each installed group
  with its guard still present. Distinguish them from a missing setting
  or disconnected file path, which should leave healthy saves working.
- [x] Preserve the mounted draft and return a useful error without exposing
  SQL or paths. Never claim the save succeeded. Verify unchanged history
  and keep unexpected application errors distinguishable.
- [x] Recover the damaged fixture from a complete backup in a new location,
  verify ownership and receipts, and save the retained text exactly once.
  Demonstrate this with the ordinary page and a healthy writer.

## Scope

Cover application refusal and the recovery exercise. Reuse the installation
diagnosis in [lor-jly1](../lor-jly1/item.md) and recovery commands in
[lor-uwx6](../lor-uwx6/item.md). Do not suppress or remove a guard to allow
writes. Never infer missing ownership from visible files or settings.


## Report

A damaged installed guard now refuses with `page-guard-damaged` instead of
exposing PostgreSQL `42P01`. The message identifies the journal or topic guard,
explains that unrelated saves can be blocked, says the edit was not saved,
and asks the author to keep and copy the draft while the operator verifies
a complete matching backup on a separate copy.

[The classifier](../../../src/server/memory/pageWriteError.ts) requires the
missing installed control/member relation, SQLSTATE and the same guard's
PostgreSQL context. An unrelated missing table or application exception
retains its original identity. [Page writes](../../../src/server/memory/pages.ts)
apply it to SQL and installed-writer saves, creates and digest changes.
There is no retry, guard bypass, ownership inference, repair or activation.
The existing Notes refusal handling preserves the mounted editor; no UI
implementation change was needed. The runtime source was frozen at
`8ef6fec5` and reported to the lead before the production build.

### Evidence

The [serving cases](../../../tests/installed-page-serving/serving.trial.ts)
dependently remove topic control, topic membership, journal control and
journal membership. All eight guards remain enabled. A raw SQL write still
gets `42P01`. Ordinary and healthy-writer Notes saves, ordinary creation and
digest changes get the sanitized refusal. All page/version rows remain
unchanged, and ordinary and healthy reads remain usable. Separate existing
settings and marker-outage cases still prove successful healthy saves.
The pure classifier checks and Notes application-error test preserve
unexpected errors instead of reporting them as known storage failures.

The four [recovery cases](../../../tests/page-backup/recovery.trial.ts)
capture complete matching backups with both groups' receipts before damage.
They retain refused ordinary and healthy-writer requests, refuse a new backup
of the damaged source, take the source vault offline and forbid new source SQL
connections. Each restore uses a different database and absent vault, validates
before serving, compares SQL/history and installation identities, and confirms
both prior receipts. Each retained body saves through `saveNote` exactly once
on the recovered copy. An identical installed-writer retry returns its receipt;
an ordinary SQL retry with the original base refuses stale. Neither adds
another history entry. The damaged source stays damaged. The existing fixture
checks unchanged public/Drizzle schema and restores the target migration
journal and sequence exactly.

The [opt-in Playwright check](../../../tests/page-guard/notes.playwright.ts)
passes all four damage cases against local Vite on loopback `:3997`. It holds
a real refused response, types a newer draft before delivering it, and checks
the same mounted CodeMirror and exact latest text after refusal, focus,
manual retry and blocked navigation. Each case performs three refused saves
and compares all public page/history state before and after. No save reports
success. The test uses fresh private HOME, cache and browser profile state,
disables both application and Vite env-file loading and real jobs, denies
off-origin browser requests, and closes its own browser/server. This is a
development-server check; it makes no production-build claim.

[The recovery runbook](../../../docs/page-guard-recovery.md) explains the
structural-damage distinction, preserving browser text outside the backup,
verified offline restore, receipt retries and ordinary SQL's stale-base
semantics. It does not authorize replacing a live installation. Existing
release documents and the lead's production fixtures remain untouched.

All checks ran serially with installed Node 22/PostgreSQL binaries, an empty
env file, private test HOME and the assigned exclusive synthetic socket and
three disposable databases. No database was recreated or migration replayed.

| Check | Passed |
| --- | ---: |
| Installed page serving | 38 |
| Page backup | 53 |
| Page archive | 34 |
| Dated writer | 110 |
| Installed topic writer | 78 |
| Topic writer | 27 |
| Mixed writer | 37 |
| Mixed recovery | 1 |
| Existing memory | 21 |
| Pure suite | 446 |
| Vitest total | 845 |
| Mounted Notes Playwright cases | 4 |

`node node_modules/typescript/bin/tsc --noEmit`, `git diff --check` and
`atelier check --staged` pass. The checklist is complete. The item started
from local main `134fd33084b2`, remains on `lor-vvtl`, and is submitted locally.
No protected serving/release files were edited. No live services, real data,
outside network, other agents, builds, pushes, merges or reviews were used. Independent review
and the production exercise remain with the lead.
