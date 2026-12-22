# What a subject note can change

A file edits a note's text. It cannot attach that note to somebody else.
LoR still owns the contact or project, the current relationship and the
decision to merge or delete.

An existing attachment can move into the topic history only through
[review and reservation](#review-and-reserve-a-linked-note). The
[ordinary command](topic-admission.md) accepts unbound pages. Neither
a web edit, a contact merge nor a file import can admit a new page.
Keep the application, helpers and scheduled backup on the same release.
The first reservation requires [matched recovery](topic-admission-backup.md#restore-a-contact-or-project-note)
even if the operator later cancels it.

## Three views of the same page

Imagine the operator approved the note about Pilot A. A later merge
transferred it to Pilot B while a published edit was waiting for SQL.

| Compare | Required identity and content |
| --- | --- |
| Original review | Pilot A's table, UUID, kind, exact creation instant and label. Keep the linked page and every retained version, with both binding columns as reviewed. |
| Git history | The marked child adds precisely the reviewed text, with both binding columns null in the page entries. The embedded approval stays unchanged. Each later edit keeps both columns null. |
| Active SQL | The verified transfer now names Pilot B. Check B's actual row and the actual page link before comparing text. Replaying the edit writes text with B still attached. A missing SQL page stops replay. |

The [shared comparison](../scripts/subject-links.ts) checks identity,
slug, digest eligibility and the expected links before copying a
snapshot. Only the two link columns in that copy are cleared. It uses
microsecond UTC strings from PostgreSQL. A one-microsecond difference
with the same UUID breaks identity. A label change after reservation
does not. Neither a name nor a provider contact ID can establish identity.

Reversal freezes Git and hands the whole publisher back to SQL. Later
links, text and versions in SQL are independent of the frozen history.
Git alone cannot prove which transfers or detachments were committed.
A Git-only rebuild therefore refuses before writing the group. An initial
cancellation has no Git child and requires independent SQL evidence too.

## Review and reserve a linked note

Complete the [compiled exercise](installed-page-release.md) and restore
a current matched backup to a separate empty database and checkout
before changing ownership. Follow the [drain and exclusion rules](topic-admission.md#review-and-reserve)
for every writer, helper and reader. Keep clients stopped while changing
ownership. Check both publishers and retain any drafts and sessions.
The last chance to return to a release without SQL 4 support is **before
the first subject reservation**.

Set the [connection variables and file names](topic-admission.md#review-and-reserve).
Use a private JSON array sorted by slug. Use canonical UUIDs, the exact
current label and the creation time in UTC with six fractional digits.
The table is `entity` for kind `person` or `org`, and `intent` for kind
`project`. The page ID and subject ID are different fields.

```json
[
  {
    "id": "11111111-1111-4111-8111-111111111111",
    "slug": "people/harbor-pilot",
    "purpose": "subject-note",
    "subject": {
      "table": "entity",
      "id": "22222222-2222-4222-8222-222222222222",
      "kind": "person",
      "createdAt": "2026-01-01T12:00:00.123456Z"
    },
    "label": "Harbor Pilot"
  }
]
```

Use a fresh operation ID and a new private approval file. A practice
run on a copy has a different database and checkout. Never reuse its
approval on the original installation.

```bash
umask 077
operator=("$NODE" --import "$LOR_CHECKOUT/node_modules/tsx/dist/loader.mjs"
          "$LOR_CHECKOUT/scripts/topic-pages.ts")
connection=(--database-url "$DATABASE_URL" --repository "$VAULT" --prefix "$PREFIX")
(set -C
 "${operator[@]}" inspect-subject-admission "${connection[@]}" \
   --selection "$SELECTION" --operation-id reviewed-pilot-1 > "$APPROVAL")
```

Stop if inspection failed. Review the complete file, including the
original links and all selected versions. Approve only that checked file.

```bash
"${operator[@]}" approve-admission "${connection[@]}" --approval "$APPROVAL" \
  --confirmation 'add exactly these reviewed subject notes and preserve their SQL links'
"${operator[@]}" admission-status "${connection[@]}"
```

## What to verify before restarting

1. Drain applications, workers, editors and older transactions. Keep them
   stopped through cancellation or completion. Inspect an explicit
   selection with `inspect-subject-admission`. Each entry gives the page
   UUID, slug, purpose `subject-note`, subject and displayed label. Only a
   person, organization or project qualifies. Use a separate operation
   for unbound pages. No root, reserved family or digest page qualifies.
2. Review the full returned approval, including its operation ID,
   installation, original database, parent, current link revision,
   paths, prior membership, page rows and histories. Pass that same
   approval and the exact confirmation to `approve-admission`. Rechecking
   takes the topic lock, then dated, then subject rows in table and UUID
   order before locking pages and versions. A concurrent editor, rename
   or physical deletion can make the review stale.
3. The reservation commits the new inventory, guard checks and approval
   together. SQL control becomes 4 and its singleton admission record
   becomes 2. Marker and file state remain 2. `admission-status` inspects
   without moving a ref. The reservation blocks changes even before
   there is a file. Ordinary reads cannot finish it.
4. Use `cancel-admission` with the precise pending approval only before
   publication begins. Cancellation stays in the record. Once the marker
   includes a child, `resume-admission` must finish the same child. For a
   blocked file, use [file recovery](topic-admission.md#resume-cancel-and-recover-a-file-race)
   to resolve the exact state under the same reservation. Preserve displaced
   local work. A lost reply permits an exact retry with the same ID.
   A changed request or replay of a cancelled request cannot publish.

Keep the original approval and operation ID. Check for a settled record
with the expected child or an explicit cancellation, no pending operation,
the expected members and a current projection. Compare the page history,
contact or project link and task context with the reviewed originals.
Run the scheduled backup command and restore the new matched set offline
before returning service. If a check fails, keep the old set, the new
set and the working files separate. Topic reversal hands text back to
SQL and freezes the history. It does not undo a merge or downgrade the
installation.

[The process tests](../tests/installed-topic-writer/subjects.test.ts)
stop the operator at reservation, marker, ref, file, projection and
commit boundaries. They run in the installed topic suite. Follow it
immediately with the [archive suite](../vitest.page-archive.config.ts)
on the dedicated disposable databases. The [pure tests](../tests/subject-admission.test.ts)
exercise replay, changed evidence, immutable copies and omission by ID.

## What happens to a note during a merge

[Contact merge](../src/server/memory/entities.ts) and
[project deletion](../src/server/intents.ts) use the existing SQL commands.
The [operation tests](../tests/installed-topic-writer/subject-writes.test.ts)
run those commands on fictional data.

| Action | Result |
| --- | --- |
| Rename, add an alias or sync a contact | The contact keeps its identity and its page. A pinned name stays pinned. |
| Merge into a contact without a note | The source page transfers to the retained contact. |
| Merge contacts that each have a note | The retained contact keeps its page. The second note loses only its attachment. Both notes keep their slugs and histories. |
| Remove a project with time or commitments | The project is archived with its attachment. |
| Delete an eligible project without history | Its page remains editable under the same slug, without a project. |

An attachment change never advances either private Git ref or edits
the page. A pending save can finish later with the new attachment.
A pending admission blocks changes to enrolled attachments. A missing
marker or an unavailable vault can hide a page reference in the reply.
The contact merge still records the full original reference in its
recovery observation. Inspect the note again once storage is available.
Repeating the merge cannot refresh an old reply.

## What remains available when a note is offline

A contact, a project and a task have their own operational records. Losing
a note must not make one disappear. A name is never a key for choosing a
note. The [serving coordinator](../src/server/memory/pageServing.ts) verifies
IDs, slugs, the active link map, guards and history under the publisher lock.
The check includes pages detached by a merge or deletion. Those pages keep
their Git ownership.

| Reader | With an unavailable attachment |
| --- | --- |
| [People](../src/server/people.ts), contact lookup, device feed and [People in context](../src/server/memory/peopleSection.ts) | Count a page for importance before hiding its reference. Keep names, cadence, contact history and waiting tasks. |
| [Person detail](../src/server/memory/personHub.ts) | Read the person, their page, waiting tasks and directory row in one transaction. The screen says when note storage is unavailable. |
| [Project cards and intent detail](../src/server/graph.ts) | Omit both the link and the first paragraph. [Next](../src/server/nextAction.ts), [History](../src/server/history.ts) and [Review](../src/server/review.ts) still have operational facts. |
| [Notes](../src/server/memory/notes.ts) and its graph | Return a [partial view](topic-admission-serving.md#notes-during-an-outage). Clear saved destinations and history on refusal. Keep the editor and its draft. |
| [Search](../src/server/memory/search.ts), [changes](../src/server/memory/changes.ts), [general context](../src/server/memory/context.ts), recent pages and the full page index | Refuse a mixed request that needs an unavailable publisher. Exact page, history and author requests verify their own group. |
| [Task context](../src/server/graph.ts) | Require `agent`, the task's own page, its direct parents' pages and the waiting contact's page when present. A missing witness can make even this selection uncertain. Refuse before emitting Markdown. |

The [API](../src/server/api/v1.ts) and CLI use those same readers. Run the
[worker's](../runner/work.sh) exact `lor context --task <id> --md` again
after restoring storage. A refusal gives the operator a reason to check
the installation. It supplies no partial instructions. A grandparent,
a name match or a digest flag cannot add a page. An unrelated task still
loads if membership and its own selection are provable. If the `agent`
row is absent or blank, the worker needs the standing role restored first.
The CLI writes the diagnostic to standard error and no Markdown to
standard output.

Person detail and the day archive on Today check the targets of wiki
links while reading the source note. When the other publisher is offline,
the label stays readable as plain text. Available destinations stay
clickable. No reader edits the saved Markdown to do this.

The [file helper](lor-topic.md) checks the saved bytes, base, approval and
current projection. A contact transfer changes where the next published
text appears. Import cannot restore the former attachment. If a working
file is missing, preserve the editor's draft and inspect file status.
Reads can still show the last verified publication. During a publisher
outage, restore the installation before saving or importing again.

[Page creation](../src/server/memory/pages.ts) checks both the requested
slug and the proposed subject, even for a generated slug. If a duplicate
cannot be verified, there is no suggested update target. The phone inbox
uses its own transaction and never waits on the topic advisory lock.
Other SQL saves read the base and update the note in the transaction
that verifies its owner. A publisher takes its own mutation lock after
selection. Neither path can turn an interrupted selection into a save.

Briefs stay in SQL. Today, the phone and the wall read each brief by
its exact slug. A private note displaced to that slug cannot supply its
text. A genuine brief remains readable when the vault is offline. The
journal resumes independently using its own group.

The [reader tests](../tests/installed-page-serving/subjects.test.ts) run
with fictional contacts and one-slot pools. The
[browser exercise](topic-admission-serving.md#reproduce-the-checks)
also checks the contact and project screens, a past journal day, the
graph and the editor after a cold navigation and recovery.

## Publisher and recovery interfaces

- [Admission evidence](../scripts/topic-admission.ts). Use
  `discoverTopicEvidence` under the topic lock. It checks the singleton,
  constraints, control digest, reviewed history, inventory and active
  subject map. `subjectLinks` replays transitions from the approved
  subjects. It also checks the page keys, the single-subject constraint and
  both foreign keys. Only completed additions acquire live links. The revision
  increases by one for each transfer, two-page detachment or physical
  project deletion. Each change records the number of completed and
  cancelled additions in `admissionCount`. Replay checks it against
  each linked approval's revision. This distinguishes an unbound
  addition that already belonged to the publisher during a merge from
  an ordinary page that joined later. Never derive a successor from the
  text.
- [Link operations](../src/server/memory/subjectControl.ts). Pass the
  caller's pool and its existing locked transaction to
  `verifySubjectControl`. The application pool uses the boot URL.
  Register an explicit pool through `installPageServing` and close it
  after use. PostgreSQL 18 can require an independent socket probe.
  Verification never borrows another slot from the caller's pool.
  `lockSubjectPages` takes the topic lock before subject or page rows.
  `changeSubjectLink` checks the locked rows and writes the binding,
  transition and control digest in the operational transaction. Only
  the binding statement gets a writer exemption. The subsequent read
  checks the stored row, including microsecond edit timestamps.
  `verifySubjectProjection` borrows the caller's connection to check
  the read-only projection for the reply. A nested entity patch omits
  the page because it cannot establish the outer lock order.
- Readers. Use `topicOmissions` with evidence from the same locked read.
  Claims apply to both IDs and slugs. In the absence of a complete
  inventory a bound row can still be a subject member. The
  [raw access check](../scripts/subject-boundary.ts) still rejects
  unchecked transactions and older registrations. Startup and work
  dispatch use the application readers. Journal-only backups refuse
  when the database also has topic ownership.
- [Recovery](../scripts/page-backup-history.ts). `verifyHistory` shares
  `validateTopicTransition` with online ancestry checks.
  `verifySqlGroup` compares the active SQL projection against the
  matching Git state. [Restore](../scripts/page-backup.ts) checks
  the current attachment and the original approval independently
  before rebinding either history. Reversing the topic group leaves
  the last attachment record frozen while SQL can change again.
