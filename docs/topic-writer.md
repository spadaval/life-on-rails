# Rehearse a topic edit that survives losing its database view

The opt-in `TopicWriter` exported from `scripts/topic-writer.ts` publishes a complete
immutable revision to `refs/lor/topic-pages` before acknowledging the matching
PostgreSQL page view. The normal application never installs or selects it.
The opt-in client adapters exercise the existing API, CLI, editor and readers.
The existing page archive and file Notebook remain independent.

Run this only with fictional content, two dedicated pre-migrated local
`*_test` databases, and a fresh disposable Git directory. No service,
settings, migration, remote, live page, or background job is involved.

## Repeat the rehearsal

Set `trial_source_url` and `trial_rebuild_url` to explicit local URLs of the
form `postgres:///fictional_source_test?host=/absolute/socket/directory`.
They must name different dedicated databases. Prepare the project's schema
independently; this suite neither migrates nor seeds the application. It
clears page rows and its own trial schema in those two databases between
tests, so they must contain no pages you need.

```bash
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1
export PGHOST="$trial_socket_directory"
export DATABASE_URL="$trial_source_url" LOR_TEST_DATABASE_URL="$trial_source_url"
export LOR_TOPIC_SOURCE_URL="$trial_source_url" LOR_TOPIC_TARGET_URL="$trial_rebuild_url"
pnpm test:topic-writer
pnpm test:topic-memory
pnpm typecheck
atelier check
```

The runner uses one worker. Every connection is checked for the requested
database, port and actual Unix socket directory before installing anything.
The writer refuses implicit roots, application defaults, non-test database
names, foreign repositories, unsafe slugs and an enrollment list that differs
from all eligible topics in the fictional fixture. New pages stay with the
original writer. Rebuild accepts an empty selected group beside unrelated
rows and refuses either ID or slug collisions.

`test:topic-memory` runs the existing 21 page/memory/API tests unchanged,
after verifying the pre-migrated source. The ordinary `test:db` global setup
tries to replay migrations when an independently prepared schema has no
matching Drizzle journal, and refuses on an existing enum. This dedicated
config avoids migration; it does not skip the tests or edit that journal.

## Callable interface for client adapters

Import `createTrialRepository`, `TopicWriter` and `TOPIC_REF` from
`scripts/topic-writer.ts`. Supply `{ databaseUrl, repository }` explicitly;
`repository` must be an absolute canonical path. `createTrialRepository(path)`
claims a **new** directory and makes a disposable checkout with a local
marker. It never repurposes an existing checkout. The marker is an operator
contract, not protection against a hostile filesystem owner.

```ts
await createTrialRepository(repository);
const writer = await TopicWriter.enroll({ databaseUrl, repository }, [
  { id: "00000000-0000-4000-8000-000000000011", slug: "topics/airship" },
]);
const { baseline } = await writer.status(); // retain this trusted root commit
const result = await writer.update({
  slug: "topics/airship", base: 4, body: "A fictional airship.\r\n",
  via: "agent", sourceRef: "fictional-thread", note: "Revise the example",
}, "fictional-edit-1");
const page = await writer.read(tx => readPage(tx, "topics/airship"));
await writer.close();
```

The pages and retained versions must already exist. List members sorted by
slug. Enrollment requires ordinary `topics/` pages with no entity, intent
or digest flag. Membership is frozen by both ID and slug. `update` uses
`UpdatePageInput` and returns the unchanged `UpdateResult` shape by calling
`updatePageInTransaction`, the real page mutation inside a caller-owned
transaction. It preserves append formatting, find checks, stale-base details,
no-op, dry-run, diff, warnings and UI amend behavior. Unknown input fields
refuse before publication. Adapters must route only enrolled edits here;
`status().members` gives the fixed group. Other writes use ordinary pages.
The lock covers enrolled IDs. Both history and page queries filter by
those IDs before validation. A concurrent edit or a name that cannot map
to a Git path on an unrelated page does not block the trial.
Subject and digest changes are outside this trial and the database guard
refuses them, including through old processes.

The optional second argument is a stable operation ID, 1–128 ASCII letters,
digits or `:._-`, starting with a letter or digit. Append requires it.
Replacement without an ID still requires the base the editor read. Receipts
bind the page, body/find/append/title, base, author, source and note. `dryRun`
is a simulation flag, excluded from receipt identity; dry runs and no-ops
consume no ID. The writer does not replay command text.

