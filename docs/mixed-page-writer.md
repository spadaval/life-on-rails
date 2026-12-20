# Read both Git histories in one transaction

`installMixedPageTrial` in `scripts/mixed-page-trial.ts` binds the existing
topic and dated publishers to one consuming pool. It is an explicit disposable
trial, with no serving settings or production boot changes. Ordinary dated
boot and the standalone `TopicWriter` keep their existing contracts.

## Prepare and bind

Enroll fictional, unbound, non-digest topics with `TopicWriter.enroll` and
fictional dates with `DatedWriter.inspect` / `activate`. Use distinct repositories;
the topic repository must be created by `createTrialRepository`, and the dated
repository must have its explicit dated marker. Keep each baseline. Enrollment
remains a separate operator step, never something a read initiates.

```ts
const trial = await installMixedPageTrial(pool, {
  topic: { databaseUrl, repository: topicRepository },
  dated: { databaseUrl, repository: datedRepository, prefix: "Journal", files },
});
const result = await trial.writer.read(tx => readMixedResult(tx));
```

Both URLs must identify the same explicit local `*_test` database and socket
server. The consuming pool must prove the same identity. Jobs and env-file
loading must be disabled. The coordinator verifies active ownership, repository
identity, markers, guards, private chains and disjoint IDs/slugs before returning
a mixed result. A second pool registration refuses. Guard validation checks all
four triggers, their tables, event/timing bits, enabled state and guard function.

`tests/mixed-page-writer/fixture.ts` exports `checkedDatabase`, `clean`, `fixture`
and fictional page IDs/slugs for the following client trial. `fixture` assumes
an empty page baseline; `clean` destroys both trial schemas and all page history.
Use these helpers only with independently prepared disposable databases.

## Read and write selection

`withPageRead` forwards its actual single slug as the optional second argument
to `PageWriter.read`. Omit that argument when a callback can return several
slugs. Mixed reads acquire advisory locks `(190027, 1)` then `(190027, 2)`
**before** any reconciliation, page table read or row lock. They reconcile
topics then dates using the shared publisher, clear each writer's transaction
permission immediately after its repair, and run the callback on that same
transaction. Both locks remain held until the callback commits or rolls back.
Inner readers must use the supplied transaction, never the consuming pool.

An exact enrolled topic verifies only topics; an exact valid date verifies only
dates. Ordinary single-slug readers stay independent. All prefix listings,
including `topics/`, stay mixed because frozen topics and ordinary pages can
share a prefix. New topics remain SQL-owned. Duplicate enrolled-topic creates
return `page-exists`. Valid first day/week creates use the dated publisher.
Mutations retain the writer's operation-ID and stale-base rules.

An unavailable group refuses the whole mixed read. A failed second repair
rolls back the first SQL repair and never calls the reader. Git publication and
dated file installation survive SQL rollback and are reconciled on a later read.
There is no attempt to reverse durable Git or file effects on transaction failure.

## Hooks for the client trial

The result exposes `{ writer, topicSlugs, detach, close }`. `topicSlugs` is the
frozen enrolled set. `writer.readScoped(callback, { topics, dated })` starts a
fresh transaction and verifies only the selected groups. This is a trusted
primitive: the callback must exclude **every** unselected enrolled topic and/or
all `days/` and `weeks/` records from results, graph edges, missing links,
selected views and history. It does not filter arbitrary callback SQL itself.
Never use a scoped transaction to advertise an excluded projection as current.
Do not infer availability from an unknown programming error.

`detach()` removes only this registration. `close()` also closes the coordinator's
own publisher handles; it never ends the consuming pool or reverses ownership.
To reverse topics only, use an operator topic handle, then detach this coordinator
and register only the dated publisher. The old coordinator must refuse mixed
reads and topic writes. Dated files, saved drafts, sessions and history remain
owned by the dated publisher. The following sections cover Notes fallback,
editor recovery and the matched trial. Live adoption remains separate.

## Run serially

Prepare three independent pre-migrated disposable databases: source for all
writer/client fixtures, recovery for topic/dated rebuilds and archive restoration,
and backup for the full dated SQL restore. Do not run these suites concurrently.
Reuse a database only after the previous suite's baseline has been cleared;
archive fixtures also populate operational tables. No suite should connect to
the application's ordinary database.

```bash
export PGHOST="$trial_socket_directory"
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1
export DATABASE_URL="$trial_source_url" LOR_TEST_DATABASE_URL="$trial_source_url"
export LOR_TOPIC_SOURCE_URL="$trial_source_url" LOR_TOPIC_TARGET_URL="$trial_recovery_url"
export LOR_DATED_SOURCE_URL="$trial_source_url" LOR_DATED_TARGET_URL="$trial_recovery_url"
export LOR_DATED_BACKUP_URL="$trial_backup_url"
export LOR_BACKUP_TARGET_URL="$trial_backup_url"
export LOR_ARCHIVE_SOURCE_URL="$trial_source_url" LOR_ARCHIVE_TARGET_URL="$trial_recovery_url"
pnpm test:mixed-page-writer
pnpm test:topic-writer
pnpm test:dated-writer
pnpm test:page-archive
pnpm test:topic-memory
pnpm typecheck
```

