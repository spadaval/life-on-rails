---
schema: atelier.mission
schema_version: 3
id: lor-c4tz
title: Keep an authored Markdown edit in local Git and serve it through existing page readers
status: done
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-19T19:43:56.578Z
---

## Why

On 19 December 2026 the owner asked to keep authored knowledge in ordinary
Markdown under Git while preserving the existing clients and operational
records. The archive in lor-v6f3 can recover a snapshot. It cannot yet
show whether an author can keep working through the switch, an interrupted
save and a return to the old writer without losing an update.

## Outcome

An operator can rehearse one bounded group of ordinary authored pages
with a local Git original and one write path. The normal LoR clients
read the same page, history, references and changes. Rebuild the page
view from the Git original and restore the old writer after later edits.
Leave every unrelated page and operational record alone.

## Success criteria

- Rehearse on synthetic pages, including sparse history, a cross-group
  link and a competing edit. Compare exact retained versions, links,
  search, history and change-feed results before and after switching.
- Prove that existing editing paths either make a durable, recoverable
  edit through the selected writer or refuse without losing a draft.
  Interrupt writes at publication boundaries. Restart, reconcile, rebuild
  and reverse the switch with every accepted edit recoverable. Verify
  UI amend, lost append reply and a later retry against rebuilt history.
- Leave existing behavior unchanged by default. Use real Git and a test
  database. Run the writer and recovery suite, existing page, memory
  and API checks, a focused editor browser trial and typecheck. Document
  remaining barriers before any deployment.

## Scope

Exercise ordinary, non-digest, unbound topic pages in a disposable copy.
Keep other groups, role activation, background jobs and operational state
on their current paths. Preserve the existing archive and file capture.

## Authority

Fictional content only. Use isolated local databases and repositories.
No serving database or host configuration, live migration, remote writes
of captured content, external delivery or deletion of originals.

## Result

A committed topic edit survived an interrupted save, a rebuild and a
return to the database writer. The rehearsal in lor-a27b (70761b34)
and lor-r2pv (ffc9002a) used disposable copies only. No existing
installation selects a topic writer.

The browser kept the exact draft through a lost reply, a competing edit
and a focus refresh with the repository disconnected. Reconnecting
saved version 10. The owner could read the topic, follow links and
inspect its sparse history through the existing clients. Replaying the
same identified append produced one change. Reversal kept the latest
edit. See [the reproducible trial](../../../docs/topic-writer.md)
and [independent client review](../../items/lor-r2pv/reviews/1-ntqd.md).

An independent check at ffc9002a passed all 25 writer and client cases,
21 existing memory and API tests, 425 unit tests, typecheck and record
checks. This was one group on a local test database. Before combining
groups, address lor-r2pv/1-ntqd.1. The focus race and unnecessary gate
on non-page searches are tracked as 1-ntqd.2 and 1-ntqd.3. Keep the
daily and weekly file trial in lor-wogz separate.

## Plan responses

- 1-cqek.1: fixed in 9c61408a5cdb1cea8b24f8fb80307644f67f159d
- 1-cqek.2: fixed in 9c61408a5cdb1cea8b24f8fb80307644f67f159d
- 1-cqek.3: fixed in 9c61408a5cdb1cea8b24f8fb80307644f67f159d
- 1-mwgz.1: fixed in 9c61408a5cdb1cea8b24f8fb80307644f67f159d
- 1-mwgz.2: fixed in 9c61408a5cdb1cea8b24f8fb80307644f67f159d
- 1-mwgz.3: fixed in 9c61408a5cdb1cea8b24f8fb80307644f67f159d
- 1-mwgz.4: fixed in 9c61408a5cdb1cea8b24f8fb80307644f67f159d

## Authorization

- Go-ahead from human for the plan at e5d25476ad237acfb97ea383696cd63c5759af71, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-19T19:55:38.596Z: just implement the thing.
