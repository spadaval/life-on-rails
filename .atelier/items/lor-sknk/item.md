---
schema: atelier.item
schema_version: 3
id: lor-sknk
title: Serve day and week edits through the ordinary clients and prove a reversible switch
status: approved
mission: lor-wogz
labels: []
priority: medium
blocked_by:
- lor-dwp5
- lor-r2pv
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A0e61f4e5-802d-443a-b334-cfbf2a6a389f
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A1cf1dd7e-8efc-4c50-b0c4-e9a0334000d0
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T20:06:53.160Z
---

## Goal

Use the normal clients to work on a day and a week after switching the
originals. Demonstrate recovery before anyone uses the operator command.

## Ready for review

- [x] Wire the explicit dated mode through the shared page and read
      boundaries from lor-r2pv. Check serving startup, direct handlers,
      jobs-off fixtures and the older unconfigured process. No automatic
      enrollment at boot. Verify normal behavior when disabled.
- [x] Exercise the nightly page commands, a day read, a first weekly
      Review save and an edit, Notes, search, history, links, context
      and changes. Compare every consumer and control in decisions.md,
      including untouched brief readers. Show the editing destination.
- [x] Use focused browser tests for Today, Review and Notes. Drive a
      stale version, lost reply, external editing session, blocked save
      and recovery with exact draft preservation. Prove a second edit
      during an unavailable view cannot overwrite earlier work.
- [x] Exercise the complete operating guide on synthetic data. Include
      drain, freeze, restore verification, final delta, app and file
      edits, new dates, interrupted writes, rebuild, fresh backup and
      restore, reversal and a later database edit. Compare counts, bytes,
      ownership, references and controls after each phase.
- [x] Update the product spec, operator settings, CLI and runbook. Check
      disposable launcher isolation. Run unit and database suites,
      focused writer and browser trials, typecheck and repository checks.
      Record production bundle verification separately before adoption.
- [x] Exercise first creates through the real nightly CLI and POST with
      and without an ID, and Review at an ISO week-year boundary. Drop
      replies and retry. Confirm one version and one page per date.
- [x] Keep simultaneous browser and editor drafts across a focus refresh
      and refused save. Test an unavailable dated view alongside a working
      brief and unrelated page. Assert JSON day bytes and trimmed display
      separately. Prove stale commands fail after reversal.

## Scope

Integration and evidence only. No real page contents, host configuration,
outbound delivery, operator activation or changes to unrelated writers.


## Report

Ordinary Notes now remains readable and editable when dated storage or settings
refuse verification. Notes reports the unavailable subset and excludes dated
rows from the list, graph, history and connections. A previously mounted dated
head editor keeps its draft, while its surrounding metadata refreshes on focus.
A fresh dated URL says unavailable rather than missing. No cached dated index
is reused as a fresh result. Non-regular file refusals use the same scoped view.

Review now receives structured saved, refused and publication-pending outcomes.
A known pre-publication refusal releases the attempted payload so the next save
uses current typing. A lost transport reply or pending publication retains the
original bytes and operation ID. Confirming an earlier draft explicitly says
newer typing is unsaved. Comparing a newer head updates both its version and
saved-body baseline and returns focus to the editor, preserving a draft that
matches the former base across the next focus refresh.

Incorrect dated settings no longer terminate ordinary boot. Dated serving still
requires an explicit matching `DATABASE_URL` before opening its pool or vault.
The implicit-default boot cases replace the entire client module with mocks;
they never connect to the ordinary live default. Existing database and launcher
safety checks remain intact. Malformed daily and weekly slugs return bad-input
before SQL writes. Both topic and dated SQL ownership guards translate to a
clean refusal at application create/update boundaries; direct SQL still fails
with SQLSTATE 55000. Dated POST rejects unsafe unknown fields. The existing
nightly `mail_id` context remains accepted for create/update, legacy creates
still use slug uniqueness, and ordinary callers keep their existing behavior.

Local `main` (including lor-pyzf) was merged into this branch with `git merge
--no-ff main`. The real `lor-journal` facade was used for browser file claims,
review, import and release. Findings 1-fkxc.1 through .5 are addressed, including
the deferred strict-create finding. No review finding is rebutted or left for
later.

