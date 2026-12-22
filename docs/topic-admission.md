# Add reviewed existing notes without losing SQL history

The installed operator can reserve an explicit list of existing notes, then add
that exact history to the existing topic ref. It preserves the original baseline,
enrollment pin, topic sessions, unpublished drafts and the independent journal.
This is an operator action. File helpers, startup, jobs and ordinary open cannot
approve or finish an admission.

[Notes linked to a contact or project](subject-notes.md) use
`inspect-subject-admission` and a different confirmation. The ordinary
`inspect-admission` command cannot admit them.

The application, installed `lor-topic` helper and scheduled backup support settled
SQL formats 3 and 4, including cancellation. [Serving](topic-admission-serving.md),
[reviewed file import](lor-topic.md) and [matched recovery](topic-admission-backup.md)
share the admission evidence and path contract. Run the
[compiled release exercise](installed-page-release.md) against the exact inputs
you intend to install. Keep the last verified matched backup while admission is
pending. A successful rehearsal does not admit any live page or change settings.

Stop all application readers and writers before the operator window. End every
older transaction and keep clients stopped until completion or cancellation.
The operator refuses any existing transaction in this database. A PostgreSQL
repeatable-read or serializable transaction can retain a pre-reservation snapshot
of membership; table locks and the existing trigger cannot make that snapshot
fresh. The check is a practical drain boundary, not a substitute for stopping
clients: a client that starts another old snapshot during the window violates it.
Default-isolation transactions either commit before locked revalidation and
invalidate the review, or encounter the committed reservation and refuse.
Do not start an older binary after ownership expands.

## Review and reserve

Keep both literal local exclude rules in the checkout's `.git/info/exclude`, in
addition to all previous journal and unrelated rules:

```gitignore
/Wiki/topics/
/Wiki/authored/
```

`Wiki` is a fictional prefix. Both trees must have no staged or tracked paths and
must be effectively ignored. The operator never changes the index or excludes.
Ordinary topics retain `Wiki/topics/<rest>.md`. An admitted note uses
`Wiki/authored/<original-slug>.md`, including nested slugs. `topicPath` is the
single function used for both Git and working paths.

Supply a sorted JSON array, ordered by slug in byte order and then ID:

```json
[
  {
    "id": "00000000-0000-4000-8000-000000000101",
    "slug": "projects/observatory",
    "purpose": "authored-note"
  }
]
```

Use `authored-note` or `working-draft` deliberately. No wildcard, folder enrollment
or inferred purpose is accepted. Root and reserved-family pages, bindings,
digests, duplicate or changed identities, unknown purposes and occupied or unsafe
destinations refuse the whole list. All retained SQL versions are reviewed and
preserved, including sparse versions, exact text, provenance and microseconds.

The following Bash commands work from outside the source checkout. Set
`LOR_CHECKOUT`, `NODE`, `DATABASE_URL`, `VAULT`, `PREFIX`, `SELECTION` and `APPROVAL`
explicitly to your installation and private review files. The database URL must
name a local Unix socket. No command loads the application's env file or defaults.
Keep the approval file private. It contains the complete selected history.
Use a fresh operation ID and a new file for each review.

```bash
umask 077
operator=("$NODE" --import "$LOR_CHECKOUT/node_modules/tsx/dist/loader.mjs"
          "$LOR_CHECKOUT/scripts/topic-pages.ts")
connection=(--database-url "$DATABASE_URL" --repository "$VAULT" --prefix "$PREFIX")
(set -C
 "${operator[@]}" inspect-admission "${connection[@]}" \
   --selection "$SELECTION" --operation-id reviewed-observatory-1 > "$APPROVAL")
```

Stop if inspection failed. Read the complete approval before confirming it.

```bash
"${operator[@]}" approve-admission "${connection[@]}" --approval "$APPROVAL" \
  --confirmation 'add exactly these reviewed existing notes to this topic history'
"${operator[@]}" admission-status "${connection[@]}"
```

Inspection checks the healthy publisher and its journal sibling without repair.
Approval acquires topic then journal advisory locks and exclusive page/version
table locks, repeats inspection, and commits the reservation before touching
publication state. A changed SQL save, binding, membership, destination or parent
invalidates the approval. It never repairs a pending journal or changes authority.

## Resume, cancel and recover a file race

Keep the original approval and operation ID through any lost reply. Status is
read-only; it shows SQL projection, ref, marker candidates and independent SQL
evidence. Resume checks that exact reservation and never needs the journal to be
online. A matching completed retry returns the original revision and its member
list. If a later admission has stopped, an earlier receipt can still be
verified against the settled history. That check also verifies the pending
candidate without advancing its ref, marker, files or SQL projection. A
changed retry or cancelled operation refuses. A fresh attempt needs a new
operation ID and review.

```bash
"${operator[@]}" admission-status "${connection[@]}"
"${operator[@]}" resume-admission "${connection[@]}" --approval "$APPROVAL"
```

