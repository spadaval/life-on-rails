---
schema: atelier.item
schema_version: 3
id: lor-4u4w
title: LoRA can search and read every note in the vault, and today, over the tailnet
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- e41cd39b-cea4-4d4c-9a68-bc670feb56ef
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T21:13:06.614Z
---

## Goal

LoRA is the assistant the owner talks to, and until now it could not read their notes. This
gives it one read-only place to look: any note in the vault, how today stands, and the thread
where work is left for the assistant.

## Ready for review

- [x] A question in ordinary words finds the right note in any folder of the vault, with the lines that match.
- [x] LoRA can read a whole note, in parts when it is long.
- [x] Hidden folders, ignored files, links out of the vault and paths outside it cannot be read.
- [x] Briefs, the inbox, goals, tasks and people are found too, and a page with a file is listed once.
- [x] It answers over the tailnet with the owner's Tailscale login, like the phone's other reads.

## Scope

In: `src/server/voice.ts`, its routes under `/device/voice/`, tests and the spec. Out: LoRA itself,
which lives in the voice-companion repository, and any write.

## Report

LoR's own search indexes only Journal and Wiki, and Postgres full-text search needs every
word to be present, so a spoken question often found nothing. This search reads the files and
ranks by how many of the words, and how rare they are.

- Searching all 230 real notes takes under 50 ms, so there is no index to keep fresh.
- `/device/` is also reachable with the phone's Cloudflare service token. That token could
  already read tasks, people and the calendar; it can now read notes as well.
- Tried by hand with six spoken-style questions against the real vault. Five put a clearly
  relevant note first, and the sixth put it third.

### Responses

- 1-rtxr.1: fixed in b23d726e6fcc7fdd502ae5c5eede878d15d11813
- 1-rtxr.2: fixed in b23d726e6fcc7fdd502ae5c5eede878d15d11813
- 2-wfr0.3: fixed in 3942f136c34c84c947d982c69c6ec14d36703bb2