The archive suite expects its migration journal to match the pre-migrated schema.
Do not use the full `test:db` setup on an independently prepared database.
The mixed suite uses one worker, real disposable Git repositories and the real
dated file adapter. It checks both pending publication orders, isolated reads,
lost replies, exact sparse history/receipts, both chain failures, second-repair
rollback, lock order, competing saves, callback failure, interrupted recovery in
a fresh process, topic reversal and preservation of a dated saved draft.

## Notes during an outage

The explicit coordinator advertises `notesScope` with its frozen topic slugs.
Only this capability enables mixed Notes fallback. A standalone topic writer
still refuses Notes, and ordinary dated serving keeps its dated-only fallback.
A mixed refusal starts separate transactions: try verified topics with ordinary
pages, then verified dates with ordinary pages, then ordinary pages alone.
Only `topic-writer-unavailable` permits this degradation; other errors propagate.
Each callback filters unavailable members from the index, selected page,
history, diff, graph nodes/edges, connections and missing-target suggestions.
An unavailable slug is never reported as unwritten. Full search, changes and
context still refuse a mixed result; they do not silently return partial data.

Notes shows separate topic and dated banners. A head editor already mounted
for the same slug survives a refresh with its text and merge base. Its history,
authorship decorations and derived connections are cleared while unavailable.
Navigating through Graph, another slug or a numbered version discards that
retained mount. It cannot seed a new editor from an unavailable cached head.
Healthy scoped and ordinary pages can still save. Each editor write keeps its
base, bytes and operation identity until acknowledged or reconciled; a retry
can acknowledge the exact publisher receipt without another version.
A definite refusal of a fresh save releases the old request so replacing
that draft saves only the new text. A refusal during a retry cannot settle
the original lost reply. When a refresh shows the submitted bytes, rebase
any newer draft, including a deliberate undo, on that head. A different
head requires resolving the uncertain request before a three-way merge.
A `stale-base` refusal has already settled the request. If its follow-up
head read fails, retain the comparison separately: another edit can autosave,
and focus or Reread current page can compare without replaying the refusal.
An undo to the previous base still needs that comparison and keeps navigation
blocked until the newer head is resolved.

## Matched recovery trial

Run `pnpm test:mixed-page-recovery` separately after the writer suite, with the
same guarded environment above. It uses source and `LOR_DATED_BACKUP_URL` and
never changes what the existing two-database commands require. Its fixture
contains two enrolled heads and four retained versions before editing. Both
heads and both historical bodies exceed 128 KiB. Versions start at 1 and 4,
with historical titles, CRLF, Unicode and six fractional timestamp digits.
Two identified saves and a later topic save produce topic versions 1,4,5,6
and dated versions 1,4,5.

The fixture drains app writers, saves an owned dated draft and session, and
holds both publisher locks and page-table locks during capture. It combines a
full SQL snapshot and the dated backup artifacts with a private topic bundle
and marker. `MATCHED.json` checks all six artifacts against a separately
retained fingerprint. The trial refuses each of seven missing pieces and an
altered marker before restoration. It removes both source repositories, then
restores to the third disposable database and new repositories. Full page and
version snapshots, including microsecond provenance, must match exactly.
Dated captured files, draft bytes and session must also match. Replaying each
identified save returns its version-5 receipt with no extra version.

After reversing topics, both old topic write handles refuse. The trial detaches
the coordinator, registers only dates, saves an ordinary topic at version 7 and
creates another date. The original date still refuses direct SQL and refuses
an app overwrite of its owned draft. The dated files and session remain exact
through topic reversal. Capture preserves both source indexes and unrelated
writing; the topic private ref remains fixed after the ordinary SQL edit.

This is a **quiescent matched synthetic trial**, not an expansion of the
production dated backup. The normal dated capture has no topic bundle or
matched manifest. Independently captured SQL, a missing private ref/marker,
receipts or draft metadata do not meet this recovery contract. Live membership,
configuration, assistant authority and backup adoption remain separate work.

## Repeat the UI exercise

Use an isolated browser profile only. Do not run a build in the serving checkout.
The lead coordinates the production build separately. All fixture imports and
configuration checks run before application settings or its default pool load.
Use the guarded source environment above and one new explicit directory:

```bash
pnpm exec tsx tests/mixed-page-writer/browser-fixture.ts prepare /tmp/lor-mixed-ui-example
LOR_MIXED_UI_ROOT=/tmp/lor-mixed-ui-example pnpm exec vite --config scripts/mixed-vite.config.ts
```

