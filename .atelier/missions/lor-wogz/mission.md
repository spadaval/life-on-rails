---
schema: atelier.mission
schema_version: 3
id: lor-wogz
title: Keep daily and weekly notes as editable Git Markdown while briefs stay in LoR
status: open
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
