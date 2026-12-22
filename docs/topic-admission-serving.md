# Keep SQL neighbors usable when reviewed notes are offline

The application serves additions through the existing installed topic writer.
It never approves, resumes or cancels an addition. A reserved addition makes
that writer's entire group unavailable; the journal remains independent.
The [file command](lor-topic.md), [scheduled backup](topic-admission-backup.md)
and [compiled release exercise](installed-page-release.md) use the same settled
membership evidence. Use the same release inputs for all of them.

## Ownership on every request

Discovery calls the publisher's `discoverTopicEvidence`, which uses
`validateTopicEvidence`. Original installations use SQL format 2 and disk
format 2. Expanded installations, including the first cancelled addition,
use SQL format 3 and disk format 2. The [subject trials](subject-notes.md)
use SQL format 4 with the same disk format. Subject admission remains
test-only. Journal formats remain 1. Missing or altered evidence cannot
downgrade an installation.

Take the topic advisory lock before reading any possible topic member:
every `topics/` slug and every syntactically eligible nested addition. Check
control identity, strict format constraint, canonical member rows, independent
evidence and its digest, active guards, and current page IDs and slugs. Lock
page identities through the read. If the configured disk marker is present,
also verify its installation and history with the publisher. An ID or slug
claim protects both identities. A mismatched pair refuses.

If the topic settings and control are lost or name an older checkout,
the journal settings or matching local journal control can still locate
the newer topic ref or a prepared marker.
Surviving identities there can rule out an ordinary SQL read or save,
including for a page moved under a generated slug. This lookup cannot
select a topic publisher, move a ref or block unrelated phone captures
on the topic lock.

Call application readers on their registered pool. Nested calls can
reuse the coordinator's verified transaction and its omissions. A
standalone publisher's read callback can read exact slugs in its verified
snapshot. A bare SQL transaction establishes neither scope, so page,
person and task readers refuse it. Older registrations, ordinary
listings and direct transaction saves also check surviving membership
before returning a duplicate suggestion or the current body on conflict.

| Evidence and operation | Result |
| --- | --- |
| Healthy settled member | Read and update through the publisher; show its verified relative path and `lor-topic review <slug>` on the first Notes head read. |
| Reserved member, or another member while admission is pending | Refuse direct reads, history and mutations; omit it from Notes. |
| Verified unselected sibling, even during a marker or settings outage | Keep SQL reads, updates, creates and digest operations available. |
| Unverifiable expanded inventory | Withhold possible members, including missing targets. Refuse candidate creation and digest changes. |
| Digest row during inventory damage | Keep reads and ordinary updates if no surviving ID or slug claims it. |
| Bound row during inventory damage | Also require proof that the installation predates subject enrollment. A missing schema or newer Git membership cannot supply it. |
| Root or excluded family, or healthy journal | Keep its existing owner and scope. |
| Reversed expanded installation | Use SQL with matching `off` settings or all topic settings unset. Never replay the frozen history onto newer SQL edits. |

A proven format 2 installation retains its narrower topic scope. A missing
schema with topic settings still configured cannot establish this boundary.
Even with older SQL, verify any present marker and history before treating
a nested page as ordinary. If Git still claims the page, a stale digest or
binding flag cannot make it visible. This read-only check includes a prepared
child and never moves the ref or settles its marker. Read each claim
independently. A missing marker leaves the private Git tip available.
A broken ref or missing tip object can leave the prepared child readable.
A pending approval permits only its recorded parent and the exact approved
candidate. A later Git admission invalidates an older pending SQL copy.

An interrupted ordinary edit can leave two revisions in the publisher
marker while the private ref still names the first. Reading an unrelated
SQL note checks the prepared edit and its parent without advancing the
ref, replacing the marker or changing the files. Partial Notes uses the
same check when topic settings are missing or disagree. It can still
show a verified SQL neighbor. Restore the correct settings and read the
affected note to finish the edit. A retry with its original operation ID
identifies the published version. A pending admission still requires
the operator's exact approval.

