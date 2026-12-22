---
schema: atelier.item
schema_version: 3
id: lor-08go
title: Repeat a lost reply after restart and restore on the installed release
status: changes_requested
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-181w
- lor-c62r
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T14:06:43.783Z
---

## Goal

Prove the [mission outcome](../../missions/lor-6dc7/mission.md#success-criteria)
with the production web build, emulator, separate local receiver and
two offline snapshots. Make the trial reproducible.

## Ready for review

- [x] Exercise accepted and uncertain sends through the compiled web
  and phone clients. Lose a reply after commit, restart the service,
  and check before editing. Interrupt the path between handoff and
  observation. Record the independent counts, outcomes, same-text
  repeats and next drafts on each surface.
- [x] Compare an earlier matched set with one holding both receipt and
  uncertain attempt. Restore with the source unavailable. Confirm no
  side effect on check and verify the other evidence named in the
  mission. Keep the tests independent of any real account.
- [x] Verify old and new client combinations. Record operator recovery
  and rollback boundaries, client lifetimes, exact build inputs, test
  commands and any remaining unverified behavior.
- [x] Span the lost response and following route refresh with a
  service outage. Restore service in the same tab. Check the original
  submission, including after midnight and when a quoted message has
  left the recent inbox. No extra delivery, retyping or hard reload.

## Scope

Integrate [web](../lor-181w/item.md) and [phone](../lor-c62r/item.md).
Use the existing release and backup paths. No changes to production
semantics as a substitute for an independent trial.

## Report

A lost reply now has a recovery action in the same tab or phone process.
On all four surfaces Check recovered the accepted send. When recording
failed after handoff, Check kept the message uncertain. Neither case
called the receiver again. These exercises ran against the compiled
service and a local recording command, with no external delivery.

### Repeat the checks

Follow [the delivery trial](../../../docs/assistant-delivery-trial.md)
and [the installed release exercise](../../../docs/installed-page-release.md#check-a-message-after-restoring-an-older-backup).
The web runs used `bash tests/assistant-delivery/run.sh web` and
`versions`. Each Android mode used the same runner and a fresh install
on a disposable API 35 emulator. The app used its real Assistant panel,
controller and HTTP client in a separate rehearsal package.

- [Today, Search and Assistant](../lor-181w/item.md#report) each made two
  deliberate Sends and one Check for the first Send. Each accepted
  response was lost across a real process stop. Refresh failed while
  down. The same tab recovered the original receipt, including the
  previous date on Today and an evicted quote on Assistant. Six commands
  and six observations covered the six deliberate messages.
- With recording interrupted after successful handoff, the three
  composers together made nine calls for six observations and three
  holds. A refused preflight did not consume a handoff. Dismiss, Undo,
  abandoning a pending submission and starting over sent nothing.
  The separate controls and delayed-response cases had three and seven
  calls respectively. An edited question, replacement quote or changed
  Search query survived a late result.
- On [Android](../lor-c62r/item.md#report), the receiver stopped the
  service before truncating the accepted reply. A failed Refresh kept
  the draft and quote. After restart and Refresh the quote had left
  the visible 50. I left the inbox and returned. Check recovered the
  original receipt. I sent the same words again, interrupted recording
  on a third send and checked the unresolved attempt. Both checks
  observed the original IDs. Neither start-over option made a call.
  On the fourth send, the fixture held the response until the screen
  showed changed words and then the original words retyped. The late
  reply left that draft and its duplicate warning visible. Four Sends
  and two Checks made four calls, three observations and one open hold.
- New clients on the earlier server made zero calls. The three older
  web composers and one older Android client each sent once on the
  current server. The earlier Android app displayed only the message.
  The observation retained the correct quote. Earlier clients still
  lack retry protection.

### Build inputs

The compiled service came from `fac251f2235d70539ea80aa2b3e204a839178b55`.
Its archive SHA-256 was
`d3dc0300b2793c9380743d6fd2ffe087138294942f972f0187873f816eabb04a`.
The Android sources matched `cbb05c80734acc8bfdc14fda1707f8111729cfb5`.
The 354-file input manifest and rehearsal APK had SHA-256 values
`db75f4dce8a867a2ac3a44d507589a4308fbb75ade6c7c31e76439660ab67d98`
and `c8c48354436d04f98ab8ecc05c782dea50121c0cbb67e82888db99aac0dea268`.
Both release input comparisons matched this integration revision.
I compared both Android exports from the committed prepare script
with the prepared build inputs and checked both merged manifests.

The earlier release was `b6d759c61d9276ee4718acdf1f31cff68c82a982`.
Its service archive and rehearsal APK had SHA-256 values
`c5bcc3b41031e77fa665ad32f9bdeeb54e69993a6990fa875212ab01fe2dc1cd`
and `7497a6aaea1639968b29c82c3df037ee0f9d0f1f2deeb8e19a2333bf51034e37`.

On the integrated source, TypeScript, 125 PostgreSQL tests and 596
pure tests passed. All three test databases retained 22 migrations.
The phone item's Gradle tests covered both app variants, the Android
host and Wasm Node. Gradle skipped the Wasm browser task. There was
no physical phone, production inbox or live assistant in these tests.

### Two offline restores

All 40 phases of `bash tests/installed-release/trial.sh` passed on
Node 22.20.0, PostgreSQL 18.7 and Chrome 155.0.8059.39. The installed
exercise at `af3c34bbaf732d9b0c5b8ba6ef7c97b3b02ef79c` matched the
committed harness. Before, inside and after the isolation boundary the
SHA-256 inventories matched.

| Input | Files | SHA-256 |
| --- | ---: | --- |
| Source | 321 | `0d0ee1c8cd51d4090554b296a34ad36a5d441829d3dd3ffce521304b179398cb` |
| Exercise | 15 | `293065e65f2d79a8b3a9b0a6f2e6b686240364d9439e9d6ad90035dd5a2e2b18` |
| Bundle | 77 | `fb9a88eaa4b59ab8b2d18b8e22284517d020f2f7cfed3540319b293b6d70b85c` |

The matched sets bracketed two identical messages with different IDs.
Both reached the recorder. Only the first observation committed. After
restart, Check and repeating the original requests left the count at two.
The sets differed by exactly one observation and two submission records.

With the original database and vault unavailable, each restore checked
38 tables, 22 pages, 68 versions and both histories. The older copy
returned uncertain twice. The later copy returned the original receipt
and one unresolved attempt. Neither changed the inventory or added a
handoff. The phone Note returned its receipt and a stale work action
was refused in each copy. The previous active and reversed subject
recovery checks also passed with 67 and 71 versions.

These results depend on retaining the original ID and evidence. Check
remains read-only even if a restore lost the evidence. A fresh submission
or replaying a first submit against that older copy can still duplicate a
message. Keep writers stopped and reconcile with the original inbox before
resuming. [Recovery and rollback](../../../docs/assistant-delivery-trial.md#recovery-and-rollback)
describe the client and service limits.

### Reproducing the review

The first review exposed a locale-dependent Android export. I reproduced
two different manifest hashes for the same files. At `1241d52c` the
current and earlier exports each matched the recorded build manifest under
`C`, `C.UTF-8` and `en_US.UTF-8`. All three runs also agreed on the
original manifest and included paths for each version.

The Assistant outage case now requires a failed inbox GET and the visible
last-available-messages warning before restarting the service. The repeated
web run recorded two failed reads on Assistant, three on Search and three
on Today. All five web cases passed, including both client and server
version orders. This follow-up changed no app, APK or installed-release
inputs.

### Responses

- 1-x8n2.1: fixed in 1241d52c95992c871dc59427ac4cd0a5ee7df3d3
