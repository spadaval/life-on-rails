---
schema: atelier.review
schema_version: 3
round: 2
commit: 7737f5a26c8634af40d0dcf9136885cc2254be50
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aafd9ee59-a86b-4dee-aed9-a4d24ba1cfa0
model: grok-4.6
verdict: approve
created_at: 2026-12-20T04:51:09.061Z
---

## Summary

Approve the revised plan. The eight first-round findings are closed in
`86a38108`, with answers recorded through detached `a6998132`. Plan files
at Atelier's pin `7737f5a` match that revision.

I read `mission.md`, `decisions.md`, and items `lor-zxxk`, `lor-jly1`,
`lor-uwx6`, `lor-6h1r`, and `lor-b29s` at `a6998132`. I checked that
against `scripts/page-writer-core.ts` (distinct-repo `mixedTrial`, topic
`refs/lor/` refusal, unprefixed publish paths), `scripts/backup-postgres.ts`
and `scripts/dated-backup.ts` (dated-only capture, lock `190027, 2` then
table locks), `src/server/memory/{client,datedServing}.ts` (days/weeks
gate; any `LOR_DATED_*` opens Git), `scripts/{ui-dev,ui-server}.sh`,
`scripts/backup-postgres.mjs`, and the systemd units. Repository-only
plan review: no builds, network, services, databases, or personal data.
I did not read the other round-two review.

The DAG still fits: install first, then serving, backup, and file import
in parallel, then the owner exercise. The new boundary, settings table,
and recovery sections give parallel items the same contracts.

## Finding 1: Important: Post-reversal settings contract is unspecified across serving (`lor-jly1`), scheduled backup (`lor-uwx6`), and the shared env file
Recommendation: fix now
Was: 1-iaxr.1
Now: fixed

For 1-iaxr.1, `decisions.md` Settings after a switch makes both services
read one environment. Inactive control plus `off` and a matching vault
and prefix serves SQL topics and still captures the frozen history.
Unset topic settings after reversal serve SQL and refuse the scheduled
command. Relocated restore rebinds active and inactive controls to the
fresh vault before startup. `lor-jly1` and `lor-uwx6` apply that table;
`lor-b29s` uses one off-mode file after reversal.

## Finding 2: Important: Adoption-time journal verification vs single-group outage isolation and shared-checkout disconnects are underspecified
Recommendation: fix now
Was: 1-iaxr.2
Now: fixed

For 1-iaxr.2, journal identity is compared only at inspect and activate.
An exact topic operation after activation never opens the journal.
A one-sided outage moves only that publisher's marker and restores the
same bytes. `lor-zxxk` reopens a topic with the journal marker absent.
`lor-jly1` and `lor-b29s` use that marker disconnect, separate from
missing configuration.

## Finding 3: Important: Topic file-conflict recovery (`files-status` / `resolve-files`) and guard-repair commands are missing from `lor-zxxk`
Recommendation: fix now
Was: 1-iaxr.3
Now: fixed

For 1-iaxr.3, Recovery and intermediate releases require `files-status`
and pinned `resolve-files`, a change between inspection and resolution,
`rebuild`, `restore-guards`, and inactive-only `remove-guards`.
`lor-zxxk` exercises those commands. `lor-b29s` recovers a racing save.

## Finding 4: Important: Git exclusion / local path protection contract is ambiguous at the `lor-zxxk` / `lor-uwx6` seam and missing from `lor-uwx6`'s restore checks
Recommendation: fix now
Was: 1-iaxr.4
Now: fixed

For 1-iaxr.4, exclusion is a literal anchored `/<topic prefix>/topics/`
line in `.git/info/exclude`, checked with overrides disabled, an empty
index selection, and effective ignores. A tracked ignore file is not
enough. The check runs at adoption, open, reconcile, import, publication,
backup, and restore. Missing protection blocks that publisher.
`lor-uwx6` installs and verifies exclusion before writing destinations.

## Finding 5: Important: Test and dev launchers are not updated in `lor-jly1` to clear `LOR_TOPIC_*`, risking live vault leakage into test runs
Recommendation: fix now
Was: 1-iaxr.5
Now: fixed

For 1-iaxr.5, `lor-jly1` clears all three `LOR_TOPIC` settings next to
the dated ones in `scripts/ui-dev.sh`, `scripts/ui-server.sh`, and the
verify-lor launcher, adds blank `.env.example` entries, and proves with
sentinels that inherited operator settings cannot load.

## Finding 6: Important: Pin one vault Git directory, two refs and two file prefixes
Recommendation: fix now
Was: 1-rl6l.1
Now: fixed

For 1-rl6l.1, both publishers use one real Git directory. Activation
refuses another repository, a trial marker or schema, and a nested Git
directory. Working path and Git body path are both
`<topic prefix>/<slug>.md`. The dated ref stays. `lor-zxxk` proves both
path forms and rejects a second Git directory.

## Finding 7: Important: Refuse the current backup as soon as topic control exists
Recommendation: fix now
Was: 1-rl6l.2
Now: fixed

For 1-rl6l.2, `lor-zxxk` makes the current scheduled entry refuse a
production or trial topic schema under locks `(190027, 1)` then
`(190027, 2)`, with no dated-only success or rotation, and blocks stale
topic reads on the app path. `lor-uwx6` replaces that refusal with
matched capture and keeps trial refusal.

## Finding 8: Important: The operator confirms the complete eligible set, not a subset
Recommendation: fix now
Was: 1-rl6l.3
Now: fixed

For 1-rl6l.3, the Outcome requires the complete inspected list; a subset
must refuse. Inspect's full inventory is confirmed; a subset, duplicate,
or changed binding or content invalidates it. `lor-zxxk` and `lor-b29s`
prove the refusal. New topics stay on SQL after activation.
