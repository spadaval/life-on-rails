---
schema: atelier.item
schema_version: 3
id: lor-ies9
title: The program's lead records that Atelier Server's cards are proven live
status: open
mission: lor-a2s1
labels:
- needs-human
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:05:44.275Z
---

## Goal

Nothing is deleted from LoR until the cards' new home is proven. This item is that proof's record, and every later item of lor-a2s1 waits on it.

The lead of the owner's workshop cleanup, who runs the cutover, closes it. No agent working on lor-a2s1 starts or closes it. It is labelled `needs-human` because the proof is outside this repository and only that lead holds it.

## Ready for review

- [ ] Every row of `follow_up_card` was imported into Atelier Server and compared with the export of lor-nc5h, row for row.
- [ ] T3's sidebar and `atelier card` read and write Atelier Server, and a reply to a card reached its thread there.
- [ ] `LOR_CARDS_READ_ONLY=1` is set in LoR's live env file, and a card write to LoR answers 409 `cards-moved`.
- [ ] The cutover has stood long enough that rolling it back is no longer wanted.

To clear it, from a checkout of this repository: `atelier publish close lor-ies9 "<what was checked, and when>"`, then `git push origin main`.

## Scope

- A record only. The work it reports happens in other repositories.
