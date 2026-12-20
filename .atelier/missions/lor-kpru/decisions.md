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
