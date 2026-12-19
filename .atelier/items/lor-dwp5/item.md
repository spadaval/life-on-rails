---
schema: atelier.item
schema_version: 3
id: lor-dwp5
title: Keep ordinary dated files editable without replacing a concurrent draft
status: approved
mission: lor-wogz
labels: []
priority: medium
blocked_by:
- lor-uda1
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Afce67655-dcc1-4f0d-9aa6-f0a1ad500f97
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A127276a7-43e3-4f95-a277-2cfba27f5ec5
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T20:08:54.558Z
---

## Goal

A daily or weekly original opens as ordinary Markdown. An editor can
work on a note, close it and return control without losing another edit.

## Ready for review

- [x] Materialize the committed bodies under the chosen prefix. Check
      exact bytes including a missing final newline. Cover symlink and
      hardlink refusal, traversal and moved directories. Refuse an
      unrelated destination and preserve the index, staged and unstaged
      edits, HEAD and other refs.
- [x] Add per-note edit, status and import controls per decisions.md.
      Keep another note writable. Refuse app edits during ownership,
      survive a restart and reject a stale return. Include a no-op, an
      edit made without a session, a missing file and a later edit.
- [x] Interrupt file publication and race an external replacement. Verify
      both versions remain recoverable. Demonstrate safe recovery after
      a published commit and test with a dirty index. Do not retry on
      unexplained divergence or erase a work file to fix it.
- [x] Include files, pinned history and pending drafts in a private,
      restorable backup. Restore in isolation. Exercise reversal and
      test unrelated vault and database data. Document the operator
      sequence and remaining limits. Run writer checks and typecheck.
- [x] Use a normal editor-style rename with and without a session. Test
      unowned import against the expected version and file digest. Keep
      a displaced draft through interruption and restore. Verify file
      attribution, no UI amend, new-file refusal and a changing backup.

## Scope

Use lor-uda1 for publication and receipt handling. No general file
sync, remote access, editor plugin or live deployment.

## Report

Ordinary dated Markdown now uses the real `scripts/dated-files.ts` adapter.
It implements the existing DatedFiles contract, compares exact bytes across
editor renames, and binds operations to verified directory descriptors.
A durable journal precedes displacement and exclusive installation. Unknown
arrivals refuse completion while retaining both the Git body and every
saved draft. No index, branch, unrelated ref or unrelated working file is
changed. File ownership, receipts and SQL publication remain in lor-uda1.

The explicit adapter factory is `createDatedFiles({repository, prefix})`.
The operator CLI adds `files-status`, `resolve-files` and `backup`; `edit`
returns the ordinary relative file path. Status includes published/draft
text, version, digest, session, missing files and recovery paths. Resolution
checks the observed fingerprint under the publisher lock and retains all
displaced copies. The unchanged writer interface and complete editing,
resolution, backup, isolated restore and reversal sequence are in
`docs/dated-writer.md` for lor-sknk.

Round-one findings 1–3 are fixed. Rename and in-place saves after link
creation or just after staging-link removal remain inspectable and can be
resolved without losing the Git publication or editor draft. Recovery
re-stages missing or altered candidates from the verified Git body under a
fresh journaled UUID, retaining surviving candidates. Unknown candidate
bytes require approval, and another edit after approval refuses again.
The pending journal now records explicit permission to recreate an observed
missing destination. Status and backup accept only the journal's proven
two-link inode pair; third links, unrelated hardlinks and symlinks refuse.
The API is unchanged, with no retry or automatic merge.

Validation: `pnpm test:dated-writer` passed 65 checks, `pnpm test:topic-writer`
passed 25, `pnpm test:topic-memory` passed 21, and `pnpm typecheck` passed.
`atelier check` and `git diff --check` passed. Seven focused regressions
failed against the original implementation before the fixes. Only fictional
vaults and the three assigned dedicated, pre-migrated disposable databases
were used, with explicit URLs, the env
file disabled and jobs/boot disabled. The suites ran sequentially and did
not run migrations.

Evidence includes BOM/CRLF/no-final-newline materialization; dirty index and
unrelated refs/paths; rename saves with and without sessions; clean no-op,
release, missing files, stale base/digest and new-file refusal; file
attribution without UI amend; continued writes to another note; eight killed
process boundaries; a second kill while re-staging a missing or altered
candidate; early and late editor races; explicit missing-file resolution;
and moved-directory refusal. Independent full SQL/bundle/files restores
cover both a displaced draft and a still-attached staging pair, each with
another note's owned saved draft. Read-only status and backup preserve the
source files, journal and SQL. Both restores reconcile, import and reverse
while preserving unrelated database pages. A separate test proves the backup
includes a journaled candidate before the ref advances, without creating another ref.
A changing capture is retained as incomplete and cannot be certified.

The CLI approval-only return and the backup's restriction to the two dated
directories from `707da461` are preserved with their tests. That commit also
fixes optional finding 4. The parent thread will integrate newer main
changes and arrange a fresh independent review.

Limits: Linux /proc, directory fsync and a single local filesystem are
required. Writers must be drained for backup/restore; no protocol sees an
unsaved editor buffer. The backup includes the full selected database and
the dated tree/state/history, not other vault directories or refs. Recovery
copies have no automatic cleanup. Restore relocation explicitly rebinds
only the isolated database's repository field. No physical power-cut test,
network filesystem, client/browser activation or live-system change was
performed. Client wiring remains lor-sknk. Independent review is pending;
this item is submitted without merge or push.

### Responses

- 1-fkup.1: fixed in 50c54b5b09391592bd0fb481e4ab67ad290cee9c
- 1-fkup.2: fixed in 50c54b5b09391592bd0fb481e4ab67ad290cee9c
- 1-fkup.3: fixed in 50c54b5b09391592bd0fb481e4ab67ad290cee9c
