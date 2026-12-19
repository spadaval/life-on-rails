---
schema: atelier.review
schema_version: 3
round: 2
commit: 8fb2f36a92331dfddd0ec0862ba33fd99c62cd91
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A6fdcbaac-1f72-4137-8b80-2ca987e4d69e
model: null
verdict: approve
created_at: 2026-12-19T21:45:35.273Z
---

## Summary

Reviewed the full diff `main...8fb2f36a92331dfddd0ec0862ba33fd99c62cd91` (including the round-2 fixes in `707da461` and `50c54b5b` and the merge of `main` in `8fb2f36a`) across `scripts/dated-files.ts`, `scripts/dated-backup.ts`, `scripts/dated-pages.ts`, `docs/dated-writer.md`, `tests/dated-writer/vault.test.ts`, and `tests/dated-writer/vault-worker.ts`, alongside `scripts/page-writer-core.ts`, `scripts/dated-contract.ts`, `scripts/page-archive.ts`, and `.atelier/missions/lor-wogz/decisions.md`.

Validation run serially against the three assigned pre-migrated disposable `*_test` databases with `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, no migrations replayed, and synthetic temporary vaults:
- `git diff --check main...8fb2f36a92331dfddd0ec0862ba33fd99c62cd91`: passed.
- `atelier check`: passed.
- `pnpm typecheck`: passed.
- `pnpm test:dated-writer`: passed (65/65 tests).
- `pnpm test:topic-writer`: passed (27/27 tests).
- `pnpm test:topic-memory`: passed (21/21 tests).
- 13 independent adversarial probes in a fresh temporary directory covering:
  1. Full isolated restore of an `after-journal` backup using `git bundle unbundle` + `update-ref` per `docs/dated-writer.md`, verifying artifact SHA-256 hashes and 0700/0600 modes, followed by `DatedWriter.open()`.
  2. In-place edit during the `after-link` two-link window -> `datedFileStatus` -> `backupDatedVault` -> isolated restore -> refusal before approval -> `resolveDatedFiles` -> `DatedWriter.open()`, verifying both the published body and retained in-place draft.
  3. Explicit missing-file approval followed by an unexpected editor arrival before `reconcile` (refuses and retains the arrival).
  4. Draft approval (non-missing) followed by file deletion before `reconcile` (refuses as missing until missing is explicitly approved).
  5. Invalid UTF-8 bytes racing `before-displace` (reported as `invalid-utf8` / `body: null` with exact SHA-256, resolved cleanly, and preserved bit-for-bit in `.draft`).
  6. Multi-segment shared prefix (`Notes/Journal`) with sibling files, sibling directories, and dangling/external symlinks skipped by `files-status` and `backup`, while a symlink inside `Notes/Journal/days/` is refused by both.
  7. Combined in-place edit `D1` plus subsequent rename edit `D2` at `after-link`: refuses before approval and retains `original`, `D1`, and `D2` through resolution and completion.
  8. CLI `edit`, `files-status`, and `import` with BOM, CRLF, and missing final newline (`via=file`, `note=file-edit`, exact bytes).
  9. Raced draft during initial `DatedWriter.activate` preserved and recovered via `resolve-files` + `DatedWriter.open()`.
  10. Crash at `after-unlink` during recovery of an approved `after-link` in-place draft: subsequent `DatedWriter.open()` finishes and retains `D1`.
  11. Sequential raced publications isolate `p.approved` across publications and retain all displaced copies.
  12. Non-pending two-link hardlink pair refused by `datedFileStatus`, `backupDatedVault`, and `DatedWriter.open()`.
  13. Wrong-slug two-link hardlink pair refused by `datedFileStatus`, `backupDatedVault`, and `DatedWriter.open()` even while another `state.pending` is active.

Optional round-1 finding `1-fkup.4` (CLI `resolve-files` missing `return`) is also fixed in `scripts/dated-pages.ts` line 72 (`707da461`) and covered by `vault.test.ts`.

Could not verify physical power-cut durability, non-Linux hosts, or live installations (all explicitly out of scope and documented under remaining limits).

## Finding 1: Critical: Editor write racing after-link or post-unlink permanently wedges recovery
Recommendation: fix now
Was: 1-fkup.1
Response: fixed in 50c54b5b09391592bd0fb481e4ab67ad290cee9c
Now: fixed
Verified in `scripts/dated-files.ts` (`complete` and `resolve`): `next` is now unlinked only when `linkedPair(next, dest.file)` holds after verifying `prepared` is allowed, surviving altered candidates are preserved rather than overwritten, missing or non-target candidates are re-staged from the verified immutable Git body under a fresh journaled UUID, and subsequent edits after approval refuse again. Confirmed by `vault.test.ts` and adversarial probes 2, 7, and 10.

## Finding 2: Important: Process kill at after-link breaks files-status and backupDatedVault
Recommendation: fix now
Was: 1-fkup.2
Response: fixed in 50c54b5b09391592bd0fb481e4ab67ad290cee9c
Now: fixed
Verified in `scripts/dated-files.ts` (`regular`, `linkedPair`, `captureDatedVault`): `nlink === 2n` is accepted exclusively for the verified `dev`/`ino` pair named by `state.pending` (`${prefix}/${p.slug}.md` and `.git/lor-dated-files/${p.next}.next`), while third links, symlinks, non-pending hardlinks, and wrong-slug pairs continue to refuse in status, backup, and open. Confirmed by `vault.test.ts` and adversarial probes 2, 12, and 13.

## Finding 3: Important: Missing visible file during publication cannot be resolved by resolve-files
Recommendation: fix now
Was: 1-fkup.3
Response: fixed in 50c54b5b09391592bd0fb481e4ab67ad290cee9c
Now: fixed
Verified in `scripts/dated-files.ts` (`pendingSchema`, `resolve`, `complete`): `resolve()` now records `missingApproved` when `p.slug` is observed `"missing"` and clears it otherwise, and `complete()` requires `missingApproved` (or `p.expected === null` or an existing `.draft` capture) before recreating a missing destination while still refusing unexpected subsequent arrivals or unapproved deletions. Confirmed by `vault.test.ts` and adversarial probes 3 and 4.