A missing original guard table still blocks writes. The original Git
history and surviving control or exact members with intact triggers can
establish the narrower original scope. This keeps other pages readable
and preserves the specific missing-guard refusal on an unrelated SQL save.
If the evidence does not agree, withhold the wider set of candidates.

Only a complete restore of the matched set establishes recovery. A jointly
replaced older SQL inventory and missing newer Git evidence cannot reveal
a past admission. Keep all clients stopped during admission and restore.
Register caller-owned installed pools with `installPageServing`. Ordinary
SQL pools and disposable trial registrations retain their existing behavior.
An older registration cannot bypass installed ownership. It must be drained
and replaced by `installPageServing`; jobs-off and direct handlers use that
same discovery path. The inbox receipt transaction continues using its supplied
probe connection and does not acquire a second pool connection.

Notes selects once per save, then the publisher rechecks ownership under its
mutation lock. A selected read calls `prepareRead` once for each selected
publisher. SQL sibling, partial Notes and inactive paths keep their separate
history verification because they do not prepare that publisher. The old
three-selection Notes path repeated disk and projection checks six times
before the mutation; it now has one preparation and one locked mutation check.

A pool that loses or replaces its registration during discovery refuses
the request. The default pool checks that the coordinator it initialized
remains registered even while shutdown drains an edit. A page moved to
an excluded root or reserved slug can still have an enrolled ID. Check
for that conflict using the caller's connection, the private topic ref
and any prepared child in the marker. A repository can still identify a
claimed page after an older SQL restore, a missing schema or the loss of
the prefix setting. The check can refuse an edit. Only the full publisher
can authorize one. Unrelated pages do not take the topic lock.

Some connection options work in the application but are unsupported by
the publisher. In that case, keep the installed group unavailable. For
conflict checks only, look in the configured repository and the one
identified by the local SQL control. Match the latter to the pool's
Unix socket, the connected database and the server port. Neither this
lookup nor a readable Git tip authorizes a writer. Ordinary inbox saves
continue on their existing SQL transaction.

If a cached publisher changes, release the advisory locks
before closing its pool. An earlier save can still be waiting on that
lock. It verifies the current format inside its own mutation transaction
and extends file protection to the authored tree on the same adapter.
The synchronous `owns` predicate describes only the latest discovery.
Async selection rechecks ownership before dispatch. A retained handle cannot restore
reversed ownership. SQL guards remain the reservation barrier if a normal SQL
selection races with admission. An operation ID is passed only to an actual
publisher; ordinary SQL operations retain their existing contract. Notes can
carry a request identity on an SQL save without inventing a receipt.

The first admission adds `admission_digest` to the SQL control. Shared control
readers project `to_jsonb(control_row)` so PostgreSQL retains one result type
when a prepared pool crosses format 2 to 3. They keep the same singleton,
identity, constraint and evidence checks, including existing `FOR UPDATE` locks.
No query retry or global prepare setting is needed. The two-pool regression
warms a format 2 publisher, pauses an SQL save after selection, reserves the
page from the other pool, verifies the refusal and an available sibling, then
resumes admission and reads/saves the healthy member on the original pool.

## Notes during an outage