`Refused` errors carry codes for the adapters to map to HTTP 409 / CLI exit 6:

| Code | Caller action |
| --- | --- |
| `already-published` | Reread. `detail.page_id` and `detail.version` identify the original publication, even if UI amend has since removed that retained version. |
| `operation-id-reused` | A different request used this ID; refuse it. |
| `operation-id-required` | Keep the append draft and supply a stable ID before saving. |
| `publication-pending` | The edit is durable in Git but SQL acknowledgement failed. Reconcile, reread and retry only with the **same** ID/request. Detail also names the Git revision. |
| `stale-base` | Keep the draft; reread the supplied current head and reapply deliberately. |
| `topic-writer-unavailable` | Stop affected trial requests until the operator resolves ownership, missing Git, invalid metadata or divergence. |

A transport failure can hide any reply. Keep the original append and ID;
a matching retry reports its publication instead of appending again. Do
not invent a fresh ID or automatically replay an append. A normal save is
acknowledged only after SQL commits. An interrupted UI amend publishes a
new Git commit while the new snapshot renumbers the previous retained head,
just as the editor does today. Both earlier Git commits remain readable.

## Freshness and recovery

`TopicWriter.open(options)` finishes any interrupted enrollment and reconciles
published edits before returning. `writer.ensureFresh()` is a point-in-time
check. For an actual read use `writer.read(tx => ...)`, which reconciles and
holds the database writer lock throughout the callback. Pass its transaction
to ordinary page, history, search and change functions. Read callbacks cannot
write enrolled pages, even when they just reconciled an interrupted save.
Never nest `writer.update` inside `read`, because it needs the same lock.
Direct handlers and trial server reads must also use this gate, including
with jobs disabled. Normal application startup has no pilot registration.

Each request checks the pinned root, single-parent ancestry, complete tree
inventory, membership, metadata, cumulative receipts and exact projected
rows. Missing or changed refs and unexplained database divergence fail
closed. A same-process SQL error after publication cannot make the next
verified reader see the old view as current. A later gated request reconciles
under the same lock; it refuses until that succeeds. Raw SQL reads can see
the last projected state and cannot attest freshness. Drain unconfigured
clients before a rehearsal. Their writes to enrolled pages/history fail.

The test-only `lor_topic_trial` schema persists ownership and the projected
Git ID across processes. Triggers cover inserts, updates, deletes and
truncation, including page-ID/slug moves and history moves. They authorize
only the writer transaction. These are coordination guards for old app
processes, not a security boundary against a privileged database owner who
can drop triggers or deliberately set the writer's transaction GUC.

`TopicWriter.rebuild({ databaseUrl: rebuildUrl, repository }, baseline)`
restores the selected pages, exact retained history and ownership in one
transaction. It reads Git objects, never working drafts. Current bodies are
ordinary UTF-8 `<slug>.md`; earlier retained bodies live at
`.lor/history/<page-id>/<version>.md`. The versioned `.lor/manifest.json`
contains every non-derived page/version field and all receipts. Timestamps
retain PostgreSQL's six digits; CRLF and Unicode bytes are unchanged.
Git ordinal numbers never become page versions. No archive apply or
`git-import` rewrite is used. Search vectors regenerate in PostgreSQL.
Drain the source clients before serving a rebuilt copy. These two databases
are rehearsal copies; never serve concurrent writers from both against the
same private ref.

`writer.reverse()` pauses this writer, reconciles the latest publication,
compares every selected field and atomically returns those **latest** rows
to ordinary writes. It never resets to enrollment. Further calls to this
writer refuse. After reversal, `writer.teardown()` removes only its own
guards/control; it leaves pages, Git objects and the pinned snapshot intact.
A restarted inactive writer refuses. Close handles with `writer.close()`.
Keep the private ref and baseline until the rehearsal has been inspected.

Git uses immutable-object plumbing, compare-and-swap `update-ref`, no caller
index, hooks, filters, inherited Git configuration or remote. Every command
is anchored to an open Git-directory descriptor and checks its original
location. The checkout's HEAD, dirty files and exact index bytes survive.
A failed publication may leave unreachable objects. No cleanup or retry
rewrites them. The `boundary` option is trusted test instrumentation only;
client adapters must omit it.

## Evidence and limits

