---
schema: atelier.item
schema_version: 3
id: lor-quzl
title: Keep unrelated notes available when the reviewed files are offline
status: changes_requested
mission: lor-ovu6
labels: []
priority: medium
blocked_by:
- lor-prmg
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A1b18fb3c-c170-4582-bf89-788b934eb2d5
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:36.690Z
---

## Goal

Let the application serve an expanded installation without leaking a
reserved or stale page. Keep unselected siblings and the journal usable
through a publisher outage.

## Ready for review

- [x] Use `validateTopicEvidence` in discovery, including cold selection
  with SQL format 3 and disk format 2. Check the
  [accepted formats](../../missions/lor-ovu6/decisions.md#accepted-storage-formats).
- [x] Replace the interim serving refusal using the shared dispatch
  contract. Exercise scopeFor, select, owns, update, create and digest
  dispatch for reviewed, reserved, unselected and uncertain non-topic
  slugs. Use locked ID and slug evidence on the first read and in Notes
  fallback. Test confirmed digest and bound rows under membership damage.
  Never expose a stale link or offer to recreate a hidden page.
- [x] Use the verified inventory for cold and warm starts, exact operations
  and mixed reads. Exercise active, pending and reversed ownership, stale
  handles, lost settings, missing markers and damaged membership. Test
  client races in separate pools.
- [x] Verify Notes, API, CLI, history, search, graph, context, links and
  digest checks. Keep the mounted draft through focus and a refused save,
  with no stale destination, missing-link recreation or authority change.
  Show the correct edit command on the first healthy read.
- [x] Retain the frozen installation and dated-only behavior. Test an
  ordinary SQL edit and journal save during a note outage. Keep structural
  guard damage distinguishable. Run focused and regression tests and
  typecheck.

## Scope

Own application serving, the destination and Notes refusal paths. Use
the publisher's verified evidence. Keep installations, automatic jobs,
operational owners, assistant role selection and file admission out of
serving.

## Report

### First submission

An admitted or reserved note no longer hides an unselected SQL sibling during a
publisher outage. Discovery uses the shared evidence contract under the topic
lock, checks current IDs and slugs, and keeps the journal independent. Notes
omits unavailable rows, links, history, destinations and recreation offers without
listing hidden inventory names. Its mounted editor retains the exact draft.
[The serving contract](../../../docs/topic-admission-serving.md) records the
scope, recovery behavior and reproducible commands.

A two-pool race exposed PostgreSQL `0A000`: adding the format 3 control column
changed a cached `SELECT *` result type. The lead authorized the narrow shared
reader change in `topic-admission.ts` and `page-writer-core.ts`. Their JSON control
projection keeps one result type, the same strict checks and the same row locks.
The regression warms format 2, reserves from another pool after SQL selection,
checks the refused write and available sibling, resumes admission, then reads and
saves the member on the original prepared pool.

Notes now selects once per save before the publisher's locked mutation check.
Selected reads prepare each publisher once. SQL sibling, fallback and inactive
reads retain their separate disk check. Regression assertions protect that probe
count, direct coordinator calls, stale ownership and closed registrations. The
root inbox still uses its supplied transaction probe. Mixed and topic trial
regressions also caught an over-broad legacy registration refusal; the final
condition preserves caller-owned disposable pools and still drains stale
installed registrations.

Validation uses only the assigned disposable PG18 databases, private test homes,
an empty env file and disabled jobs. All commands run from the repository root,
using the prescribed Node/PostgreSQL PATH and expanded source/target URLs.

- `node node_modules/vitest/vitest.mjs run --config vitest.installed-page-serving.config.ts`: 57 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.installed-topic-writer.config.ts`: 140 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.mixed-page-writer.config.ts`: 37 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.topic-writer.config.ts`: 27 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.dated-writer.config.ts`: 110 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.topic-memory.config.ts`: 21 passed.
- `node node_modules/vitest/vitest.mjs run --maxWorkers=1 --no-file-parallelism`: 474 passed.
- `LOR_NOTE_NODE_BIN="$node_bin" bash tests/note-capture/run.sh all`: passed its
  typecheck and all four suites, with 47, 11, 3 and 49 passing checks. Its own
  disposable fixture proves the receipt transaction and legacy capture paths.
- `node --import tsx tests/installed-page-serving/admission.playwright.ts`: passed
  with the original 20-second bound. The real refusal and retry submitted twice,
  added one version and one receipt, and passed the draft, focus, destination,
  history, sibling, journal and hidden-link checks. The untraced retry took
  11,140 ms. Its first refused submission left SQL/Git unchanged with no receipt.
  The final code also passed with `LOR_ADMISSION_TRACE=1`, at 13,586 ms for retry,
  confirming the existing publication boundaries without a second publication.
- `node node_modules/typescript/bin/tsc --noEmit` and `git diff --check`: passed.

The 57 serving and 140 installed checks ran at `e3528150`. The later mixed,
topic, dated, memory, pure and capture runs checked the final client-only trial
compatibility adjustment at `fef91576`.

The initial Vite timeout was a publication already recorded in Git while SQL
projection had not completed. Repeated serving selection and disk preparation
multiplied the existing per-note protection work. The duplicate probes are removed;
the lead owns the remaining protection cost separately. The production build and
assembled release exercise belong to the lead. No deployment, merge or push was
performed. The author helper, scheduled command, installation policy, Android,
the owner’s Markdown files and private configuration were not changed. Shared
control-reader edits are limited to the prepared-result-shape cause described above.

Implementation commits: `1959b7a3`, `e3528150`, and `fef91576`. The last was the
first submission’s application input; the following record commit only completes this report.

### Second submission

The first submission could wait forever for a previous publisher to close.
A save already using that publisher needed the topic lock held by the reader
waiting for it to close. In `27ccccb0`, the reader releases its transaction
before draining replaced publishers, including when the read fails. An edit
on an earlier handle rechecks current ownership and protection under its
own lock. The same revision aligns `owns` with the last discovery, checks
the disk inventory even during a settings outage, and gives a draft refusal
the correct review command. Async selection still verifies each operation.

Several additional failures appeared when a database alone was restored
or the app shut down during a read. I also merged main through `5ac4eb5a`
for the reviewed helper, protection and backup changes.

- `4081185f` and `bbd785dc` check the installation during shutdown, compare
  older and pending SQL states with surviving Git claims, and follow the page
  ID even if its slug moved outside the usual families. A prepared admission
  stays pending. Serving cannot publish it.
- `5afb4300` and `8f595378` check the private ref and marker independently.
  A broken ref or missing object cannot hide a readable prepared child.
  A surviving local control can identify a conflicting Git claim when the
  application URL has extra options and publisher settings are missing.
  Such a claim can withhold a page. Only full publisher verification can
  authorize an edit there. I reproduced both damaged-ref failures and both
  option-only failures before the fixes. A genuine phone inbox still works
  on a single caller connection.
- A refused save now clears its stale file destination, command and history
  without a focus event. The current History link keeps the live editor when
  another editor publishes during the outage. A truly historical version
  remains read-only. Unrelated file changes triggered full page reloads in
  the Vite test. `058bf6c1` disables watching and hot module replacement in
  that fixture only. It leaves the shipped app and the wait bounds unchanged.

#### Checks at `8f595378`

I used synthetic fixtures, PostgreSQL 18 on private Unix sockets, a fresh
home, disabled jobs and `LOR_ENV_FILE=/dev/null`. I ran the database suites
serially with the three distinct test roles. The browser runs used a separate
copy of the same sources, a private cluster and loopback.

- `node node_modules/typescript/bin/tsc --noEmit` passed. Using the Vitest
  commands above, installed serving passed 90 tests, installed topic writer
  158, dated writer 110, mixed writer 37, earlier topic writer 27 and topic
  memory 21. `vitest.config.ts --no-file-parallelism` passed 475.
- `vitest.page-backup.config.ts` passed 87 tests including locale recovery.
  `vitest.page-archive.config.ts` passed 34 immediately after installed
  writer and again immediately after backup. The fixtures used disk-backed
  temporary storage. `bash tests/note-capture/run.sh all` passed typecheck
  and 110 tests.
- `node --import tsx tests/page-guard/notes.playwright.ts` passed the four
  missing-control and missing-member cases. With
  `node --import tsx tests/installed-page-serving/admission.playwright.ts`,
  the usual editor and `LOR_ADMISSION_HISTORY=1` each kept the same draft
  and editor through refusal and retry. Each submitted twice, adding one
  version and one receipt. With `LOR_ADMISSION_HISTORY=conflict`, a second
  editor advanced the head. **Keep both** preserved both changes with two
  new versions and two receipts in total.

Keep operators and earlier transactions drained during admission or restore.
If both the SQL inventory and all accessible Git evidence are replaced,
the reader cannot infer the lost history. Use a matched backup. These
checks cover application serving. [The release exercise](../lor-ylym/item.md)
owns the integrated production and recovery decision. No live enrollment,
service change or permission change was part of this submission.

### Responses

- 1-tm55.1: fixed in 27ccccb064713b8a14c017703c0eacddf2fc4c40
- 1-tm55.2: fixed in 27ccccb064713b8a14c017703c0eacddf2fc4c40
