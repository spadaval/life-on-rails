---
schema: atelier.item
schema_version: 3
id: lor-vszj
title: LoR sends one WhatsApp message when the phone has been silent for two waking hours
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:b9619414-019a-4cc0-b8fc-09a5638dac79
ready: null
trivial: null
caused_by: null
created_at: 2026-12-01T07:19:13.241043133Z
---

## Goal

When the phone's data stops arriving, Sumeet hears on WhatsApp within about two waking hours instead of days later. On 27 Nov 2026 the Fold went silent at 7:07 PM and the first he heard was the morning brief of 29 Nov, 38 hours on; the sidebar's health line (lor-0v56) said so the whole time, but only to someone looking at the dashboard.

This is lor-ppk5's plan, built without waiting for lor-gn1w (phone status reports): the watch reads only `observation.ingested_at`, so nothing in it depends on those reports. Sumeet agreed on 2026-11-10 that LoR may send this one message itself (lor-ppk5, Context). It was asked for directly as LoR task 01a19b1f-7253-79dd-aeac-9a833fd4b107.

Two departures from lor-ppk5, on purpose:

- The threshold is `PHONE_SILENT_AFTER_MS` (2 hours), the one lor-0v56 chose later from 15 days of arrivals, not 90 minutes. The message and the health line then never disagree about whether the phone is silent.
- A silence first seen while the daily cap or the night holds the message back is messaged once that clears, if the phone is still silent. lor-ppk5's wording would have left a silence that began inside another's 24 hours unreported however long it lasted.

## Done when

- [x] A job `phone_watch` runs every 300 s. When the phone's newest `ingested_at` (`phoneLastReport`) is more than `PHONE_SILENT_AFTER_MS` old, it records one `source = system` observation per silence with `payload.kind = "phone_link"`, `state: "quiet"`, `since` (the last arrival) and `messaged: false`.
- [x] When, as well, the local time is inside `LOR_WAKE_START` to `LOR_WAKE_END`, this silence has not been messaged, no silence message was tried in the last 24 hours and `channelConfigured()` is true, it first marks the observation `messaged: true` with `messaged_at`, and then sends one message through `sendMessage` (thread `lor:phone`) saying when data stopped. The message claims no cause.
- [x] When data arrives again it records `state: "back"` once and sends nothing.
- [x] A send that fails is logged and never tried again for that silence, and still counts toward the 24 hours; the job's run is `ok`.
- [x] With the channel not configured the job records with `messaged: false` and its run is `ok`: it is a job of its own in the registry, not one of the channel's, and it does not call `sendMessage` then.
- [x] Database tests with a fake channel port cover: silent inside waking hours sends once; later runs send nothing; silent at night sends nothing until the day starts; a second silence within 24 hours is recorded, not messaged, and is messaged after the 24 hours if still silent; the return is recorded once; a port that throws is tried once across three runs; the channel off records and sends nothing; a phone that never reported is not a silence.
- [x] `lor status` lists the job; the spec's job table, "Who is who" and "The channel" say that this one message is LoR's own.
- [x] `pnpm test`, `pnpm test:db` and `pnpm typecheck` pass.

## Scope

`src/server/phoneWatch.ts` (new), `src/server/jobs/registry.ts`, `src/shared/phoneSilence.ts` for the message's wording, their tests, and `docs/v2-product-engineering-spec.md`. No table, column or setting.

## Report

`phone_watch` is in the registry and runs every 300 s. The watch is `phoneWatch(db, port)` in `src/server/phoneWatch.ts`; the wording is `phoneQuietMessage` in `src/shared/phoneSilence.ts`.

- **One row per silence.** The `quiet` observation's id is `stableId("phone_link", "quiet:<since>")`, so a second run, or a restart, finds the same row. The `back` row is keyed the same way.
- **Marked, then sent.** `UPDATE ... WHERE payload->>'messaged' = 'false' RETURNING` is the claim; only a run that gets the row back sends. A failed send is logged and returns `held: "send-failed"` with the run `ok`.
- **`phoneLastReport` moved** to `phoneWatch.ts` and takes the connection; `status.ts` keeps its no-argument export for the sidebar. `status.ts` imports the registry, so the watch could not import it from there.
- **The message:** "LoR has had no phone data since 3:42 PM. Check that Tailscale is on on the phone." The day is added when it is not today ("7:07 PM on Fri 27 Nov"). It asks for a check and claims no cause; Tailscale being off was the reason each time so far.
- **Not asked for, and left out:** a setting for the threshold or the cap, and any message when data returns.

Checks, run in this worktree: `tsc --noEmit` clean; `vitest run` 235 passed; `vitest run --config vitest.db.config.ts` 164 passed, of which `tests/db/phoneWatch.test.ts` is 9. The binaries were run from `node_modules/.bin` because the worktree's `node_modules` is a link to the main checkout's, which `pnpm`'s pre-script install refuses.

After merge: `pnpm build && systemctl --user restart lor-web`. The phone has been silent since 27 Nov 7:07 PM, so the first run in waking hours would message him about a silence two briefs already told him of; the deploy marks that one row as told.

### Responses

1-wzbu.1: fixed in e3b247a9
1-wzbu.2: fixed in e3b247a9
