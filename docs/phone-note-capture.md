# Recover an accepted phone Note without appending it twice

`POST /device/notes/v1` is Quick Capture Note's version 1 contract. One
operation UUID names one frozen submission. The SQL inbox append and the
`note_receipt` row commit together. A retry returns that receipt even if a
later edit removed the accepted version or the inbox was replaced.

The existing device listener authenticates requests through its Tailscale
or Cloudflare Access gate. This endpoint adds no credentials or permission
mechanism. All replies from this endpoint, including access refusals, have
`Cache-Control: no-store`. Send `Content-Type: application/json`, disable
redirects, and never fall back to `/device/capture`. A cross-site request is
refused. The exact path has no trailing slash or query string.

## Requests and replies

Every field below is required. Extra fields are refused. UUIDs use canonical
lower-case hyphenated form. `protocol` is the JSON number `1`.

A check is read-only. It sends no text and creates no receipt:

```json
{"protocol":1,"action":"check","operation_id":"00000000-0000-4000-8000-000000000300"}
```

HTTP 200, before acceptance:

```json
{"protocol":1,"operation_id":"00000000-0000-4000-8000-000000000300","inbox_id":"00000000-0000-4000-8000-000000000108","instance_id":"00000000-0000-4000-8000-000000000400","receipt":null}
```

`inbox_id` is the current SQL inbox UUID, or null if it is missing.
`instance_id` is random for the life of the serving process. A check returns
any original receipt even when the current inbox is missing, replaced, or
unavailable to its writer. It never returns note text or opens a page writer.

Freeze and persist the submitted text, device label and operation ID before
any network action. Check the operation, persist the checked inbox and
instance before allowing a send, and retain the exact request until a matching
receipt has been durably recorded. A save sends:

```json
{"protocol":1,"action":"save","operation_id":"00000000-0000-4000-8000-000000000300","inbox_id":"00000000-0000-4000-8000-000000000108","instance_id":"00000000-0000-4000-8000-000000000400","text":"Fictional note","device":"fictional-phone"}
```

HTTP 200 for both first acceptance and an exact retry:

```json
{"protocol":1,"receipt":{"operation_id":"00000000-0000-4000-8000-000000000300","inbox_id":"00000000-0000-4000-8000-000000000108","request_digest":"e8143e9a962eaaba062c89b9459255043731a94225b9bb952c9e9ef47cde40e8","accepted_version":8,"accepted_at":"2026-12-20T12:00:00.000Z"}}
```

The acceptance time above is fictional. Actual `accepted_at` is an ISO UTC
timestamp with three fractional digits. `accepted_version` is a positive
integer recording the head version immediately after the append. It is not
the current head and need not still exist after UI amendments. `check`
returns this same receipt object in place of null. There are no other success
shapes, no generic `ok` acknowledgement, and no text in a receipt.

Validate the contract number and every receipt field. Compare operation ID,
original inbox UUID and independently calculated digest with the frozen
request. A current instance change does not invalidate a matching receipt.
Never clear a pending submission on HTTP status alone, generic success, or
an altered receipt. Keep later typing separate from the frozen submission.

## Exact strings and digest

Apply ECMAScript `String.prototype.trim()` once on the phone before freezing
text. The server refuses input that would need trimming. Require 1 through
8,000 UTF-16 code units, valid Unicode scalar values and no NUL. Do not
normalize Unicode or newlines. For example, a supplementary-plane character
uses two UTF-16 units; CRLF remains two characters. ECMAScript trim includes
U+FEFF and U+00A0 but does not remove U+200B. Internal whitespace stays.

`device` is the frozen normalized label, 1 through 64 ASCII lower-case
letters, digits or hyphens (`^[a-z0-9-]{1,64}$`). The server does not normalize
it. The page writer always uses `via = ui` and this label as `source_ref`.

Use the platform's SHA-256 library. Hash these five UTF-8 strings in order:

1. `1`
2. `note`
3. The canonical inbox UUID
4. The exact submitted text
5. The exact device label

Precede each field with its own four-byte unsigned big-endian UTF-8 byte
length. Concatenate those frames with no separator. Return 64 lower-case hex
digits. Operation UUID and process UUID are excluded. Compare the operation
UUID separately. The digest compares requests; it provides no authentication.

[Common vectors](../tests/note-capture/digest-vectors.json) specify exact JSON
strings, UTF-8 lengths and expected digests. They cover ASCII; CJK, accents,
emoji, CRLF, quotes, backslashes and punctuation; and decomposed accents,
newlines, tabs, non-breaking space and zero-width space. They are verified
against the server implementation by [the protocol test](../tests/note-protocol.test.ts).

