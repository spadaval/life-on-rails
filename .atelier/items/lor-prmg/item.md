---
schema: atelier.item
schema_version: 3
id: lor-prmg
title: Protect an existing note from competing SQL writes as it joins the installed topic history
status: building
mission: lor-ovu6
labels: []
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A117a4d3e-83f8-4140-97be-971ed994fb8c
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:31.696Z
---

## Goal

Move exactly the operator's reviewed existing notes into the installed
history. A second SQL client cannot change a selected page after the
reservation. A stopped operator can prove what happened and finish in
a fresh process without rewriting the journal, making an edit or losing
a file.

## Ready for review

- [ ] Supply `validateTopicEvidence` and replace the SQL constraint on the
  first reservation. Test all supported versions and invalid pairs in the
  [accepted formats](../../missions/lor-ovu6/decisions.md#accepted-storage-formats).
- [ ] Show read-only inspection, explicit approval, status and resumption
  in a synthetic installation. Include two additions on separate runs, a
  nested draft, an unbound project and a similar unselected page. Reject
  missing or changed inputs, bindings, digest pages, excluded families and
  an unsafe or occupied destination.
- [ ] Commit the exact reviewed reservation under ordered locks. Show that
  a competing save either wins before revalidation or refuses after
  reservation. Check ID and slug protection, direct SQL and a previously
  opened client. No repair of a pending journal or gain in authority.
- [ ] Stop before and after reservation, marker, ref, displaced file,
  synchronization, SQL commit and reply. Recover in a fresh process. Show
  the recovery command for a raced file and a safe exit before publication.
  Replay the same approval exactly once and reject changed retries.
- [ ] Keep the reservation under the format 3 control and admission digest.
  Test cancellation before allowPublication, refusal after it, stale
  resume, and repeated, lost-reply and cancelled approvals. No ordinary
  open, observation, reconciliation or capture finishes the extension.
  Verify the typed transition during live and offline history checks.
- [ ] Verify both path trees, extended rebuild, restoreGuards and inactive
  removeGuards. On a nested addition exercise filesStatus, beginSession,
  endSession, reviewFile, importReviewed and resolveFiles. Preserve an open
  original-topic session with a separate unpublished draft.
- [ ] Share a strict history validator and file mapping with recovery.
  Preserve initial enrollment evidence, prior pages, receipts, sessions and
  drafts. Check sparse versions, microseconds, Unicode, CRLF, a large body,
  altered history and a dirty unrelated index. Reject ordinary membership
  changes.
- [ ] Show exact reads and an edit through the installed operator. Reverse
  and check newer SQL, a stale handle and the journal. Show interim refusal
  in pageServing, client, getNotes including fallback, lor-topic and
  backup-postgres.sh with valid settings and real calls.
- [ ] Document the operator recovery path, evidence fields, rebind behavior
  and typed integration hooks. Keep earlier installations and existing
  writer tests working. Typecheck and run the affected suites.

## Scope

Own the installed publisher and guard, file and history contracts. Keep
the original ref, baseline, private topic subtree and journal settings.
Use the [agreed decisions](../../missions/lor-ovu6/decisions.md#decisions).
Own the interim refusals in the app, CLI and scheduled backup. Publish
the shared transition validator, membership discovery and one path
function before handing the final behavior to their separate items.
