---
schema: atelier.review
schema_version: 3
round: 3
commit: 1de215c14f882fb797f4d85efbe908dbd3cf0c53
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ab94e7428-b657-4f5b-86c5-2c8678e5120d
model: null
verdict: approve
created_at: 2026-12-20T07:16:08.078Z
---

## Summary

Independently reviewed `lor-uwx6` round 3 at submission `1de215c14f882fb797f4d85efbe908dbd3cf0c53` (`git diff main...1de215c14f882fb797f4d85efbe908dbd3cf0c53` and round-3 delta `049085c8..1de215c1`, commits `5eb1311c` and `d543cc9a`) against `.atelier/items/lor-uwx6/item.md`, `.atelier/missions/lor-pki9/decisions.md`, prior reviews `1-b55y.md` and `2-hd59.md`, and the backup/vault modules (`scripts/page-backup.ts`, `scripts/page-backup-history.ts`, `scripts/dated-files.ts`, `scripts/dated-backup.ts`, `scripts/backup-postgres.ts`, `scripts/backup-postgres.mjs`, `scripts/backup-postgres.sh`, `scripts/page-backup.mjs`, `scripts/page-writer-core.ts`, `docs/page-backup.md`, `tests/page-backup/recovery.trial.ts`).

The round-3 fix aligns capture and offline restore path validation cleanly:

- `checkBackupPath` in `scripts/page-backup-history.ts` is shared between `verifyHistory()` (invoked during both dated-only and matched scheduled capture before SQL dump/bundle/`COMPLETE.json` creation) and `decodeFiles()` in `scripts/page-backup.ts`, eliminating the capture/restore mismatch on names containing backslashes, NULs, nested `.git` segments, invalid UTF-8, or oversized components/paths.
- `captureDatedVault()` in `scripts/dated-files.ts` reads directory entries as raw `Buffer`s and decodes strictly with `TextDecoder("utf-8", { fatal: true, ignoreBOM: true })`, refusing invalid UTF-8 filenames instead of lossily aliasing them to `\ufffd`, avoiding BOM-stripping aliases, and rejecting nested `.git` entries during traversal.
- `restorePageBackup()` checks the combined destination path length (`< 4096` bytes) for all captured files before creating the target vault or writing to the target database.
- `docs/page-backup.md` and `tests/page-backup/recovery.trial.ts` accurately document and exercise the refusal, preservation of existing files/backups, valid replacement round-trip, and invalid-UTF-8 collision case.
- No new issues or regressions found against the item's goal, Done-when criteria, or mission decisions.

### Checks executed

All database suites ran serially in fresh private temporary `HOME` directories against the exclusive disposable PG18 Unix socket (`PGHOST=/tmp/os-routing.6wpTxXxx/ordinary-pg/socket`) and synthetic databases (`wiki_catalog_source_test`, `wiki_catalog_recovery_test`, `wiki_catalog_backup_test`) with `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1` and the local Node 22 / PG18 `PATH`:

- `vitest.page-backup.config.ts`: 49/49 passed (including all four new draft-name checks across `Journal/days`, `Journal/weeks`, `Wiki/topics/maps`, and invalid UTF-8 aliasing).
- `vitest.page-archive.config.ts` (run immediately after `page-backup`): 34/34 passed.
- `vitest.dated-writer.config.ts`: 103/103 passed.
- `vitest.installed-topic-writer.config.ts`: 46/46 passed.
- `vitest.mixed-page-recovery.config.ts`: 1/1 passed.
- `vitest.config.ts` (pure tests): 443/443 passed.
- `node node_modules/typescript/bin/tsc --noEmit`: passed.
- `bash -n scripts/backup-postgres.sh` and `git diff --check main...1de215c14f882fb797f4d85efbe908dbd3cf0c53`: passed.
- Verified in a disposable temporary Git repo outside the checkout that allowed special draft names (newlines, globs, spaces, leading dashes, and `.gitignore` inside ignored subtrees) remain ignored under the restored anchored `.git/info/exclude` rules.
- Verified `drizzle.__drizzle_migrations` remained intact (21 rows) across all three synthetic databases after all runs.

### Limitations

- No live settings, live data, running services, network access, production builds, or serving/UI integration paths were exercised.
- `vitest.topic-writer.config.ts`, `vitest.mixed-page-writer.config.ts`, and `vitest.topic-memory.config.ts` were not re-run (unchanged writer/memory modules).
