# Rehearse a topic edit that survives losing its database view

The opt-in `TopicWriter` exported from `scripts/topic-writer.ts` publishes a complete
immutable revision to `refs/lor/topic-pages` before acknowledging the matching
PostgreSQL page view. The normal application never installs or selects it.
API, CLI and editor adapters are the separate `lor-r2pv` item. The existing
page archive and file Notebook remain independent.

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

The 17-test isolated suite compares complete snapshots with sparse versions 1 and 4,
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
`git diff --check` and `atelier check` passed. No browser or build ran here.

This is a bounded local rehearsal, not a production writer. The shared
`scripts/page-writer-core.ts` validates the published chain and caches immutable objects by Git ID. Missing blobs are read in a batch and unchanged
blob/tree objects are reused on publication. The explicit dated operator mode
and required file-adapter contract are in [dated-writer.md](dated-writer.md).
Filesystem durability against power loss, untrusted Git rewrites, remote publication, normal app activation, subject changes and
additional groups are outside this trial. Client routing, API/CLI operation
options, revert/take-back wiring and the browser editor trial remain for
`lor-r2pv`. Do not deploy until those clients all hold the freshness gate,
keep drafts on failure and pass the mission's comparisons. No live backup
or migration has been rehearsed here.
