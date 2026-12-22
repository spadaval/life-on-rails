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

## Decisions

### One ID for the life of one submission

The client creates a fresh random UUID at the first explicit Send
for a draft. Keep it in the existing in-memory composer until the
answer is confirmed or that draft is replaced. Bind it to trimmed
text, the channel surface (dashboard or app), and the exact Today
context or quoted message ID. Use the app convention for both Search
and Assistant. A change of text, quote or context starts a new draft,
even if a later edit restores the old words. A successful send followed
by another intentional click in Search has a new ID even if the search
query stays the same. A rerender or a refresh of the inbox data alone
keeps the ID.

A late reply belongs to the submission that started it. It may report
that outcome but cannot clear a newer draft or its quote, or mark a
different send accepted. Reopening a client must never submit on its
own. The web guarantee ends when the composer is destroyed. Android
retains the draft in its existing process scope. We chose this limit
over storing local message text. A user returning after that point
should check the inbox before starting over.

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
Store a versioned fingerprint of the request, its destination and
operation identity, plus the state and resulting observation ID where
known. Keep message text in the existing channel record only. Use
independent keys so an uncertain message cannot block the next one.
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
delivery. An optional field on the old request would be ignored.
Keep old callers working without promising them retry protection.
Only a versioned success for this operation with a valid observation
ID is confirmation. Reject generic success, a different operation,
incomplete results and unexplained versions. Use strict request and
reply tests across both languages. Keep the existing read and work
actions separate.

### Say what is known

Keep ordinary Send and its success feedback. An explicit refusal
before reservation keeps the draft and permits another attempt. After
a missing or unclear result, offer a delivery check for that submission.
If acceptance remains uncertain, tell the person to check the original
inbox before starting another message. A receipt confirms acceptance
only. No claim about assistant completion, automatic reconciliation
or recovery of undelivered text.

The guarantee requires the original evidence. A restore can erase a
committed hold or receipt. Keep writers stopped while restoring. Compare
the backup with the original inbox, reconcile unclear attempts before
allowing new sends, and never replay old requests from a backup.
A read-only check after such a restore may report uncertainty. Reusing
a fresh first-send request after deleting its history is outside the
guarantee.