The isolated writer suite compares complete snapshots with sparse versions 1 and 4,
original microseconds, historical titles/provenance, CRLF, Unicode and links
across the group boundary. It exercises replacements, find, append, dry run,
no-op, UI amend, stale competing editors, receipt retries after later edits
and rebuild, raw SQL writes from another process, ref races, invalid objects,
missing Git, an actual SQL error after publication, a clean-group rebuild,
collisions, unrelated writes and reversal after a later edit. Fresh OS
processes are killed before/after ref publication and after database commit;
an interrupted UI amend also rebuilds both exact retained rows and receipts.
Fresh-process interruption during initial enrollment is covered too. The
unchanged page/memory/API tests (21), focused wiki/merge tests (17), typecheck,
`git diff --check` and `atelier check` passed for the writer work. That work
ran no browser or build; the client trial below adds browser evidence.

The shared [writer core](../scripts/page-writer-core.ts) validates the
published chain and caches immutable objects by Git ID. It reads missing
blobs in batches and reuses unchanged trees and bodies on each save.
The [dated writer](dated-writer.md) uses the same core with a separate
file adapter. This local topic rehearsal covers neither power loss nor
untrusted Git rewrites, remote publication, production activation,
subject changes, live backups or migration.

## Rehearse through existing clients

`src/server/memory/client.ts` supplies explicit routing by database pool and
fixed slug membership. A pool accepts one writer. Run topic and dated
rehearsals separately. Nesting writers would put the final query in a
different transaction from the first writer's pending changes.
Unregistering an old client twice cannot detach its replacement.

A search restricted to entities, intents or observations runs directly
against SQL. A default or mixed search that can include pages must
verify the writer first. A blank query returns immediately.

Nothing in normal startup selects a topic writer. `scripts/topic-clients.ts` opens the topic
writer, checks the actual database/socket of **both** the pool and writer,
loads frozen membership, and registers it. It refuses fault instrumentation
in the server bootstrap. Integration tests bind an instrumented writer directly.

`updatePage` routes enrolled saves through that writer. Revert and take-back
prepare their change under the freshness gate, then save with the head version
they read; a competing write produces the ordinary stale-base refusal.
Unconfigured clients meet the database write guard. New client code translates
that guard to `topic-writer-unavailable`; genuinely old binaries may report a
PostgreSQL error, but still cannot publish a database-only edit. Raw SQL still
receives SQLSTATE 55000.

Page/history/authorship, the complete Notes index/graph/diff/backlinks handler,
local and global search, changes and context hold freshness through their
queries, even with jobs disabled. A collection including the enrolled group
refuses if that group cannot be verified. A direct read or write of an
unrelated page remains available. A raw SQL caller or an unregistered pool
cannot attest freshness; drain those readers before a switch. The existing
archive, file Notebook, generated pages, guidance and operational writes do
not enroll themselves. Digest membership on an enrolled topic refuses.

The API accepts optional `operation_id` on `PUT /api/v1/pages/<slug>`.
`node cli/lor.mjs page update` accepts `--operation-id`. A selected writer
refuses unknown PUT fields before publication. Without a selected writer,
requesting operation-ID guarantees refuses with `operation-id-unsupported`
(HTTP 409, CLI exit 6); calls without the option retain their old behavior.
Append callers retain the exact original text and ID after a lost reply.
They may retry that request deliberately; no adapter retries it automatically.

### Repeat the browser trial without a build

First run the writer/client and unchanged memory suites above, sequentially:
they clear their fictional page fixtures. Stop any earlier rehearsal server.
Keep the explicit source URL, test URL, empty env file and disabled jobs from
those commands. Nothing below prepares a database schema.

1. Run `pnpm exec tsx scripts/topic-client-trial.ts`. It checks the actual
   local test database before clearing its page fixture, creates a fresh
   disposable Git directory, and prints its `repository` and trusted
   `baseline`. Retain both; set `LOR_TOPIC_REPOSITORY` to that repository.
2. Start Vite using `pnpm exec vite --config scripts/topic-vite.config.ts`.
   This configuration refuses builds and implicit databases. It serves only
   loopback port 3983, disables Vite env-file loading and HMR, and injects
   registration into its server-side database module before any route runs.
   Use a clean process environment, a disposable `HOME`,
   `LOR_VITE_CACHE_DIR` outside the checkout, `LOR_PORT=3983`, and
   `LOR_AGENT_TOKEN=fictional-client-token`. Pass only the explicitly selected
   trial/database variables and PATH; do not inherit optional service keys,
   Notebook roots, channel settings or owner configuration.
