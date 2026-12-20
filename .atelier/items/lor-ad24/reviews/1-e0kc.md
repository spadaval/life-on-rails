---
schema: atelier.review
schema_version: 3
round: 1
commit: abaa3b2a6dfcdb158d9d2857ef1c817a6f3330b0
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A0ae2006a-227f-4242-8cdf-30931f4fd415
model: null
verdict: approve
created_at: 2026-12-20T12:08:11.024Z
---

## Summary

- **Complexity:** low — localized batching inside `verifyTopicProtection` and read-only `scope` / `captureDatedVault` callers with no new state or subsystem.
- **Value:** high — eliminates per-note Git child-process fan-out during full inventory reads (270 to 6 Git calls for 48 notes) while preserving every path and draft boundary.
- **Risk of merging it:** low — partial-match `check-ignore` output is rejected via exact NUL-delimited byte comparison, index checks cover both subtrees, write paths keep per-destination checks, and changes are small and reversible.

The value clearly outweighs the small cost and risk; no smaller change achieves fixed Git command count across arbitrary inventory sizes.

### What was checked

- Audited `git diff main...abaa3b2a6dfcdb158d9d2857ef1c817a6f3330b0` across `scripts/topic-contract.ts`, `scripts/dated-files.ts`, and `tests/installed-topic-writer/protection.test.ts`, plus callers in `scripts/page-writer-core.ts`, `scripts/page-archive.ts`, `scripts/page-backup.ts`, and `scripts/topic-admission.ts`.
- Verified `scripts/topic-contract.ts`:
  - `expanded ||= slugs.some(s => !validTopicSlug(s))` ensures admitted slugs always include the `authored` subtree even when `expanded` is passed as `false`.
  - Literal anchored `.git/info/exclude` checks, `ls-files -z -- ...subtrees`, per-component `lstat` non-aliased file/directory checks, and nested `.git` refusals remain intact for every root and note path.
  - `check-ignore -z --stdin` compares stdout byte-for-byte against the NUL-delimited request and throws `ArchiveRefusal` on any mismatch, even when Git exits 0 with partial matches, matching the error contract of the prior single-path probes.
  - Independently tested `git check-ignore -z --stdin` behavior for missing directories, outside-checkout vs work-tree working directories, duplicate inputs, and single-file `.gitignore` negations.
- Verified `scripts/dated-files.ts`:
  - Batch verification is scoped strictly to a single `scope` call (`batch` and `protect` are never cached across calls) and enabled only for read-only scans (`preflight` and `verify`), running before and after scanning via `protect()` and `stable()`.
  - `install`, `rebind`, `writable`, `importDraft`, `resolve`, and `enrollmentState` retain per-destination checks and before/after mutation checks.
  - `captureDatedVault` batches `verifyTopicProtection` over manifest slugs after reading the manifest and before reading published blobs, while preserving dated-scope isolation and directory identity checks.
  - No wire format, receipt, writer authority, or production config changed.
- Verified `tests/installed-topic-writer/protection.test.ts` covers small (2) and large (48) settled inventories with original and admitted nested slugs from outside the checkout, asserts 6 Git calls (2 `check-ignore` calls carrying the exact NUL-delimited path list) independent of elapsed time, and verifies refusal after a healthy read in both `topics` and `authored` subtrees when one entry becomes visible (with raw `check-ignore` exiting 0) or force-staged.
- Analytically confirmed the reported pre-change counts (3 + 1×4 + 1×7 + 3 = 17 for 2 notes; 3 + 24×4 + 24×7 + 3 = 270 for 48 notes) without checking out `37ed0827` so the reviewed branch remained checked out untouched.

### Verification runs

Ran serially in an isolated local environment with a fresh `0700` `HOME` and private `TMPDIR`, restricted `PATH`, disabled `LOR_ENV_FILE`, `LOR_NO_JOBS`, `LOR_TEST_SKIP_BOOT`, and exclusive PostgreSQL 18 test databases configured via `PGHOST`, `DATABASE_URL`, `LOR_TEST_DATABASE_URL`, and the `LOR_*_SOURCE_URL` / `LOR_*_TARGET_URL` / `LOR_*_BACKUP_URL` variables:

- `node_modules/typescript/bin/tsc --noEmit` — passed.
- `vitest.installed-topic-writer.config.ts` with `tests/installed-topic-writer/protection.test.ts` — 4/4 passed.
- `vitest.config.ts` with `tests/topic-admission.test.ts` — 24/24 passed.
- `vitest.installed-topic-writer.config.ts` — 158/158 passed, followed immediately by `vitest.page-archive.config.ts` — 34/34 passed.
- `vitest.dated-writer.config.ts` — 110/110 passed.
- `vitest.installed-page-serving.config.ts` — 38/38 passed.
- `vitest.page-backup.config.ts` — 64/64 passed, followed immediately by `vitest.page-archive.config.ts` — 34/34 passed.

No findings.
