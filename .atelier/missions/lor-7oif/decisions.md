# Retry a phone Note without duplicating the inbox entry

The [lost reply trial](../../items/lor-6a6z/item.md#report) appends
the same Note twice. A phone can lose its process between those two
submissions. A new writer for the inbox would inherit that ambiguity.

## Questions

1. Where should the server commit evidence of acceptance? Check
   concurrent attempts, a later amended version, backup and what an
   older server does with new fields.
2. What must survive phone process death? Preserve what the owner
   submitted separately from what they type next. Never resend merely
   because the phone, account or network came back.
3. Which checks establish one append across both sides? Include a
   missing reply, a deliberate second copy with identical words and
   uncertainty about the original destination.

This work covers Note only. Tasks, Ask Agent, the assistant inbox and
the switch to a new writer all have their own boundaries.

## Options considered

### A frozen submission and an editable field

The [phone sender](../../../android/app/src/main/java/com/spadaval/lor/quicksend/QuickSend.kt)
has an in-memory sending flag. The [sheet](../../../android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt)
can keep a half-written draft during rotation, but a successful callback
closes the sheet even if the owner typed more. The [sensor queue](../../../android/app/src/main/java/com/spadaval/lor/data/Queue.kt)
uploads automatically. Reusing it would send a Note when the phone
reconnects.

Saving just the submission in private storage protects the first Note.
It leaves later typing exposed if the app closes. The extra draft
checkpoint in the [file capture flow](../../../docs/notebook-capture.md)
is worth carrying over for the Note field. Bind each submission to the
settings in effect when the owner pressed Save. A version and slug alone
cannot tell an old success apart from the one being checked.

### An older server and an uncertain commit

[Legacy capture](../../../src/server/device.ts#L384) ignores unknown
fields. It would happily accept the same payload twice after a code
rollback. A new required kind would let the old enum refuse, at the
cost of sharing validation with Task. An [exact new route](../../../src/routes/device/$.ts#L56)
under the [existing device gate](../../../src/server/access.ts#L244)
makes the old handler refuse even after an earlier capability check.

[UI amendments](../../../src/server/memory/pages.ts#L320) can change
which version holds an accepted edit. A separate durable receipt survives
that. [Full SQL backups](../../../scripts/dated-backup.ts#L33) can restore
both sides of one transaction. [Page archives](../../../scripts/page-archive.ts#L311)
cannot. Assigning a new ID to an ambiguous legacy send cannot prove it
safe to repeat.

One option is a durable installation generation that the operator rotates
after a restore. A process instance instead puts the uncertainty check
on every restart, including those after a restore. This costs an extra
decision only if an old request may have reached the service and its
receipt is missing.

## Decisions

### A Note has its own request identity

Give each deliberate Save note a fresh UUID. Keep that UUID when
recovering an attempt. Use a dedicated, authenticated JSON endpoint at
`POST /device/notes/v1` with two explicit actions. Require the current
device access gate. Apply the same JSON, cross-site and no-store rules
as the assistant device endpoint. Disable redirects. A missing endpoint,
unknown action or protocol mismatch cannot write anything or fall back
to `/device/capture`. Old clients keep their old contract and limits.
An unknown field on the legacy endpoint would be silently ignored.

- `check` is read-only. It takes an operation ID. Return contract version 1,
  the operation ID, the current inbox page UUID, a random process instance
  UUID and either no receipt or the original receipt for that operation.
  Return no note text. This action needs neither a new table row nor a
  request to any other service.
- `save` accepts exactly the operation ID, inbox UUID, instance UUID, text,
  and device label plus protocol version and action. Enforce the existing
  Note limits. Keep the exact submitted string for request equality.
  Reject malformed Unicode, empty or blank text, extra fields and invalid
  labels. Apply existing trimming and append formatting once. Return
  version 1 and the original receipt. A successful receipt includes the
  operation ID, inbox UUID, request digest and accepted head version.
  Publish the exact wire schema with common Unicode examples before
  phone work.

Bind the digest to the ordered tuple of protocol, Note, destination
UUID, submitted text, device label and UI provenance. Use the established
SHA-256 implementation on both platforms with explicit UTF-8 byte lengths
and matching test vectors. Do not include the process instance. This is
a request comparison, never a credential. A matching operation returns
its original result even after amendments, later appends or restart. A
different digest for a used ID refuses. A fresh ID with the same text
is a new append. Never compare the current body to guess which occurred.

### Keep acceptance with its append

Store the digest and receipt in one additive SQL table with a unique
operation ID. A receipt has no dependency on the continued existence of
a particular historical version. Keep page ID, original version and
acceptance time. No second copy of the words is needed in this table.
Do not expire receipts or log request contents. Leave existing tables
and the ability to run older code intact.

Use one transaction for duplicate detection, the normal inbox append
and its receipt. Serialize submissions of one ID across connections.
Honor the existing writer selection and transaction checks, including
authorship, versioning and guard errors. If inbox ownership ceases to
be ordinary SQL, refuse new work. Do not bypass a selected writer with
a raw SQL write. An uncertain commit is resolved by checking its receipt.
A moved inbox never receives the original submission.

A `check` before the first save identifies a fresh server process and
the inbox. Each new write requires the instance and inbox actually
checked. A receipt can be read after a restart. A missing receipt on a
different instance after a possible send is ambiguous. The app must
require inbox review before the owner explicitly chooses to retry the
same attempt against the same origin and inbox. Never refresh the
instance silently on a possible send. A retry against a replacement
inbox refuses. This handles rollback and earlier restores without an
operator having to remember to rotate a saved generation. Keep one
serving process, drain the previous one and reconcile newer work before
returning a restored service to use. No protocol here permits two live
copies of the same installation.

### Preserve the submission and the editor

On Save note commit one immutable request to private app storage before
any network activity. Keep UUID, text, device provenance and normalized
origin. Before sending the text, persist the checked inbox and instance
and mark that a send is possible. Local storage failure blocks that
step. Do not persist credentials, attachments, a transcript, Task text
or Ask text in the Note record. Follow existing server settings and
token handling. Do not send to a different configured destination or
reuse a changed device identity. A check never includes the text.

Show a pending Note in the existing sheet when Note is next selected.
Keep an explicit action to check or retry that same submission and an
explanation when the address, inbox or evidence differs. Never send
from boot, reconnect, change of account, navigation or reopening. A
pending Note does not stop a Task or Ask. Do not queue a second Note
behind an uncertain one. Allow deliberate retirement of an unresolved
attempt after the owner reviews it. State that removing this phone's
copy cannot undo a server save. Prevent accidental retirement.

Preserve the original and newer Note text separately. Commit the latest
Note draft independently of an in-flight submission. Key completion by
both attempt and editor generation. A change and undo is a newer draft.
Persist verified success before clearing the attempt. Do not close
another sheet, clear later typing or overwrite a restored draft on a
late callback. Only a validated matching receipt is success. Never show
a raw HTTP response, credentials or server paths as error text.

### Verification spans the two processes

Exercise the real server and app with a test transport that withholds
one reply after the database commit. Stop the test app before handing it
the response. Exercise an independent app restart and a server restart.
Confirm on the wire and in SQL that reopening sends nothing and an
explicit check of the old attempt returns that receipt. Also interrupt
before commit and before phone persistence. Check each retry and later
edit against actual rows and editor text.

The matched SQL set must carry the receipt rows, including a restore
from before a second acceptance. An older page archive alone does not
reconstruct them. An old backup predating the new table needs the normal
additive migration before accepting new Notes. Restoring a phone from
another device is outside scope. Retain an honest manual reconciliation
path for older clients and lost devices.