## Refusals and uncertainty

Every endpoint error has exactly this shape, with a fixed code and message:

```json
{"error":{"code":"instance-changed","message":"The server restarted. Review the inbox before retrying this Note."}}
```

| HTTP | Code | Exact message |
| --- | --- | --- |
| 400 | `bad-input` | The Note request is invalid. Keep the submitted Note. |
| 403 | `forbidden` | Use the LoR app to make this change. |
| 404 | `no-such-endpoint` | This Note endpoint is unavailable. |
| 405 | `method-not-allowed` | Use POST for this Note endpoint. |
| 409 | `operation-conflict` | This operation was accepted with a different request. Keep the submitted Note. |
| 409 | `instance-changed` | The server restarted. Review the inbox before retrying this Note. |
| 409 | `inbox-changed` | The inbox is missing or changed. Keep the submitted Note. |
| 409 | `writer-unavailable` | The inbox cannot accept this Note. Keep the submitted Note. |
| 500 | `server-error` | The Note result is unavailable. Keep the submitted Note and check again. |

Unknown versions, actions, fields and malformed JSON produce `bad-input`.
Wrong methods cannot capture; alternate paths under `/device/notes` are
unavailable. An older server can return its older 404 body; that is not
confirmation. The new boundary never returns or logs raw JSON, submitted
words, SQL errors or credentials. Generic device endpoints keep their older
contract.

After authentication and wire validation, save serializes the operation ID
across SQL connections. It first looks for a receipt. A matching digest
returns the original acceptance before checking current process, inbox or
writer. A different request for a used ID produces `operation-conflict`.
An unseen ID requires the current instance, ordinary SQL ownership and the
same inbox UUID, locked in the append transaction. SQL guards still apply.
Any failure rolls back both sides. A fresh ID with identical words creates
another intentional append.

Reopening the sheet, restarting, reconnecting or changing settings must not
send automatically. Explicitly check the same operation. If no receipt is
found and the instance is unchanged, an explicit retry may use that exact
stored request. If the instance changed, review the inbox and require an
explicit decision before persisting the new instance and retrying the same
request. Never replace the original inbox UUID. A replacement inbox blocks
resending, while a matching past receipt still confirms the original Note.

## Migration, rollback and restore

Apply `drizzle/0021_note_receipt.sql` through the normal migration runner.
It adds one table and changes no existing data. It has no foreign keys or
dependencies on page history. Never drop, truncate, expire or rebuild these
receipts during a code rollback, inbox edit or inbox replacement. Older code
can run with the table present, but cannot answer new protocol requests.
Keep the pending request until a capable server can check it again. Legacy
Note capture still permits duplicates and is not a recovery route.

A full matched SQL backup carries inbox, history and receipts together. A
page archive alone does not carry receipts and cannot reconstruct acceptance
from matching text. Restore old backups privately first. A backup predating
this table needs the additive migration before accepting any new Note.
Never infer that a missing receipt in an older restored set proves no save.
Drain the previous process and reconcile newer accepted work before returning
the restored installation to use. Run only one live copy of an installation.
Client recovery from a lost phone remains outside this contract.

## Reproduce the server proof

Set `LOR_NOTE_NODE_BIN` to the approved Node 22.20.0 bin directory, then run:

```sh
bash tests/note-capture/run.sh all
```

The script creates one private throwaway PG18 cluster with local trust,
Unix socket only and no TCP. It passes every database URL explicitly, starts
each check with an empty environment and new private HOME, disables env-file
loading, jobs and test boot, then stops and removes only that fixture. It
uses installed local Node entrypoints, runs checks sequentially and installs
no dependencies. Separate `typecheck`, `protocol`, `server`, `legacy` and `db`
arguments narrow the run.

The server trial uses the remaining-wiki fictional pages, real request
validators, device gates and SQL. It tests fresh and populated migrations,
same-ID concurrency on independent pools, discarded replies, fresh server
processes, amended history, replacement inboxes, selected writers, damaged
guards and failures before each write completes. A subprocess bounded to five
seconds reserves four of the default pool's five connections. Discovery probes
use its acceptance transaction, while registration stays on the pool. The
installed coordinator excludes the root inbox before any group query. Normal
writer callers keep their existing discovery path. The old remaining-wiki
capture trial and existing device/memory tests retain their earlier contract.
It does not build or run Android, bind an HTTP listener, exercise a proxy's
real identity verification, restore a matched backup, or prove phone storage
and UI recovery. Those are the subsequent mission items' work.