Mixed readers, including search, context, API collections and CLI collections,
refuse when a selected publisher cannot prove freshness. Notes can return
a partial page index. [Operational screens](subject-notes.md#what-remains-available-when-a-note-is-offline)
can omit the unavailable page while showing contact or project facts.
Each fallback transaction acquires topic then journal locks,
rediscovers ownership, and locks row identities before choosing exclusions.
A prior successful read or a missing member row is never sufficient evidence.

Omit hidden pages from the index, graph, links, backlinks, history, missing-link
suggestions and file destinations. Outage metadata contains broad candidate
scope and visible exceptions, without listing hidden inventory names. A new-note
path in that withheld scope cannot be offered as a recreation. Healthy historical
Markdown also suppresses destinations to hidden wiki pages.

Keep the mounted editor and exact draft through focus and refused saves. Clear
its cached destination, command and history on refusal even if focus never
changes. A fresh mixed read can then restore available siblings. A separate
file-draft refusal uses the verified page command, including on nested paths.
Fresh navigation or an older version cannot mount a cached hidden head.
A link to the current version opens the live editor with History expanded.
Resolve the link to the page before editing. If another editor saves while
the draft is unavailable, the live editor can show both sides of the conflict
without dropping the draft. Older versions remain read-only. Files remain
drafts until reviewed import.

A missing SQL control or member table with surviving triggers is structural
guard damage. Do not repair or bypass it in serving. The existing
`page-guard-damaged` write refusal remains distinct from a marker/settings outage,
and its refused transaction preserves both text and history.

## Reproduce the checks

Use the assigned three disposable, migrated PostgreSQL 18 URLs, private test
HOME and prescribed Node/PostgreSQL PATH. Set `LOR_ENV_FILE=/dev/null`,
`LOR_NO_JOBS=1` and `LOR_TEST_SKIP_BOOT=1` before importing application modules.
Run database suites serially. The config validates the exact source/recovery
names and socket before loading them.

```sh
node node_modules/vitest/vitest.mjs run --config vitest.installed-page-serving.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.installed-topic-writer.config.ts tests/installed-topic-writer/admission.test.ts
node node_modules/vitest/vitest.mjs run --config vitest.page-archive.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.config.ts --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit
node --import tsx tests/installed-page-serving/admission.playwright.ts
LOR_ADMISSION_HISTORY=1 node --import tsx tests/installed-page-serving/admission.playwright.ts
LOR_ADMISSION_HISTORY=conflict node --import tsx tests/installed-page-serving/admission.playwright.ts
LOR_ADMISSION_SUBJECT=1 node --import tsx tests/installed-page-serving/admission.playwright.ts
LOR_ADMISSION_SUBJECT=1 LOR_ADMISSION_HISTORY=1 node --import tsx tests/installed-page-serving/admission.playwright.ts
LOR_ADMISSION_SUBJECT=1 LOR_ADMISSION_HISTORY=conflict node --import tsx tests/installed-page-serving/admission.playwright.ts
node --import tsx tests/page-guard/notes.playwright.ts
LOR_NOTE_NODE_BIN="$node_bin" bash tests/note-capture/run.sh all
```

The admission browser runner resets only the assigned source fixtures. It uses Vite with
file watching and `.env` loading disabled, strict loopback port 3985, a fresh
home and profile, and requests restricted to that origin. A busy port is a
failure. The runner asserts that the first unavailable save
leaves SQL and Git unchanged with zero receipts, and that retry adds exactly
one version and receipt. In the conflict run, a second client saves before
the editor refocuses. Both edits appear for review. Keeping both produces
two published versions and two receipts in total. On failure the runner
reports SQL/Git versions, marker heads
and private-state revision/pending status without page bodies. Set
`LOR_ADMISSION_TRACE=1` to log the existing publisher/file boundary timestamps
through a fixture-only Vite transform; no publisher source is changed. It moves only the
synthetic topic marker, exercises real storage refusal and recovery, then stops
its own server and deletes its temporary fixture. It does not build or deploy.

Set `LOR_ADMISSION_SUBJECT=1` to attach the two notes to a fictional
person and project. The test visits People, Goals and the Notes graph
before, during and after the outage. To keep screenshots, point
`LOR_ADMISSION_EVIDENCE` at a new directory outside the checkout for
each run. The fixture creates it with owner-only access.

For the separate release owner's production build exercise, run:

```sh
node --import tsx tests/installed-page-serving/admission-browser-fixture.ts
```

Retain the printed synthetic root and start the built application with the
printed environment. The fixture has two admitted nested notes at version 2,
an unselected project neighbor at version 2, original topics and a journal day
at version 4 with sparse 1/4 history. It leaves the fixture intact for that
exercise. Stop its readers before removing that root. These source checks and
the dev browser result do not replace the final production release exercise.