Preparation resets the **synthetic source** page tables and both ownership
schemas. Do not run it beside a test suite or another fixture using that source.
The UI binds only `127.0.0.1:3985`. Open `/notes?slug=topics%2Fairship`,
`/notes?slug=days%2F2026-12-01`, and the ordinary `/notes?slug=notes%2Fcontrol`.
All start with fictional mixed links. Both enrolled heads start at version 4,
with retained versions 4 and 1. First date creation can use a new `days/` slug.

For each topic and dated editor, type a unique Unicode draft and remember its
CodeMirror instance and exact bytes. Disconnect topics, dates and then both,
one case at a time, **after** server startup:

```bash
pnpm exec tsx tests/mixed-page-writer/browser-fixture.ts outage /tmp/lor-mixed-ui-example topic off
pnpm exec tsx tests/mixed-page-writer/browser-fixture.ts outage /tmp/lor-mixed-ui-example journal off
# Reconnect each with the same command ending in on.
```

Import `/tests/mixed-page-writer/browser-checks.mjs` in that fixture's browser.
After typing, call `rememberEditor(expected)`. Then await
`focusAndCheck(expected, { topics: true, dated: false })`, with the actual
outage combination. It waits for **both** `getNotesFn` and `pageHeadFn`
responses and rendering before checking the same CodeMirror instance, exact
bytes, distinct banners and cleared stale history. An early assertion after
only the head response is insufficient. After autosave refuses, call
`checkRefusedDraft(expected)`. Restore the repository, retry saving and verify
one advance of the version and one copy of the draft. Within the editor's
amend window a new version can replace the previous history entry.
Repeat for both editors with each repository independently and both together.
Also save a healthy scoped editor and the ordinary control during outages.

For a separate clean mount, navigate into Graph and back, to another slug, to
version 1, and freshly to the unavailable slug. `checkNoRemount()` must pass;
the unavailable selection must not be called missing. Inspect the ordinary
control's connections and Graph for absent offline members. Test a completed
save whose response is deliberately dropped, retry with Try saving again,
and compare request bodies: base, body and operation identity must match.
Confirm history advances once. From the original version 4 the retained
versions are 5, 4 and 1. Repeat inside the editing window and compare the
new head number as well as the retained row count.

Test two further cases. After a refusal, replace the draft and restore the
store before saving. Only the replacement may publish. Separately, hold a
successful response, undo the edit while saving, then drop that response.
Dispatch focus and wait for both reads. Check the undo is still in the same
editor. Save it and check the resulting bytes and head. Include the ordinary
SQL editor. Stop the fixture with Ctrl-C and reconnect both repositories
before removing only the chosen fixture directory.

### Repeat the stale comparison regression

The automated regression uses the same guarded source environment above and
an installed Playwright module. In the first shell, choose a fresh fixture
root (the example must not already exist), prepare it, and start Vite:

```bash
export LOR_AGENT_TOKEN=fictional-rrlc-token
export LOR_MIXED_UI_ROOT=/tmp/lor-mixed-ui-notes-stale-example
pnpm exec tsx tests/mixed-page-writer/browser-fixture.ts prepare "$LOR_MIXED_UI_ROOT"
pnpm exec vite --config scripts/mixed-vite.config.ts
```

In a second shell with the same guarded source environment and fixture root,
run:

```bash
export LOR_AGENT_TOKEN=fictional-rrlc-token
export LOR_MIXED_UI_ROOT=/tmp/lor-mixed-ui-notes-stale-example
export LOR_PLAYWRIGHT_MODULE="$playwright_module"
node tests/mixed-page-writer/notes-stale.playwright.mjs
```

`playwright_module` is the absolute path to the installed Playwright entry
module. The runner starts a fresh disposable browser context for each of
`notes/control`, `topics/airship` and `days/2026-12-01`, serially. Every browser
request is restricted to `http://127.0.0.1:3985`; service workers are disabled.
It never starts a server, prepares a database or uses a shared profile.

Each editor receives a real competing write and definite `stale-base` reply,
then loses the completed head response. The checks retain the same CodeMirror
instance and exact text, autosave a further edit, and recover through explicit
reread and focus without resending the refused operation. They also undo while
the stale response is held, recover by reread, save and navigation, and require
a choice before replacing a different head. Lost replies retain the undo.
The Git-backed checks compare exact request payloads across retries and verify
that receipt acknowledgement does not advance the head; only saving the undo
does. They temporarily rename only the selected fixture repository to provoke
a real refusal during retry, restore it, and then lose a retry response too.
The runner restores a disconnected repository even if a check fails.
The browser's pending branch is simulated by changing a completed save's
delivery status to `pending`. The real interrupted publisher boundaries and
receipt replay are covered by `clients.test.ts` in `pnpm test:mixed-page-writer`.
This exercises the Notes editor only. The Review editor and normal serving
configuration use their existing paths.
