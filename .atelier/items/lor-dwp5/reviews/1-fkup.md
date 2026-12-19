---
schema: atelier.review
schema_version: 3
round: 1
commit: 20f35be2f8cde4410d88bae50c973121ef4302cf
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Adf8d72c0-969d-4e34-8c74-7665c9be5439
model: null
verdict: changes
created_at: 2026-12-19T21:25:00.953Z
---

## Summary

Reviewed the full diff `main...20f35be2f8cde4410d88bae50c973121ef4302cf` across `scripts/dated-files.ts`, `scripts/dated-backup.ts`, `scripts/dated-pages.ts`, `docs/dated-writer.md`, `tests/dated-writer/vault.test.ts`, and `tests/dated-writer/vault-worker.ts`, together with their interactions with `scripts/page-writer-core.ts`, `scripts/dated-contract.ts`, `scripts/page-archive.ts`, and `.atelier/missions/lor-wogz/decisions.md`.

Validation run against the three assigned disposable local `*_test` databases with `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, and fictional temporary vaults:
- `pnpm test:dated-writer`: passed (49/49 tests).
- `pnpm typecheck`: passed.
- `pnpm test:topic-memory`: passed (21/21 tests).
- `pnpm test:topic-writer`: 24/25 passed (`tests/topic-writer/clients.test.ts` failed 1 test with unrelated `EADDRINUSE` on `127.0.0.1:3983`; `lor-dwp5` does not touch topic-writer client code).
- Adversarial probes in a fresh temporary directory exercising concurrent editor rename and in-place saves during `after-link`, `SIGKILL` at `after-link` followed by `files-status` and `backupDatedVault`, file removal at `before-displace`, CLI `resolve-files` control flow, and full isolated restore of an `after-journal` backup using `git bundle unbundle` + `update-ref` per `docs/dated-writer.md`.

Could not verify physical power-cut durability, non-Linux hosts, or live installations (all out of scope).

## Size

- **Complexity:** high — adds a new durable filesystem state machine, FD-anchored vault adapter, backup container, and operator recovery contract.
- **Value:** high — the mission outcome directly depends on ordinary editable Markdown files with safe concurrent-draft handling, recovery, and isolated restore.
- **Risk of merging it:** high — defects in the file-installation or recovery state machine can wedge an active installation or block status/backup after a real crash boundary.

The scope and architecture are well-matched to the outcome; no shrink or rejection is needed once the recovery defects below are fixed.

## Finding 1: Critical: Editor write racing after-link or post-unlink permanently wedges recovery

Recommendation: fix now

**Done-when line not met:** *"Interrupt file publication and race an external replacement. Verify both versions remain recoverable. Demonstrate safe recovery after a published commit and test with a dirty index. Do not retry on unexplained divergence or erase a work file to fix it."*

In `scripts/dated-files.ts` (`complete`, lines 127–133), the adapter links `${p.next}.next` to `dest.file`, unconditionally unlinks `${p.next}.next` (line 130), and only afterward verifies `hash(await regular(dest.file)) === p.target` (line 132) and clears `s.state.pending` (line 133).

If an editor performs a normal temp-file rename save to `dest.file` in the `after-link` window (between `link(next, dest.file)` on line 129 and `unlink(next)` on line 130), or between `unlink(next)` and `regular(dest.file)` on line 132, or after a process crash between `unlink(next)` and `s.save()` on line 133:
1. `unlink(next)` deletes `.git/lor-dated-files/${p.next}.next`.
2. Line 132 fails with `installed file changed` (throwing `publication-pending`), leaving `state.pending` active with a deleted `next` file.
3. On retry, `DatedWriter.open()` displaces the editor's draft from `dest.file` into `${id}.draft` (leaving the visible file missing) and refuses until `resolve-files`.
4. After the operator follows the documented recovery (`files-status` → `resolve-files` → `reconcile`), `complete()` reaches line 127 (`check(hash(await regular(next)) === p.target, "prepared file missing or changed")`) and fails permanently.

An in-place editor write during the `after-link` window (while `dest.file` and `next` share an inode with `nlink === 2`) triggers the same permanent wedge: both paths are mutated, `unlink(next)` (or line 115 on restart) deletes `next`, and `resolve-files` + `reconcile` then fails permanently at line 127.

**Reproduction:** Armed `createDatedFiles` boundary at `"after-link"` with either a normal temp+rename editor save or an in-place `writeFile`. In both runs: `update` threw `publication-pending`, `DatedWriter.open()` displaced the editor draft to `.draft` and refused, `resolveDatedFiles(options, status.observed, FILE_RESOLUTION)` succeeded, and the subsequent `DatedWriter.open()` permanently failed with `file-unverified: prepared file missing or changed`. No edits were erased, but the installation can never finish publishing or open without manually editing `.git/lor-dated-files/` (which `docs/dated-writer.md` forbids).

**Fix direction:** Only unlink `next` when `dest.file` is still the exact same inode as `next`, and in `complete()`, if `${p.next}.next` is missing or its digest no longer matches `p.target` during recovery, re-stage a fresh `.next` file from the verified Git snapshot body in `c.snapshot` (recording the new UUID in `p.next` and saving `state.json` before linking). Cover an `after-link` editor rename race through `resolve-files` and `DatedWriter.open()` in `tests/dated-writer/vault.test.ts`.

## Finding 2: Important: Process kill at after-link breaks files-status and backupDatedVault

Recommendation: fix now

`complete()` (`scripts/dated-files.ts`, lines 111–116 and 129–130) intentionally creates a recoverable two-link window where `${prefix}/${p.slug}.md` and `.git/lor-dated-files/${p.next}.next` share one inode (`nlink === 2`). `complete()` recognizes this pair on restart, but `captureDatedVault()` (`scripts/dated-files.ts`, lines 207–215) calls `regular()` on every file in `<prefix>` and `.git/lor-dated-files/`, and `regular()` (line 28) rejects any file with `nlink !== 1n`.

Because both `datedFileStatus()` (`files-status`) and `backupDatedVault()` (`backup`) depend on `captureDatedVault()`, a process killed at the `after-link` boundary causes both `files-status` and `backup` to fail with `file-unverified: ordinary single-link file required`. This contradicts `docs/dated-writer.md` (which documents `files-status` as read-only inspection that works while publication is pending) and prevents taking a safety backup before reconciling an `after-link` crash.

**Reproduction:** Killed `tests/dated-writer/vault-worker.ts` with `SIGKILL` at `LOR_DATED_POINT=after-link`, then called `datedFileStatus(options)` and `backupDatedVault(options, dest)` before opening the writer. Both threw `file-unverified: ordinary single-link file required`.

**Fix direction:** In `captureDatedVault()`, allow `nlink === 2n` exclusively for the verified in-flight pair named by `state.pending` (`.git/lor-dated-files/${pending.next}.next` and `${prefix}/${pending.slug}.md` sharing identical `dev` and `ino`), while continuing to refuse all other hardlinks. Add a test verifying `datedFileStatus` and `backupDatedVault` succeed after `killAt("after-link")`.

## Finding 3: Important: Missing visible file during publication cannot be resolved by resolve-files

Recommendation: fix now

If an enrolled visible file is deleted or moved away between `writable()` and displacement (`before-displace` or `after-prepare`), `complete()` (`scripts/dated-files.ts`, line 126) refuses with:

`published file is missing; retain the draft and resolve`

However, `resolve()` (`scripts/dated-files.ts`, lines 137–148) only appends non-null capture and note digests to `p.approved` (for a missing file with no captured `.draft`, `p.approved` remains `[]`), and line 126 never checks `p.approved` or any missing-file approval state. Following the error message (`files-status` → `resolve-files` → `reconcile`) silently leaves `p.approved` unchanged and fails again with the exact same error.

**Reproduction:** Unlinked the visible Markdown file at the `"before-displace"` boundary during `update()`. `DatedWriter.open()` failed with `file-unverified: published file is missing; retain the draft and resolve`, `resolveDatedFiles(options, status.observed, FILE_RESOLUTION)` succeeded without error, and the subsequent `DatedWriter.open()` failed again with the identical error.

**Fix direction:** Record explicit missing-file approval in `pendingSchema` (for example `missingApproved?: boolean` set by `resolve()` when `status.notes` reports `status: "missing"` for `p.slug`) and accept it at line 126 when `current === null`, or clearly refuse `resolve()` if the operator is expected to restore the file first.

## Finding 4: Useful: CLI resolve-files omits return and immediately opens the writer

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in 707da461. The command returns after approval without opening the writer. Verified by 2-h7sz

In `scripts/dated-pages.ts` line 72:

```ts
if (command === "resolve-files") await resolveDatedFiles(options, get("observed"), get("confirmation"));
```

Unlike the surrounding early-return commands (`files-status`, `backup`, `inspect`, `restore-guards`, `remove-guards`), `resolve-files` omits `return`. As a result, running `dated-pages.ts resolve-files` writes the approval and immediately falls through to `DatedWriter.open(options)` and `writer.status()`, reconciling files and SQL in the same invocation. This contradicts both `scripts/dated-backup.ts` line 22 (`Approval only: completion still runs through DatedWriter.open and the ordinary publisher lock`) and `docs/dated-writer.md` lines 321–323 (which instruct running `resolve-files` followed by `reconcile`), and means a fresh race during the implicit `open()` causes `resolve-files` to exit non-zero even though approval was already saved. Adding `return` makes the CLI match its documented two-step contract.
