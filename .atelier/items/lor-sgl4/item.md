---
schema: atelier.item
schema_version: 3
id: lor-sgl4
title: The LoR and T3 panels and the upload retry the moment a network returns
status: ready
mission: lor-l9a7
labels:
- chain
- launcher
- bug
priority: medium
blocked_by:
- lor-f86f
implementers: []
ready:
  by: conversion
  at: 2026-11-10T06:11:33.741700458Z
trivial: null
caused_by: null
created_at: 2026-11-10T05:48:59.678516339Z
---

## Goal

On the Fold the LoR and T3 panels are usable soon after Tailscale is switched on, and queued rows upload then. Sumeet (2026-11-10): the panels need Tailscale connected and "seem to take an absolute eternity" to connect once it is enabled, which makes them "too frustrating to use mostly".

Most of this shipped with lor-8lf8 (804da9f7): `LorApp` registers one default-network callback that enqueues a sync, refreshes `LorReads` and reconnects T3 at once, and the app reaches LoR through Cloudflare Access, so Tailscale is no longer needed. What is left is a read already in flight when the network returns: `LorReads.refresh()` waits behind it for up to 35 seconds (one mutex around each read; 15 s to connect, 20 s to read).

## Done when

- [ ] On `T3_Phone_API35` against the test server and a scratch T3 server, with a LoR block and the agent page on screen: the emulator's network is switched off until both show their greyed last reply, then on, and both show live data within 5 seconds (the flow log with times, and screenshots, as receipts).
- [ ] A read in flight when the callback fires is abandoned: `LorReads` closes that read's connection and starts the new one at once, and the abandoned read's failure is not shown. A JVM test with a client that blocks for 20 s shows the new read starting within a second of the callback, not after the block.
- [ ] On the emulator the same check is run with the network returned while a read is in flight (the network switched on within 5 s of a minute's read starting, by the flow log): live data still shows within 5 seconds.
- [ ] No timer or polling is added: `LorReads` still reads once a minute while held, and the backoff's limits are unchanged.
- [ ] The spec's launcher lines on reading LoR and on T3 say the app retries on a network change.
- [ ] `assembleDebug testDebugUnitTest` passes on boat.

## Scope

`android/` `LorApp.kt`, `t3/T3Connection.kt`, `net/LorReads.kt`, `sync/` for the enqueue; the spec.

## Context

- `net/LorReads.kt` holds one mutex around each read (`one.withLock`), and `net/LorClient.kt` blocks for up to 15 s to connect and 20 s to read. Cancelling the coroutine does not interrupt that blocking call; closing the connection (`HttpURLConnection.disconnect()`) from the callback does.

## Links

Relationships of the old record that the new format has no field for.

- discovered_from: lor-l2zj (Real Fold: LoR and T3 panels)
