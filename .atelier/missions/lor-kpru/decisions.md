# A mixed read holds both groups until it finishes

## One transaction

A topic and a date can each have a published Git commit ahead of the
SQL projection. Calling two independent readers nests transactions on
different connections. The inner reader misses the outer repair. Two
committed checks followed by an ordinary query leave a gap for another
save. Choose one transaction and hold the topic lock (190027, 1), then
the dated lock (190027, 2), through the final callback.

Use an explicit trial factory. Check that both installations and the
consuming pool target the same test database and server, each owns the
expected repository, guards and member set, and no IDs or slugs overlap.
Keep the one registration per pool in
[client.ts](../../../src/server/memory/client.ts). A second independent
registration must still refuse. Reuse the existing
[publisher](../../../scripts/page-writer-core.ts) for reconciliation.
Clear both write permissions before the callback. Each writer keeps its
own publication order and recovery journal where applicable. A SQL
rollback cannot undo a Git commit or file installation. Test another
interruption after one projection and recovery in a new process.

## Select the narrowest valid read

A verified single slug or a group-only operation can use one publisher.
A mixed index, links, history spanning slugs, default search, changes
feed or recent context must verify every group it can return. If one
group fails, refuse that mixed result. A scoped fallback can exclude the
entire unavailable group. The existing fallback for a dated outage must
never serve an unverified enrolled topic as ordinary SQL. Count absent
results separately from unavailable ones. Do not trade away an open
journal draft or break an ordinary page to achieve this.

Keep SQL-only consumers independent when they do not read either group.
Prove this with morning briefs, digest guidance, assigned subjects and
phone capture. Exercise an actual current role and task context with
fictional pages. Imported text cannot select the assistant or authorize
an action. Keep external runners off.

## Recover before expanding

Existing unbound, non-digest topics are the only eligible topic set.
A new topic, even with the same prefix, remains ordinary. This trial
retains the existing private topic ref and disposable repository rule.
Do not claim a live backup covers the trial. Capture the two refs and
required metadata, dated files and drafts, SQL and recovery records in
one quiescent local fixture. Verify completeness independently after
removing access to both source repositories. Preserve sparse versions,
microseconds, historical titles, metadata, Unicode, CRLF and a head and
retained historical body over 128 KiB. Reverse to latest SQL ownership
for topics only. Prove that a fresh topic edit and a fresh date edit
both survive.

[Page archive](../../../docs/page-archive.md) already separates page
history from the operational records it references. Use independent
fixtures to prove what the other page families require. Track ambiguous
and generated pages explicitly. Resolve role changes and uncertain
phone appends separately before changing their writers.

## How each operation selects a writer

The existing read callback keeps its first argument. Add an optional
second argument to the memory client's `PageWriter.read` for a trusted
single slug. `withPageRead` passes the actual selection. A caller that
needs multiple slugs must omit it. Keep `listPages` conservative for
all prefixes, including `topics/`. A prefix can span frozen membership
and ordinary pages. Delegate `create` only for valid dates. A create for
an enrolled topic returns the existing duplicate refusal. Writes to
unowned topics still use the ordinary path.

Both locks must be held **before** any mixed reconciliation, page table
read or row lock. Otherwise a dated backup or guard operation can hold
the second lock while waiting for the table. Check all four enabled
topic guard triggers on both tables, even for the disposable writer.
Clear each group's transaction-local write setting immediately after
its repair. A failed second repair rolls back the first SQL projection.
Neither a mixed query nor a partial callback may escape in that case.

## How Notes degrades

On mixed refusal, the trial knows its exact frozen topic set. Start a
separate scoped transaction for each possible healthy side as needed.
Never drop to the pool inside a transaction. If only dates are unavailable,
show ordinary pages and verified topics. If only topics are unavailable,
show ordinary pages and verified dates. If neither can be verified,
show ordinary pages only. Filter every list, graph, selected view,
connection, missing link and history before displaying it. An offline
slug is unavailable, never a missing target. The two groups have distinct
banners and exact refused writes. Do not guess scope on unknown errors.

Retain a previously mounted editor for that same head during focus and
refusal. Clear its history and derived views. Never mount a cached snapshot
for another slug, after a move into Graph, on a different version or on
fresh navigation. An edit in a healthy group can still save. Use one
operation identity when the response might have been lost.

## Which claims a restored copy supports

Keep the old writer handle for a refusal check after topic reversal.
Detach that coordinator before registering just the dated publisher.
A fresh ordinary edit then proves ownership returned without a fallback.

The independent wiki exercise compares original SQL and restored SQL.
The archive requires the correct operational table and UUID, no dual
bindings and no duplicated subjects. It cannot check that an existing
subject still has the intended meaning. Check a wrong-kind example and
record the adoption block. Generated means a morning brief in this
exercise. Flag unrecognized slugs for review.

Selecting `agent` by slug does not authenticate its body. Match the
approved fictional bytes and digest membership before evaluating the
successful restoration. On another disposable copy, change that page in
the archive and show what the context readers select. A difference must
prevent adoption. A changed guidance file cannot grant its own approval.
Keep assistant execution and all external actions disabled throughout.