The first reservation verifies the enrollment pin against the original Git
snapshot. If only SQL was restored and it has lost a reservation, ordinary
recovery refuses before changing the prepared marker or ref. Restore the
matching set before resuming. Preserve a missing working file as a draft.
If a recorded parent directory disappears, restore the original directory
with its identity intact. The same applies to the private file state directory.
A replacement with the same name is insufficient. Resume also checks the
original enrollment revision in the marker against SQL before continuing.

Before any candidate is recorded, cancellation can release only the selected
reservation. It requires the original ref/projection, exactly one parent in the
marker, synchronized parent files, no pending file installation and unchanged
reserved SQL. It retains the upgraded SQL format, both exclusions and the cancellation receipt.
Once `allowPublication` records a candidate, cancellation refuses even if the ref
has not moved. Resume is then the only publication path.

```bash
"${operator[@]}" cancel-admission "${connection[@]}" --approval "$APPROVAL"
```

If an editor raced installation, preserve all working, `.draft` and `.next`
files. One resume may first capture the raced file and refuse its unreviewed
bytes. Inspect those exact copies with the pending approval:

```bash
"${operator[@]}" admission-files-status "${connection[@]}" --approval "$APPROVAL"
# Review every copy, then set OBSERVED to that status fingerprint.
"${operator[@]}" resolve-admission-files "${connection[@]}" \
  --approval "$APPROVAL" --observed "$OBSERVED" \
  --confirmation 'retain all drafts and finish the published file'
"${operator[@]}" resume-admission "${connection[@]}" --approval "$APPROVAL"
```

Resolution approves retaining the observed drafts and installing the already
reviewed publication. It cannot publish a draft or advance another admission.
A changed observation refuses. To publish retained bytes later, explicitly copy
them into the working file and use the installed operator's reviewed import.

## Persisted evidence and integration hooks

`scripts/topic-admission.ts` owns the strict wire schemas and exports:

- `validateTopicEvidence({control, members, admission?, marker?, fileState?, recoveryFormat?})`
  also accepts `group: "dated"` for SQL/disk format 1. It checks SQL format 2 without
  admission traces and formats 3 and 4 with matching evidence and digest.
  Topic marker and file formats remain 2. SQL formats 2, 3 and 4 require
  matched sets 1, 2 and 3 respectively. A pending reservation refuses a
  recovery set.
- `discoverTopicEvidence(tx)` reads the singleton and canonical member inventory,
  verifies the strict SQL format constraint and validates their evidence. Callers
  hold the topic lock before page access. It does not reconcile or read a marker.
  Serving must also verify guards, database identity and current page identities.
- `validateTopicTransition(before, after, installation, verifyOrdinary)` checks
  the same transition in live and offline history. A typed admission preserves
  all prior pages, versions, receipts and sessions and adds exactly its approval.
  Ordinary commits retain exact membership and existing amendment rules.
- `topicPath`, `validAdditionSlug` and `possibleTopicMember` define mapping and
  the cold candidate scope. `admissionDigest` canonicalizes object keys so SQL
  JSONB serialization does not change approval or evidence hashes.

In SQL format 3, `lor_topic_writer.admission` is a singleton with `format=1` and
`evidence` JSONB.
The evidence binds installation, baseline and enrollment pin, immutable initial
inventory, settled inventory, all completed or cancelled approvals with their
child OIDs (null means cancelled), and at most one pending approval. Control
format 3 has `admission_digest`. Its strict `CHECK(format=3)` replaces the original
`CHECK(format=2)` atomically with reservation and member rows. Missing or partial
evidence cannot masquerade as an earlier installation. The old verified guards
remain installed and protect each selected ID and slug.

SQL format 4 records the original database and upgrades that singleton to
format 2. The [linked note contract](subject-notes.md) adds the reviewed
SQL attachments and records subsequent transfers or detachments. A later
unbound addition retains format 4.

`InstalledTopicWriter` exposes `inspectAdmission`, `inspectSubjectAdmission`, `approveAdmission`,
`admissionStatus`, `resumeAdmission`, `cancelAdmission`, `admissionFilesStatus`
and `resolveAdmissionFiles`. Ordinary `open`, `observe`, reconciliation, capture,
reversal and guard repair refuse a pending operation. Settled capture verification
compares typed Git admissions with independent SQL records, including the original
baseline. `verifyHistory` accepts captured admission evidence as its sixth argument;
self-consistent Git declarations alone are insufficient. `captureTopicVault` also
returns a relative `directories` inventory, including unrecognized empty directories.
Pass `expanded: true` after verifying format 3 or 4, including a first cancelled admission.
An existing admitted file state also selects the authored tree. Legacy captures
stay inside the original topic tree.
Matched formats 2 and 3 preserve that inventory, unrecognized files and
cancellations. Original matched format 1 and dated format 1 sets remain readable;
see [the supported formats and offline steps](topic-admission-backup.md).

Git-only rebuild can reconstruct completed unbound admissions. It refuses a
history with a subject addition. Cancelled approvals require a matched SQL set.
Rebinding verifies the old history identities, requires every working file, checks
both private trees, and changes only the target marker and directory identities.
Never rebuild over an existing control or pending reservation. Guard repair checks
independent evidence. Removal requires a verified inactive control. Reversal
releases the whole group and never projects frozen Git onto later SQL edits.