### Validation

All tests use `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1`. The dated/topic suites use
only the assigned pre-migrated source, restore and backup databases, with
`LOR_TEST_SKIP_BOOT=1`, explicit matching source variables and the assigned
socket. No migrations ran on those three databases. The ordinary database suite
uses only the separate `life_on_rails_test` database on its assigned system
socket; migrations and resets are allowed there.

- `pnpm test:dated-writer`: 91 tests, including lor-pyzf, five mock-only implicit
  boot cases, wrong/partial explicit boot settings, secondary-pool/raw SQL
  guards, malformed dates through API/CLI/direct helpers, strict create typos,
  valid legacy CLI mail context, ordinary callers, scoped Notes, known weekly
  refusals, pending publication and corrected retry bytes. The final focused
  `clients.test.ts` rerun also passes all 10 cases after checking that the
  ordinary-only fallback preserves the separate topic trial's freshness gate.
- `pnpm test:topic-writer`: 27 tests.
- `pnpm test:topic-memory`: 21 tests.
- `pnpm test --maxWorkers=1 --no-file-parallelism`: 425 tests.
- `pnpm test:db`: 294 tests.
- `pnpm typecheck`, `git diff --check` and `atelier check`.

The focused Vite browser fixture on loopback 3979 was driven through T3 preview
with real text/button input. Its committed assertions and the repeatable
sequence are in `tests/dated-writer/browser-checks.mjs` and
`docs/dated-writer.md`. The trials proved the exact review reproductions:
corrected bytes after a refused save; a reverted v1 draft compared against v2,
then focus and save; byte-identical lost-reply retries and the earlier-draft
notice; and current typing after a file refusal. Notes trials proved a second
mounted offline draft, no cached dated metadata after focus, fresh ordinary
Notes reads/edits and old versions, brief reads, a graph containing only ordinary
nodes, fresh dated history refusing without a missing-page claim, and past
Today reporting unavailable. A simultaneous browser/external draft was imported
with `lor-journal`, explicitly kept on both sides of the clash, and saved with
both texts intact. A later mounted offline draft also saved after recovery.
The fixture process and both preview tabs were closed before the suites reused
the databases. Synthetic browser assertions and suite logs were retained under
the private local evidence directory handed to the coordinator, outside Git.

The full writer/vault suites repeat the original frozen inventory, drain,
independent SQL restore, final delta, later app/file edits, interrupted
publication, exact rebuild, fresh backup/restore and reversal trials. They
compare retained rows/provenance, controls, ownership, references and exact
body/recovery bytes; a later ordinary SQL edit leaves the frozen Git ref alone.
The existing day JSON versus trimmed Markdown, first weekly ISO-year boundary
save, history/amend/revert/take-back, search/context/changes and independent
brief-reader checks remain covered.

### Production verification still owed

The coordinator owns boat and the final production bundle. Rebuild from this
submitted tree, then repeat the expanded Production bundle gate in
`docs/dated-writer.md`: scoped Notes during disconnect and wrong/partial explicit
settings, corrected Review saves after refusal, reverted comparison bases and
lost replies with later typing. Never unset `DATABASE_URL` on an executable
fixture or bundle to simulate the ordinary default; use the mock-only boot
suite for that case. No heavy build, production data, service configuration,
outbound delivery, push, merge onto main, or delegated agent was used here.
Independent round-two review and the coordinator's production verification
remain before adoption. The prior hardware power-cut, network-filesystem and
unsaved external-buffer limits are unchanged. No preserved originals were
cleaned up.

### Responses

- 1-fkxc.1: fixed in 108c5058554af6ab2373d995a48be6544a1176fb
- 1-fkxc.2: fixed in 108c5058554af6ab2373d995a48be6544a1176fb
- 1-fkxc.3: fixed in 108c5058554af6ab2373d995a48be6544a1176fb
- 1-fkxc.4: fixed in 108c5058554af6ab2373d995a48be6544a1176fb
