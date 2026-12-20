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
owned by the dated publisher. Notes fallback, UI draft handling, comprehensive
client recovery and archive adoption are the following items' work.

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
