---
schema: atelier.mission
schema_version: 3
id: lor-wogz
title: Keep daily and weekly notes as editable Git Markdown while briefs stay in LoR
status: done
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-19T20:05:50.245Z
---

## Why

On 19 December 2026 the owner chose to keep morning briefs in LoR and
move the editable daily and weekly notes to a private Markdown vault.
A snapshot alone would leave the next nightly write or Review save in
the old store. Two independent writers could lose an edit.

## Outcome

A daily or weekly note has one Git original and an ordinary Markdown
file. Today, Review, Notes and the agent can keep using their existing
interfaces. A user can safely edit the original in a text editor. An
operator can reconcile or reverse the change after a later edit.

## Success criteria

- Rehearse on a restored copy with fictional versions and cross-group
  links. Preserve every selected ID, slug, title, retained version, body
  and provenance field. Prove new days and weeks use this same writer.
  Keep the morning brief and all unselected data outside it.
- Drive the real day CLI, page API and CLI, Today, Notes and Review.
  Verify each consumer in decisions.md, including after interruption,
  file editing, rebuild and reversal. A missed reply, stale version or
  competing file edit cannot lose a draft or apply an append twice.
- Run the documented switch, fresh backup and restore cycle, including
  a later app edit and an external file edit. Rehearse the inverse with
  the same checks. Preserve old originals, unrelated working files, the
  index and branches. Document evidence and any adoption blockers.

## Scope

Reuse lor-c4tz's Git writer and projected page view. Add opt-in dated
ownership, file editing, guarded activation, backup, comparison,
rollback and normal client support. Keep other installations unchanged.

## Authority

Implement the operator path here. Verify with disposable databases,
local repositories, loopback and fictional fixtures only. No activation
on an owner's installation, private examples, remote data transfer,
unsolicited delivery, role change or deletion of originals in this
mission. An operator controls installation separately.

## Result

A day or week can now use one Git history and an ordinary editable
file. [The writer](../../../docs/dated-writer.md) handles first saves
from Notes, Review, the API and CLI. Today reads past days. A user
can [review and import one saved draft](../../../docs/lor-journal.md)
without printing the rest. Briefs remain database pages.

On the product tree merged at 92e37c42 a fresh run under an ordinary
PostgreSQL 18 owner passed 103 dated tests, 34 archive and connection
tests and 439 unit tests. The original socket check asked for a setting
that owner could not read. The replacement proves the same backend
through an independent connection to the selected socket. It needs
a trusted socket directory and one extra connection slot.

In the production build, a lost weekly reply kept its operation key and
the newer draft. An editor import and an app draft both survived a
conflict. During a dated outage, ordinary pages and briefs stayed usable.
Returning from Graph no longer brought back an unavailable page.

With the source offline a scheduled-command backup restored all 34
tables, 14 file and control entries, both saved drafts and a held edit.
A later edit survived reversal and restart. An ordinary save left the
frozen files and Git history alone. A separate fictional installation
recovered after a failed start and after a stop just past reversal.

This is an operator opt-in on Linux. Coordinate external editors for a
guaranteed backup. Unsaved buffers, a power cut, physical phone behavior
and storage on another machine were outside these tests. The private
Git ref and all dated backup sets need separate protection and retention.

## Plan responses

- 1-evxd.1: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305
- 1-evxd.2: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305
- 1-evxd.3: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305
- 1-ku1k.1: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305
- 1-ku1k.2: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305
- 1-ku1k.3: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305
- 1-ku1k.4: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305
- 1-ku1k.5: fixed in c3ae62e56bd52e3b21d8a9f3fc793cca79199305

## Authorization

- Go-ahead from human for the plan at cd925cce81949d8bd166f4be76311e23b19a3b61, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-19T20:19:28.185Z: just implement the thing.
