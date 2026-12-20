---
schema: atelier.item
schema_version: 3
id: lor-7c95
title: Restore the reviewed additions, earlier topic backups and later SQL edits without either source
status: building
mission: lor-ovu6
labels: []
priority: medium
blocked_by:
- lor-prmg
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ad6e88537-362b-4720-a3f9-93a568bd13b5
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:37.213Z
---

## Goal

Restore a settled extension and its on-disk work with the same confidence
as the original topics. Do not certify a set with incomplete membership
or mix the last Git projection with later SQL after reversal.

## Ready for review

- [ ] Use `validateTopicEvidence` in scheduled capture, `verifyHistory`
  and restore. Verify SQL 3 and disk 2 in the new matched format. Test the
  [accepted formats](../../missions/lor-ovu6/decisions.md#accepted-storage-formats).
- [ ] Use the same transition validator and path function as the publisher.
  Verify settled admission history and membership evidence on capture,
  offline read and restore. Require both anchored exclusions before
  restoring files. Include a cancelled first reservation in format 3 and
  prove the next ordinary capture and resume policy.
- [ ] Run the scheduled entry with otherwise valid settings. Show pending
  admission, missing evidence, damaged history, malformed directory state
  and a moving editor refuse before success or rotation. Keep a positive
  control for each older supported format.
- [ ] With both sources absent, restore and validate settled additions and
  an interrupted ordinary save. Preserve an extra draft, a displaced file,
  empty directories, the journal session, all versions, membership evidence
  and exact receipts. Reject bad metadata, unsafe paths, locale mismatches
  and occupied destinations.
- [ ] Exercise another extension on a relocated active copy. Reverse the
  enlarged group, save an ordinary SQL edit and a journal change, capture
  again and restore. Compare every table and prove inactive history cannot
  replace either edit.
- [ ] Document supported formats, gates and recovery limits. Run the backup
  suite immediately before archive regression, plus affected writer suites
  and typecheck.

## Scope

Own the scheduled command and offline recovery. Keep compatibility with
dated-only and pre-extension matched sets. Use the shared transition and
path validator. No automatic replay of an uncertain admission.
