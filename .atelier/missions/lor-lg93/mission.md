---
schema: atelier.mission
schema_version: 3
id: lor-lg93
title: Keep subject notes editable in Git through contact merges and project changes
status: done
labels: []
lead: null
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-20T11:04:41.995Z
---

## Why

A second contact for the same person can disappear in a merge. Its
note must survive even when both contacts had one. A project with a
history can be archived, while deleting a project without history can
detach the note. The [earlier recovery controls](../../items/lor-6a6z/item.md#report)
also restored a UUID on the wrong kind of subject. A valid foreign
key alone cannot tell a worker that the note is about its task.

## Outcome

An author can edit a reviewed subject note in Notes or Markdown, then
rename, merge, archive or delete the subject with the same effects as
today. Readers see the right current link and latest saved text, or a
clear refusal if that cannot be established. Restoring earlier wording
does not recreate a contact or reattach a detached note. A full system
restore returns the links and wording together as of its capture.

## Success criteria

- Keep the existing histories, page identity, text, retained versions,
  authors, timestamps, drafts, receipts and earlier approvals. Admit
  existing subject pages only by an explicit checked list. A competing
  save or change of subject either wins before review takes effect or
  cannot change the reservation.
- Exercise two renames, both entity merge cases, a project archive and
  a history-free delete. Compare the actual links, waiting tasks,
  context and card previews with ordinary SQL behavior. Change no
  version for a link change. Interrupt a page edit around a merge and
  recover the latest text with the new link exactly once.
- Prove older installations still work. A cold or warm failure cannot
  show stale text, submit a change to an unverified subject, leak
  hidden page names or select a different task's pages. Keep unrelated
  operational work and independent journal use available.
- Recover the scheduled backup in an isolated environment with both sources
  unavailable. Test a different kind and a different incarnation with
  the same UUID. Reverse on a copy. Keep later SQL edits and links
  through another restore. Compare a production build, command line
  and API with the same evidence.

## Scope

1. [Verify a subject and protect its note before publishing the first editable file](../../items/lor-6t5f/item.md).
2. [Keep both notes when two contacts merge and preserve the page when a project disappears](../../items/lor-w0fa/item.md).
3. [Show only verified note text on task, project, people and Notes screens](../../items/lor-zhbr/item.md).
4. [Restore the latest subject links with the text and reject a reused UUID](../../items/lor-yjyb/item.md).
5. [Prove the shipped editor, worker context and restore agree after a merge](../../items/lor-s1cj/item.md).

The first item waits for the [unbound release](../../items/lor-ylym/item.md).
Implement link operations next. Once the transactional helpers and
fixtures are available, readers and recovery can proceed in parallel.
Final acceptance needs all four.

Use the [decisions](decisions.md#decisions) with the installed publisher
from [reviewed admission](../lor-ovu6/mission.md). Preserve ordinary
page creation and withhold unavailable duplicate targets. Leave
auto-import, contact matching, the capture inbox, roles,
digest policy and generated pages alone. This work changes neither
who a worker is nor which pages the worker is allowed to see.

## Authority

Use isolated fictional data, private test homes and jobs disabled.
Build reviewed public source only on the build host. No messages, live data,
external sync, device access, live deployment or publishing page
history. Keep operational records in PostgreSQL. Stop for a decision on
a product change, spending, credential access or possible data loss.

## Result

A [reviewed note](../../../docs/subject-notes.md#review-and-reserve-a-linked-note)
keeps its Markdown history when its contact or project changes. During
a [merge](../../items/lor-w0fa/item.md#report), a contact without a
page inherits the other contact’s page. If both contacts had pages,
the survivor keeps its page and the other note stays readable on its
own. An interrupted edit can finish against the new link without
transferring it back.

[Readers](../../items/lor-zhbr/item.md#report) withheld unverified text
and links. A worker missing a required page received a diagnostic and
no partial instructions. The editor kept its draft. A second task, an
unrelated SQL page, phone capture and the journal remained available.

All 37 phases of the [compiled exercise](../../items/lor-s1cj/item.md#report)
passed in [independent review](../../items/lor-s1cj/reviews/1-c89x.md).
The [matched backup](../../items/lor-yjyb/item.md#report) restored the
pending edit and the surviving contact with both sources unavailable.
A second restore kept the later transfer and edits after reversal. Each
transition records how many reviews had settled or been cancelled, so
recovery can distinguish a page that joined before a merge from one
that joined later.

The tests used fictional records with external delivery and job
dispatch disabled. [Installation](../../../docs/subject-notes.md#what-to-verify-before-restarting)
requires a reviewed list, a drained service and a separate restore.

## Plan responses

- 1-e3pl.1: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
- 1-e3pl.2: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
- 1-e3pl.3: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
- 1-vxqg.1: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
- 1-vxqg.2: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
- 1-vxqg.3: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
- 1-vxqg.4: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933
- 1-vxqg.5: fixed in 0b40c0655e3b4931deb799040825b2debf1c0933

## Authorization

- Go-ahead from human for the plan at 7f1eaac0a95b4b3419b46884ac68238543ada7fa, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-20T12:52:15.418Z: just implement the thing.
