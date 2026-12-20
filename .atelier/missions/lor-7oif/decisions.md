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

Start a new Note with a fresh UUID only if there is no pending Note.
In the still-open sheet a second tap after a missing reply is a recovery
action for the stored UUID. Make it clear which text will be checked.
Use the same rule after a fold, dismissal or restart.

Use a dedicated, authenticated JSON endpoint at
`POST /device/notes/v1` with two explicit actions. Require the current
device access gate. Apply the same JSON, cross-site and no-store rules
as the assistant device endpoint.
Give this route its own fixed errors and `Cache-Control: no-store`,
including parse errors and refusals. Keep raw JSON, SQL errors, words
and tokens out of logs and responses. The phone disables redirects.
A missing endpoint,
unknown action or protocol mismatch cannot write anything or fall back
to `/device/capture`. Old clients keep their old contract and limits.
An unknown field on the legacy endpoint would be silently ignored.

- `check` is read-only. It takes an operation ID. Return contract version 1,
  the operation ID, current inbox page UUID (null if missing), process
  UUID and either no receipt or the original receipt for that operation.
  Return prior receipts even if the inbox moved or is unavailable.
  Return no note text. This action needs neither a new table row nor a
  request to any other service.
- `save` accepts exactly the operation ID, inbox UUID, instance UUID, text,
  and device label plus protocol version and action. Enforce the existing
  Note limits described below. Reject extra fields and inputs that
  are not already in the agreed form. Append the submitted string
  once with the existing page formatting. Return
  version 1 and the original receipt. A successful receipt includes the
  operation ID, inbox UUID, request digest and accepted head version.
  Publish the exact wire schema with common Unicode examples before
  phone work.

Use both platforms' normal SHA-256 library. Hash, in order, the UTF-8
strings `1`, `note`, canonical lower-case inbox UUID, frozen submitted
text and frozen device label. Prefix each string with its own four-byte
unsigned big-endian byte length. Return lower-case hex. The operation
UUID is the lookup key. Compare it separately. Preserve `via = ui` as a
server constant and the frozen label as `source_ref`. No screen, current
device setting, process or editor generation enters this digest. A hash
compares requests and confers no access. A matching operation returns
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
Check existing writer selection for new work. Refuse if the inbox
leaves ordinary SQL ownership. In the receipt transaction lock and
check the inbox identity and use `updatePageInTransaction` for the
append, preserving authorship, versioning and guard checks. Do not
pass this UUID to `updatePage`, which reserves operation IDs for a
selected writer. An uncertain commit is resolved by its receipt.

Generate one random `instance_id` for the life of the serving process.
A `check` before the first send pins it and the inbox. After authentication
and wire validation, serialize `save` by ID and look up a receipt **before**
checking the current instance, inbox or writer selection. A matching
receipt is final even if the
server restarted. Return the old acceptance. Do not append to a replacement inbox. A mismatch refuses. Only an unseen ID can write, and then only
with the current process and current inbox UUIDs.

If a send was possible and `check` finds no receipt, an explicit retry
may use the stored request at that same instance. If the instance
changed, require inbox review and an explicit decision before recording
the new instance and retrying that same request. Never change the
original destination UUID. If the inbox has been replaced, the phone
can show a matching past acceptance but must block any resend.
Keep one serving process, drain the previous one and reconcile newer work before
returning a restored service to use. No protocol here permits two live
copies of the same installation.

### Preserve the submission and the editor

Before freezing a Note, validate server settings and the device label
from Prefs. Use its normalized value, 1 to 64 ASCII letters in lower
case, digits or hyphens. Apply the server's ECMAScript trim once on the
phone and keep that exact result. Require valid Unicode, no NUL, and
1 to 8,000 UTF-16 code units after trimming. Include whitespace and
surrogate pairs in common tests. Invalid input stays editable.

On Save note commit one immutable request to private app storage before
any network activity. Keep UUID, text, device provenance and normalized
origin. Before sending the text, persist the checked inbox and instance
and mark that a send is possible. Local storage failure blocks that
step. Wait for durable local commits before advancing transitions.
An asynchronous preferences apply cannot acknowledge persistence.
Serialize edits and completions.
Do not persist credentials, attachments, a transcript, Task text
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

Give Note its own field state and busy status. Changing modes or
receiving shared text (`EXTRA_TEXT`) cannot replace a persisted Note
or import a Task or Ask draft into private Note storage. Let the user
choose to use incoming text. Preserve existing Task and Ask behavior.
Commit the latest Note draft independently of an in-flight submission.
Key completion by both attempt and editor generation.
A change and undo is a newer draft.
Persist verified success before clearing the attempt. Do not close
another sheet, clear later typing or overwrite a restored draft on a
late callback. Only a validated matching receipt is success. Never show
a raw HTTP response, credentials or server paths as error text.

### Verification spans the two processes

The phone item supplies an isolated test APK with a separate application
ID, no Home or boot registration, no background collection, and no
production default server. It starts unconfigured and accepts only a
fixture endpoint on loopback. Use test-only build inputs. The
verification item provides a loopback proxy on the test host forwarded
to that endpoint on the emulator. It counts calls and controls reply
delivery. Keep fault injection out of the app and server release.
Prove the old route using the pre-change checkout in the same isolated
setup. Keep the test app away from the user's data and launcher.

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
