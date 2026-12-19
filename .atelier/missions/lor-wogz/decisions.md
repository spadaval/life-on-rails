# Daily and weekly originals

## How can the file stay editable without a competing writer?

A one-way export loses later edits. A watcher cannot see an unsaved
buffer. Use [one Git publisher](../lor-c4tz/decisions.md) and explicit
edit ownership for the individual day or week. The ordinary editor
needs no plugin or background daemon. A conflicting draft must stay
recoverable, even when its author did not take ownership first.

Use one operator-selected private vault and a dedicated local
`refs/lor/dated-pages`. Store body files at `<prefix>/<slug>.md`. The
operator can choose a clean relative prefix. Keep history, receipts
and metadata under the ref and out of the visible directories.
Never stage, modify the index, advance a branch, invoke hooks or push.
Keep recovery bundles local and private. The Notebook capture ref and
the topic trial stay independent.

A checkout is not a lock. Pin each file session to the published base.
A new session checks the file is current and persists ownership before
the editor writes. App and agent writes to that note refuse until the
user saves and closes the file and returns ownership. Read the last
published head while the file is a draft. Provide a visible status and
a short operator command to import a known saved draft or resume an
interrupted session. The import must refuse a stale base, preserve
both versions, keep all other writing available and leave a no-op
unchanged. Never infer that an editor closed from a timestamp.

Publishing a file must preserve any displaced bytes even in a race.
Bind writes to verified directories and regular files. Use exclusive
creation and recoverable same-filesystem moves. Refuse an unrecognized
destination or a conflicting file, and never recursively clean up an
unverified path. Test loss of the process at every boundary. Reconcile
a published commit before accepting another edit. Explain how to
retrieve drafts, including the limits of unsaved editor buffers.

Saving by writing a temporary file then renaming it is normal. Compare
content against the last synchronized body, not the inode from yesterday.
An unclaimed file that differs is a pending draft. Block app writes to
that note and show the base, file status and import command. Require
the operator to supply the expected published version and observed file
digest before importing. Recheck both under the writer lock. An editor
can start from a stale buffer, so show the difference before import.
Never infer an automatic merge or silently overwrite either side.
Reject new dates created outside LoR, preserve their files and explain
how to create the page and reconcile. Record an imported change as
`via=file` with a stable operation ID as source, a file-edit note and
a new retained version. Never amend the preceding UI version.

## What owns a date?

Select valid `days/YYYY-MM-DD` and `weeks/YYYY-wWW` slugs. Check real
calendar dates and ISO weeks across year boundaries. At activation
require an exact frozen list of existing candidates. Refuse malformed
or subject-bound pages and digest members before any publication.
Keep digest and subject changes out of the enrolled group. Once active,
a new valid date through the normal create paths enrolls automatically.
A missing date remains missing until somebody writes it. Do not include
briefs, inbox, roles, entities, other wiki groups or operational data.

Extend the same Git-first ordering, exact metadata, receipts, obsolescence
checks and restart behavior as lor-c4tz. An accidental second process
without the setting cannot write around ownership. Fail closed on
divergence even after losing the configuration. Refuse a conflicting
edit before publication wherever possible. Never claim success until the
file and database view agree with Git. When publication has happened,
report an unresolved commit for reconciliation instead of inviting
another save. Provide inspect, activate, reconcile, rebuild, reverse
and restore checks with explicit destinations. No implicit database
choice, retroactive seed rewrite, startup enrollment or service switch.

## Which copy wins during recovery?

Serialize all publishers. Git records the full head, receipts and any
explicit edit session with its base. Publish Git first, then install
the file, then commit the matching SQL projection and synchronized
revision. The same rule covers activation and new dates. SQL changes
made to prepare a save stay private to the transaction until then.
The core must require the file step in operator mode. A disposable
test adapter can stand in for it in lor-uda1. Bind the real adapter
before enabling the switch.

If a draft races a published commit, retain the displaced bytes and
the Git edit. Mark the note unresolved, expose recovery and refuse to
acknowledge it. Recover only from a known previous file or an exact
match with the new body. Keep both versions for an explicit resolution
if the base cannot be established. Record any recovery locations in
private durable state. Rebuild session ownership from Git and verify
the files and pending edits before accepting writes. A successful file
import releases the session. Reopening or abandoning a clean session
must not manufacture a page version.

Give first creates the same optional `operation_id` as updates in the
page API and CLI. Keep one ID per Review save attempt across a lost
reply. Persist identified requests and outcomes in Git across rebuild
and later edits. Reusing one ID for different content refuses. Legacy
creates without IDs use slug uniqueness under the same lock. A repeat
must return the existing-page refusal and require a reread, never append
or replace it. A failed create leaves no second page or second receipt.

Install the ownership guard and control state only on explicit operator
activation. Use a dedicated, versioned schema and check it on each open.
Protect future slugs and existing rows from older processes. Keep a
durable inactive marker after reverse. Configured writers and stale
commands must refuse, including after restart. The ordinary writer
works without the setting. No startup DDL or implicit reactivation.
Retain the frozen ref and files. The runbook must cover rollback of
the installed guard and a compatible backup of its schema and state.

## How do we prove an operator can undo the change?

Pause writes. Verify an independent restorable dump. Reconcile the exact
final group, keep a pinned read-only baseline and enroll once. Keep
that baseline and the previous database copy through the next successful
backup and restore. A fresh backup covers the database, dedicated Git
ref, working files and pending edits. Drain app, file and agent writers,
confirm editor saves have finished, take the SQL dump first, pin and
bundle Git, then copy files and any displaced drafts. Verify the head,
sessions, file digests and projected revision are stable across capture.
Refuse a changing snapshot. Restore to clean targets with
unrelated data present. Compare all fields, cross-group references and
consumer results. To reverse, drain writers, finish or preserve pending
edits, project the latest Git head and compare before releasing ownership
in one transaction. Check a subsequent ordinary database write leaves
the frozen Git history unchanged. No destructive cleanup is part of this
switch.

## Which readers must agree?

A store-only comparison misses Today and Review. Comparing only visible
notes misses sparse history. Check both at every step.

A missing date must still produce an empty day write-up or a Review
note with a null version. Compare retained rows exactly. For projections
check the fields each actually shows. The day API keeps the original
body in JSON and trims the section it renders as Markdown.

- Notes, [page API](../../../src/server/api/v1.ts) and CLI including
  history, diffs, amend, revert and take-back.
- [getNotesFn](../../../src/server/functions/memory.ts), links in both
  directions, search, changes and recent assistant context.
- [Today](../../../src/server/functions/today.ts) for a past day,
  `GET /day`, and the CLI the nightly job uses.
- [Review](../../../src/server/review.ts) and `saveWeekNote` for both
  the first save and an edit to the same ISO week.
- The Today, phone and wall brief readers must still show the LoR brief.
  Compare the control pages and operational tables across the switch.

Use ordinary SQL for unrelated work. The application gate must report
an unavailable or unverified projection to affected readers. A raw SQL
reader can see the last committed view and cannot establish freshness.

A mixed result such as Notes, search, changes or recent context must
either verify the dated subset or explicitly report it unavailable.
Serve unrelated pages and the morning brief independently. Keep active
textareas mounted across refresh, focus and refusal. Never substitute
a stale projection as fresh. Drive one combined case with an unsaved
browser edit and a saved external draft of the same note. Recover both
without replaying an append. Assert the exact JSON day page separately
from the trimmed display.
