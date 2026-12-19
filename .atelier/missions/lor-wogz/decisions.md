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

## How do we prove an operator can undo the change?

Pause writes. Verify an independent restorable dump. Reconcile the exact
final group, keep a pinned read-only baseline and enroll once. Keep
that baseline and the previous database copy through the next successful
backup and restore. A fresh backup covers the database, dedicated Git
ref, working files and pending edits. Restore to clean targets with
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
