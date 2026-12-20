---
schema: atelier.mission
schema_version: 3
id: lor-7oif
title: Keep a phone Note recoverable after the inbox accepts it and the reply goes missing
status: done
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-20T09:10:42.313Z
---

## Why

The owner asked on 19 December 2026 to preserve capture while moving
authored pages to Git. The [lost reply test](../../items/lor-6a6z/item.md#report)
showed an obstacle in the current phone path. A Note can reach the inbox
twice when the response to the first append disappears. The same words
in history cannot tell a deliberate second Note from a retry.

Keep the operational inbox in SQL during this work. Resolve the retry
problem at the place where Note is accepted, before changing who owns it.

## Outcome

A phone user who taps Save note can recover that submission after closing
the sheet, losing the reply or restarting the app. Checking or retrying
the same submission cannot append twice. The original words stay
distinguishable from a newer draft. Saving identical words again on
purpose still creates a separate entry.

The server can demonstrate which operation it accepted and which version
it returned. A backup restores that evidence alongside the inbox.

## Success criteria

- Repeat the [old lost reply](../../../tests/remaining-wiki/capture-recovery.trial.ts)
  with fictional data. Prove the new path commits one append and one
  matching receipt across concurrent requests, a dropped response, a
  fresh server process and a later edit. Exercise different text under
  one ID and the same text under two IDs. Check a retry with the sheet
  still open, including after later typing.
- Run the phone unit and shared UI tests. With a real test app, stop its
  process after acceptance and before delivery of the reply. Reopen it,
  observe no send, check the original Note explicitly and keep later
  text intact. Show that an old server, wrong destination, generic
  success or altered reply cannot clear it or cause a legacy append.
- Restore a matched backup with the original database and repository
  inaccessible. Use the retained receipt from a new server process.
  Check an older set missing that acceptance and refuse a stale send.
  Confirm Task, legacy HTTP Ask, direct T3 Ask and other capture paths
  still have their existing owners.
- Record commands, versioned inputs, number of appends, checks, manual
  taps and lost drafts. Use a Mac or boat emulator and fictional inputs.
  This does not demonstrate a live inbox switch, a physical phone,
  recovery of a lost phone or delivery to a real assistant.

## Scope

[Server acceptance](../../items/lor-i1a0/item.md) provides the first
working path. [Phone recovery](../../items/lor-o0yw/item.md) uses it.
[Interruption and restore](../../items/lor-nkfp/item.md) checks both
together. The [decisions](decisions.md#decisions) specify what counts
as confirmation.

Limit this to Quick Capture's Note. Keep existing routes working for
older phones. Do not change Task, Ask Agent, the assistant inbox, other
writers, account setup or the capture gesture. Do not enroll the inbox,
migrate old attempts or infer delivery from text.

## Authority

Use fictional inputs on dedicated test databases, throwaway app storage
and a disposable emulator. Review the migration and test it on copies.
Keep app builds off the development server. Do not touch live data or
settings, enroll devices, use personal credentials, start deliveries,
publish an APK or install it on the owner's phone. Stop for owner
judgment before changing product direction, permissions, spending or
risking data loss.

## Result

The [server](../../items/lor-i1a0/item.md#report) now commits an inbox
append and its receipt together. An exact retry gets the same result.
The [Android client](../../items/lor-o0yw/item.md#report) keeps the
submitted words and later draft separate, even through a process stop.
The older client still has no request identity.

The [emulator trial](../../items/lor-nkfp/item.md#report) made 15 checks
and four save attempts. One transaction rolled back. The three accepted
Notes included two deliberate saves of the same words. A lost reply and
an app restart caused no duplicate append or lost draft. Reopening sent
nothing. A different address blocked both retry and status lookup.

With the source offline, the earlier restore required inbox review.
The later restore returned the original third receipt. All 37 tables
matched their respective snapshots after relocation. The
[repeatable test](../../../tests/note-recovery/README.md) passed again
with the admission checks on `edf61a15` using the scripted driver.
The emulator ran the Android and server inputs at `8152d0d3`.

The inbox stays in SQL. Apply the additive migration before using the
new client. Keep one serving process. [Reconcile old attempts](../../../docs/phone-note-capture.md)
before retrying across an older restore. A page archive cannot recover
these receipts. The trials used fictional data and an isolated package.
They did not upgrade a live client or prove recovery of a lost phone.

## Plan responses

- 1-aecb.1: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
- 1-aecb.2: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
- 1-fr87.1: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
- 1-fr87.2: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be
- 1-fr87.3: fixed in c22e34af35c14ddc69e441d39cf97677a5c037be

## Authorization

- Go-ahead from human for the plan at 09d0980ca3c44929a4dd0a254e4551a24563bc79, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-20T09:40:33.817Z: just implement the thing.
