# Restore wiki history without approving a different assistant

The fictional exercise restores 14 pages and 28 retained versions exactly.
That establishes page recovery, not permission to change a writer or the
assistant. Selecting `agent` by slug does **not** authenticate its body.
Both real context readers consume an altered imported body. Existing
subject UUIDs also pass restoration when their meanings have changed.
Neither copy is suitable for adoption without independent reconciliation.

This is the remaining-wiki exercise for
[lor-6a6z](../.atelier/items/lor-6a6z/item.md), under the
[mission's restoration contract](../.atelier/missions/lor-kpru/decisions.md).
It complements [page archive](page-archive.md) and does not activate a
publisher. No production behavior, role, membership or live setting changes.

## What was proved

[The fixture](../tests/page-archive/remaining-wiki.fixture.ts) independently
pins the approved fictional role as `approvedRole`, including CRLF and the
final newline, and the exact four-slug `approvedDigest` list. These constants
are not read from the archive being evaluated. They are a reproducible test
approval, not approval of any real assistant page.

[The recovery tests](../tests/page-archive/remaining-wiki.test.ts) compare
original SQL with restored SQL for every enrolled head and retained version:
IDs, slug, current and historical title/body, both subject columns, digest
membership, head/version integers, timestamps with six fractional digits,
writer, source reference and null/empty notes. Versions 1 and 7 stay sparse;
Unicode, labelled links, citations and CRLF survive. Every public operational
table is compared before and after recovery. These operational rows are
prepared independently, not restored by the page archive.

The actual `getContext` and `taskContextMarkdown` readers produce equal
results on source and recovery SQL at the same clock time. Digest selection
loads `agent`, `me`, `messaging-rules`, then `notes/digest`. An ordinary
non-digest note contains competing role instructions; neither reader selects
its body. Task context selects `agent` directly and includes the bound
project and waiting-on person's pages. It does not include all digest pages.
Removing `agent` from digest membership removes it from `getContext` but
does not remove it from task context.

A third disposable copy starts from that same baseline. A descendant Git
edit changes only `pages/agent.md`, including a claim that the file approves
itself. The existing archive apply accepts the edit and appends version 8
with `git-import`, null source reference and both Git IDs in its note.
**Both context readers then return the changed role.** Digest membership
still matches. The test-only independent byte/membership check returns
false and explicitly refuses adoption. The successful copy continues to
match original SQL and the independent role pin. No model evaluates either
prompt; no file can supply its own approval.

Seven independent damaged archives refuse: missing entity, missing intent,
an entity binding whose UUID exists only in `intent`, the converse, dual
binding, duplicate entity binding and duplicate intent binding. The first
four hit foreign-key refusal; the last three hit archive validation. No page,
version or operational change remains, and the original baseline still
restores. Correct UUIDs with an `org` where a person was intended and a
`task` where a project was intended are accepted. Task context exposes the
mismatched page associations. A successful byte comparison cannot establish
subject meaning; compare operational kinds and identities independently.

## Ownership and adoption decisions

Archive group is accounting. Authoring group, digest inclusion, operational
binding, runner consumption and role authority are separate decisions.

| Page or record | Authoring/accounting group | Digest and subject | Consumer and authority | Before changing its writer |
| --- | --- | --- | --- | --- |
| Ordinary `notes/ordinary` | Authored, SQL | Not digest; unbound | Ordinary text; competing instructions do not select a role | Explicitly enroll; preserve edits, history and links. |
| Nested `topics/outer/inner` | Authored, SQL in this fixture | Not digest; unbound | An eligible shape alone does not enroll it | Existing topic ownership remains frozen to its explicit member set. |
| `notes/digest` | Authored | Digest; unbound | General context includes its body | Preserve owner-approved membership and independently approve guidance bytes. |
| `agent` | Guidance | Digest here; unbound | Both context readers load it; all unattended launch contracts request it | Pin approved bytes separately. Changed imported text blocks adoption even when slug and membership match. |
| `messaging-rules` | Guidance | Digest here; unbound | General context; instructions remain prose | Reconcile guidance and delivery policy separately; importing it grants nothing. |
| `me` | Authored | Digest here; unbound | General context, after `agent` | Preserve independent approval and membership. |
| `people/fiction` | Authored | Entity UUID; not digest | Task context selects it through waiting-on entity | Require the correct existing entity table, UUID and intended person. |
| `projects/fiction` | Authored | Intent UUID; not digest | Task context selects it through the task's parent | Require the correct existing intent table, UUID and intended project. |
| `inbox` | Inbox | Not digest; unbound | Phone Note appends through the SQL page writer | Reconcile uncertain appends before draining/changing the writer. History is not a retry receipt. |
| `days/2026-12-19` | Daily | Not digest here; unbound | Dated consumers; ordinary SQL restoration only in this exercise | Keep the dated publisher's distinct recovery and draft contract. |
| `weeks/2026-w51` | Weekly | Not digest here; unbound | Weekly review and dated consumers | Preserve stale-base edits and dated ownership; archive recovery does not activate it. |
| `briefs/2026-12-19` | Brief, generated by the morning runner | Not digest here; unbound | Today, phone and wall; runner writes the page before delivery | Keep its generated writer and delivery reconciliation separate. |
| `future/unclassified`, `generated/unclassified` | Unknown | Not digest here; unbound | Exported/restored, no ownership inference | Review both explicitly. A `generated/` prefix does not prove who writes it. |
| Captured task / legacy ask | Operational intents, outside archive | Assignment/queue is not digest or a page binding | SQL tasks; legacy ask queues an agent task | Full operational backup and request reconciliation; a page archive cannot recover them. |
| Current phone Ask Agent | T3 thread, outside archive | No LoR page membership | Direct `connection.launch`, distinct from legacy `/device/capture` ask | Preserve T3 assignment and acceptance evidence; no assistant starts in this trial. |
| Pending file capture | Browser checkpoint, outside archive | No page row/version until separately submitted | Exact pending bytes and newer draft are distinct | Restore the folder/key/draft state, inspect the attempt with the file-check path and reconcile before submitting. |

Source contracts:
[archive classification and restoration](../scripts/page-archive.ts),
[general context](../src/server/memory/context.ts),
[task context](../src/server/graph.ts),
[page append/history](../src/server/memory/pages.ts),
[device capture](../src/server/device.ts),
[dated ownership](dated-writer.md),
[file capture recovery](notebook-capture.md).

## Runner and server boundaries

[Contract checks](../tests/page-archive/launch-contract.test.ts) read all four
shell runner sources without executing them. They exercise the common
workspace resolver and the actual server launch/handoff functions with
`execFile` replaced by an in-memory recorder. `spawn` and `spawnSync` refuse,
and network fetch refuses. No shell launcher, CLI, account, provider,
delivery transport, listener or service is started.

All four runner paths source [the shared model](../runner/model.sh), currently
`gpt-6.3-astra`, and pass it explicitly. Mail does so in `run-agent.sh`.

| Entry | Inputs traced | Contract checked / remaining limit |
| --- | --- | --- |
| [Morning brief](../runner/brief.sh) | Common role, configured workspace, current `agent` and context requested in prompt | T3 boundary; write `briefs/YYYY-MM-DD` before `lor message`. Source contract only, no model compliance or delivery claim. |
| [Nightly](../runner/nightly.sh) | Same common role and workspace; nightly instructions on `agent` | T3 boundary. No reconstruction, assistant or scheduled timer runs. |
| [Mail](../runner/mail.sh) and [headless run](../runner/run-agent.sh) | Pending mail, current `agent`, common role/workspace, registered mail provenance | Codex boundary and handled acknowledgement path identified. No mailbox, provider or shell execution. |
| [Work](../runner/work.sh) | Reserve/begin identity, common role/workspace, `agent`, task context when a task exists | T3 boundary and finish/ask/interruption contract identified. No reservation or work execution. |
| [Server new thread](../src/server/channel/channel.ts) | `assistantRole` prepended to job; physical configured directory | Actual function calls only the recording stub; credential variables are absent from child env. |
| [Server channel handoff](../src/server/channel/channel.ts) | Existing `LOR_CHANNEL_THREAD` and inbound text | Stub receives `thread send`, without a new workspace or role preamble. An existing thread is not reinitialized by changing a directory. |

[Shared launch settings](../runner/launch.mjs) resolve a physical directory;
process setting overrides env-file setting. Empty and absent settings restore
the default under the disposable home. Relative paths refuse. None of these
choices verifies the `agent` body's approval or tells a model to obey it.
Static runner checks do not prove end-to-end shell execution.

## Capture is not a recovery receipt

[Capture tests](../tests/page-archive/capture-recovery.test.ts) trace the actual
phone [Note chip](../android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt),
[save path](../android/app/src/main/java/com/spadaval/lor/quicksend/QuickSend.kt)
and [JSON request](../android/app/src/main/java/com/spadaval/lor/net/LorClient.kt).
They pass fake `Request` JSON to the real `deviceCapture` handler; HTTP routing,
authentication, Android execution and UI behavior are not exercised.

A lost Note reply followed by the same request appends the text twice,
creating versions 8 and 9 after retained versions 1 and 7. Both keep the
phone's `ui` provenance. The phone's in-memory sending flag does not give the
server a durable request identity. This direct capture path does not use
the sensor [SQLite queue](../android/app/src/main/java/com/spadaval/lor/data/Queue.kt).
Repeated task requests similarly create distinct intents. Legacy `ask`
creates an agent-assigned queued intent; the current phone Ask Agent takes
the separate T3 path. An archive made after operational captures restores
only pages, and demonstrably omits those captured tasks.

A real `NotebookDrafts` checkpoint retains different pending-attempt and
newer draft bytes across SQL recovery. Reading it submits nothing and adds
no page version. The existing file/draft suites separately verify file
comparison and draft recovery. Before changing capture ownership, drain
writers, retain pending attempts, compare accepted content and reconcile
each uncertain request. A durable operation identity and acceptance receipt
would require separately scoped product work. Do not blindly replay appends
or treat a browser checkpoint as committed page history.

## Reproduce on disposable databases

Use three distinct, pre-migrated disposable PostgreSQL 18 databases on a
dedicated local Unix socket. Supply your own locator variables; do not use
an installation or shared test database. These focused tests truncate every
public table in those three databases and create temporary private archives,
then remove only their own temporary directories. They never migrate,
change cluster settings, use `test:db` or start jobs.

```bash
export PGHOST="$wiki_socket"
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1
export LOR_ARCHIVE_SOURCE_URL="$wiki_source_url"
export LOR_ARCHIVE_TARGET_URL="$wiki_recovery_url"
export LOR_ARCHIVE_BACKUP_URL="$wiki_backup_url"
export DATABASE_URL="$LOR_ARCHIVE_BACKUP_URL"
export LOR_TEST_DATABASE_URL="$DATABASE_URL"
pnpm exec vitest run --config vitest.page-archive.config.ts \
  tests/page-archive/remaining-wiki.test.ts \
  tests/page-archive/capture-recovery.test.ts \
  tests/page-archive/launch-contract.test.ts
pnpm exec vitest run --maxWorkers=1 --no-file-parallelism \
  tests/notebookDrafts.test.ts tests/notebookFiles.test.ts tests/notebookGit.test.ts
pnpm typecheck
```

The focused proof has 17 checks: 11 wiki/role/binding, 3 capture and 3 launch
contract checks. Run the full archive suite serially with the same variables
using `pnpm exec vitest run --config vitest.page-archive.config.ts` for the
pre-existing archive/connection regressions too. Those older fixtures also
migrate their explicit source/recovery databases. No claim here covers a
real backup, second writer, browser/phone, real runner or adopted role.
