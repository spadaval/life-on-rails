# One question when a response goes missing

## What happened

On 22 December 2026 we used build `2c4ecb82` with a disposable
database and a local substitute for the receiver. We let LoR finish
a fictional request and discarded the response. The second click
produced two deliveries and two observations in Today, Search and
Assistant. Two identical requests to the quoted reply endpoint did
the same. When a test trigger stopped the observation after handoff,
a retry made two deliveries but left only one observation.

[Today's notice](../../items/lor-yfm0/item.md#report) solves the case
where the answer reaches the screen. Both [Today](../../../src/server/functions/today.ts)
and [app replies](../../../src/routes/device/$.ts) currently hand off
before recording a [channel message](../../../src/server/channel/channel.ts).
A search through recent messages would miss a handoff with no record,
and it cannot tell two intentional messages apart.

We also kept Today and Search offline through the next
refresh. The composer disappeared on both Today and Search and did
not return when the server came back. A reply to the oldest of 50
visible messages also pushed its own quote out of view. The draft
survived, but the reply button could no longer be used.

## Decisions

### One ID for the life of one submission

The client creates a fresh random UUID for the first explicit Send of
a draft. Freeze the submitted trimmed text, the channel surface
(dashboard or app) and the exact Today context or quoted message ID.
Search and Assistant use the app convention. An edit that changes
the text, including clearing and retyping the same words, or an
explicit change of quote starts a new draft. A deliberate repeat in
Search after success has a new ID even when the query stays the same.

Keep the outstanding submission across data refreshes. A change of
day on the clock does not create a new draft. After midnight Check
still uses the submitted date. A new message uses the day shown when
that message is submitted. If the quote drops out of the displayed
inbox window, Check keeps the submitted ID and quote. Only a fresh
reply requires a visible target. Never silently drop the reference
or convert a check to an unquoted send.

A late result belongs to the operation that started it. It cannot
mark another message accepted or clear a newer draft or quote. Keep
that rule when the user returns to the same words. Keep web state
in memory across a failed send and failed route refreshes in the
same tab. Restore the draft and check action when the service comes
back without a document reload. Retrying a read must never send.
Deliberate navigation away from the composer, a hard reload or
closing the tab can end this protection. Android uses the existing
process lifetime. Reopening never sends by itself. After losing
client state, check the inbox before starting over.

### Keep the existing route and record the attempt first

The installed CLI can queue a message or answer a question already
waiting in the thread. Its ordinary send has no durable retry key.
The [native](../../../docs/whatsapp-native.md) and
[MCP](../../../docs/whatsapp-mcp.md) options for WhatsApp explicitly
queue. Reusing either here could change which question gets answered
and require wider permissions. Keep the existing command and thread.
No new grant, transport, automatic retry or background worker.

Use a distinct namespace in [sync_cursor](../../../src/db/schema.ts)
and the existing [observation](../../../src/server/observations.ts).
Key each record by the operation UUID. Fingerprint the versioned
client request separately from the original server destination. Keep
the latter private and structurally validated. Compare the request
with the stored fingerprint even after the thread setting changes,
without requiring the old destination to match the current one.
Record the outcome and observation ID on success. Keep message text
in the existing channel record only.
Use independent keys so an uncertain message cannot block the next one.
Reject incomplete, contradictory or mismatched evidence.

On first submission, validate the input, thread configuration, quote
and context before committing a hold. Only the call that durably won
that hold can attempt the handoff. Keep that rule across processes,
including after losing the database connection or receiving a stale
response. Never take over a hold by age. Success commits one ordinary
inbox observation and the matching receipt together. A crash before
launch can strand an unsent message. A crash after handoff can leave
an accepted message without a receipt. Treat both as uncertain.

### A check cannot send

A second click on an unchanged uncertain submission checks the
original outcome. Make that operation explicit in the protocol. It
must never send, including after an older restore with no matching
row. A repeated first request must also respect any matching hold
or receipt. Check completed receipts before requiring current settings,
a visible quote or an available assistant. They describe the earlier
delivery. Allow no retargeting. Return no quoted text, assistant
context, private configuration or CLI diagnostics to the caller.

Use a distinct request shape that earlier servers reject before
delivery. Keep Today on its server function boundary. The app
endpoint cannot supply a dashboard context. Bound new messages to
the app's 16,000 UTF-16 code units. On the dashboard accept only a
real date in the form `Today, YYYY-MM-DD`.
Only a typed refusal for this submission known to precede reservation
can permit another first attempt. Neither a generic error nor the
HTTP status distinguishes a configuration refusal from an operation
conflict. Treat conflicts, unreadable results and unknown errors as
uncertain, never as permission to retry delivery.

An optional field on the old request would be ignored.
Keep old callers working without promising them retry protection.
Only a versioned success for this operation with a valid observation
ID is confirmation. Reject generic success, a different operation,
incomplete results and unexplained versions. Use strict request and
reply tests across both languages. Keep the existing read and work
actions separate.

### Say what is known

Sending and checking cannot require an immediate loader refresh to
succeed. Keep pending state independent of temporary notices, Today
actions, Undo and dismissal. A failed route refresh must not destroy
the in-memory submission. A new draft in the same view always stays
editable.

Keep ordinary Send and its success feedback. An explicit refusal
before reservation keeps the draft and permits another attempt. After
a missing or unclear result, offer a delivery check for that submission.
If acceptance remains uncertain, tell the person to check the original
inbox before starting another message. Offer an explicit way to start
a separate submission, including in Search where the words are fixed.
That action discards the pending identity without sending or claiming
the first message was cancelled. Label the duplicate risk, preserve
the words and require a separate deliberate Send. Continue to block
a fresh send if a quote is missing.

A receipt confirms acceptance only. It says nothing about assistant
completion or recovery of undelivered text. Reconciliation is manual.

The guarantee requires the original evidence. A restore can erase a
committed hold or receipt. Keep writers stopped while restoring. Compare
the backup with the original inbox, reconcile unclear attempts before
allowing new sends, and never replay old requests from a backup.
A read-only check after such a restore may report uncertainty. Reusing
a fresh first-send request after deleting its history is outside the
guarantee.
