---
schema: atelier.mission
schema_version: 3
id: lor-ovu6
title: Give selected existing notes editable Markdown and preserve their older versions
status: done
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-20T08:22:20.102Z
---

## Why

An author can review an existing topic in Markdown, but a note about
the same project may still be editable only through the application.
[The first installation](../lor-pki9/mission.md#result) required a fixed
set. Starting over to move one more page would split its history and
invalidate the author's saved import command.

The [remaining pages exercise](../../items/lor-6a6z/item.md#report)
showed why a folder name, an agent edit or a successful SQL restore
cannot decide which pages to move.

## Outcome

After checking an explicit list of existing notes against their purpose
and history, an operator can add them to the installed topic publisher.
An author can open any one of them in Notes or a text editor and publish
one reviewed change. Retrying it cannot add a second version. A neighboring
page left in SQL still works. A failed installation, a pending edit and
a return to SQL each have a tested recovery path. The journal stays
independent.

## Success criteria

- Inspect two fictional notes and approve exactly one list. Reject a
  stale review, an occupied file, a page with a binding, an unknown
  purpose, a generated brief, the inbox and guidance without reserving
  any rows. Preserve original IDs, sparse versions, authors and timestamps.
- Stop the operator on either side of its reservation, publication and
  file steps. An ordinary writer may finish before the reservation. It
  cannot change a reserved page. Reopening in a fresh process either
  resumes the exact addition or refuses a demonstrable conflict.
- Compare the original topic, a selected note, an unselected sibling,
  a bound page, and a day in a production build. Confirm edit destinations,
  history, links and search. Remove one marker or setting at a time,
  restart cold and keep drafts without exposing stale copies.
- With working files open in an editor, preserve both sides of a race.
  Replay a reviewed import after a lost reply. Restore the scheduled
  command's output with neither source available. Test the former format
  and the new one. Repeat after reversal with newer SQL and journal edits.
  Compare full history, receipts, drafts, sessions, controls and all
  unrelated tables. Keep generated search columns verifiable.

## Scope

[Reservation and publication](../../items/lor-prmg/item.md) come first.
[Serving](../../items/lor-quzl/item.md), [backup](../../items/lor-7c95/item.md)
and [reviewed import](../../items/lor-y3j5/item.md) use those shared
interfaces. The [release exercise](../../items/lor-ylym/item.md) proves
the assembled result. [The decisions](decisions.md#decisions) describe
the compatibility and recovery contract.

Only existing, explicitly classified, unbound, non-digest notes can join.
No future page creation, automatic file watching, new assistant authority,
generated pages, captures, phone changes or live installation. Keep the
journal and existing SQL owners for everything outside the approved set.

## Authority

Use isolated fictional data, stopped outbound work and private test
homes. Build on the build host with only reviewed source inputs. No
production configuration, live jobs, messages, private notes, service
rollout or publishing of page histories. Keep existing assistant,
digest and capture owners. Stop for a decision on a change in product
direction, spending, credential access or possible data loss.

## Result

An author can add selected existing notes to an installed topic history
without moving a neighboring SQL note. The [operator](../../../docs/topic-admission.md)
checks the exact prior membership, purpose, identity and retained history
before reserving a page. [Notes and the file helper](../../../docs/lor-topic.md)
share one publication and let an author repeat a reviewed import after a
lost reply. [Serving](../../items/lor-quzl/item.md#report) withholds disputed
copies and keeps the draft available during a conflict.

All 25 phases of the [compiled rehearsal](../../items/lor-ylym/item.md#report)
passed again in [independent review](../../items/lor-ylym/reviews/1-pisc.md).
With both sources unavailable, the active restore matched 38 tables, 16
pages and 49 versions. A second addition on the relocated copy, reversal
and later SQL and journal edits left 51 versions on the next restore.
The [recovery contract](../../../docs/topic-admission-backup.md) covers
the earlier formats and the new one. An operator must still drain clients
and keep compatible binaries after the first reservation.

This result covers fictional data and the compiled application. It does
not claim a live rollout. Bound notes, digest pages, capture, generated
pages and assistant authority keep their existing writers. The
[remaining read-side effect](../../items/lor-luwt/item.md) can settle a
verified ordinary publication during a settings outage.

## Plan responses

- 1-7m8d.1: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-7m8d.2: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-7m8d.3: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-7m8d.4: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-qy27.1: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-qy27.2: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-qy27.3: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-qy27.4: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 1-qy27.5: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
- 2-vliz.10: fixed in 1f45ecea0cff1a609009cf42a35a53dea684bc57

## Authorization

- Go-ahead from human for the plan at 1337bb6b2eadf956a646494a1aff2f5766a20a92, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-20T08:55:02.139Z: just implement the thing.