3. Open `http://127.0.0.1:3983/notes?slug=topics%2Fairship` in an isolated
   browser profile. In that page run
   `await (await import('/tests/topic-client.browser.mjs')).runTopicBrowserTrial()`.
   Save its returned JSON outside the checkout and capture the final screen.
   The module uses the existing CodeMirror editor, server functions and real
   API. Its fetch guard refuses outside origins. The deliberate lost reply
   rejects only after the real save response arrives; persistence is never
   mocked. The only short observation delay checks that no automatic retry
   occurs. Condition waits handle editor/React updates.
4. The result must report `passed: true`, exact drafts after both failure
   paths, UI-amended history `[6, 4, 1]`, final history `[9, 8, 7, 4, 1]`,
   and a page change item naming v9. Reread acknowledges the lost save
   without another edit. The competing agent edit produces a stale-base
   refusal, the exact draft stays in CodeMirror, and the owner deliberately
   chooses it in the existing clash controls before saving. There is no
   textarea on this screen; inspect the CodeMirror document bytes.
5. Also check the disconnected draft regression before closing the tab.
   Temporarily move only the returned disposable Git directory aside and run
   `await (await import('/tests/topic-client.browser.mjs')).runDisconnectedDraftTrial()`
   in the open topic. It must report `passed: true`: both a refused save and
   a refused focus reread keep the exact draft mounted. Restore the directory
   and choose Try saving again; the same draft must then save. Never move a
   serving or ordinary Git repository for this check.
6. Before cleanup, run
   `await (await import('/tests/notes-reread.browser.mjs')).runNotesRereadTrial()`
   and save its returned JSON outside the checkout. It must report
   `passed: true`. Delivery barriers hold completed real head/save responses;
   obsolete successes and errors must not replace a newer autosave, pending
   write, manual read, lost reply or real stale-base clash. The trial checks
   exact CodeMirror drafts, undo while an older read is pending, a lost
   save reply during typing, focus without an uncertain write retry, nonconflicting concurrent edits, owner conflict choices and
   clean/dirty/refused navigation. Only response delivery is controlled;
   every read and write reaches the real server and topic writer.
7. Close the tab and stop the server. With the same explicit environment and
   `LOR_TOPIC_REPOSITORY`, run
   `pnpm exec tsx scripts/topic-client-trial.ts reverse`. It reconciles and
   returns the **latest** pages to ordinary writes, removes trial guards,
   and retains the Git ref and objects. Never clear or reverse a serving DB.

Do not run the ordinary verify-lor `seed`, `up` or full Notes flow for this
rehearsal: their fixed database/port and broad fixture reset differ from these
explicit disposable destinations. This trial follows its editor, evidence and
network-isolation guidance through the real Vite routes, without a build.

### What the client comparison establishes

The client integration suite compares complete public reader results before
enrollment, after enrollment, after an agent replacement, after reopen, in a
rebuilt database beside the cross-linked unrelated page, and after reversal.
It compares title, body, version, provenance, authored-line marks, links,
backlinks, history, diff, both searches, page changes and recent context.
Clock-only `now`/`until` fields and unrelated change providers are excluded.
Version/body, edit timestamps, authorship, search excerpts/rank and change or
recent-context entries legitimately change on an edit; enrollment, reopen,
rebuild and reversal must change none of them. The writer suite separately
compares exact retained SQL fields, including microseconds and CRLF bytes,
and kills fresh processes at publication boundaries.

The tests cover API receipts, CLI requests over real loopback HTTP, dry runs,
missing/reused IDs, stale bases, find, UI amend, append, revert, take-back,
unsupported fields, digest refusal, disconnected Git, same-process SQL failure,
unconfigured clients and unrelated writes. Keep those comparisons, the trusted
baseline, exact fixture enrollment and client draining as prerequisites for
any later real switch. The browser trial also reproduced and protects against a failed focus refresh
unmounting the dirty editor. Pending drafts reread the head in place on focus;
a successful save defers route refresh while newer typing remains. A reread
failure never replaces the editor. The browser trial covers the existing editor; no Android
or production build, live migration, filesystem power-loss claim, out-of-band
Git editing or normal application activation is included.
