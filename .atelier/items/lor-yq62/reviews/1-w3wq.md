---
schema: atelier.review
schema_version: 3
round: 1
commit: c43586eeda4204d9c6fe4f8e5715d7c400fe820e
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac65e9c8a-cbab-4aa8-9bca-cf6214f9da67
model: null
verdict: changes
created_at: 2026-12-20T00:08:04.381Z
---

## Summary

- **Complexity:** medium — rewires `scripts/backup-postgres.sh` through a small Node 22/tsx entrypoint (`scripts/backup-postgres.mjs`, `scripts/backup-postgres.ts`) sharing `withBackupLock` and `captureDatedBackup` with `scripts/dated-backup.ts`.
- **Value:** high — keeps the existing nightly backup restorable once dated Markdown ownership is enabled (including after reversal) instead of silently omitting Git history and saved drafts.
- **Risk of merging it:** medium — touches the nightly backup entrypoint directly; failures are noisy and partial captures are retained, though a PATH mismatch under the unchanged systemd unit would break nightly runs on boxes provisioned per the service toolchain docs.

The value outweighs the complexity and risk once the two `fix now` findings below are addressed.

### What was checked and how

- Read the full diff `main...c43586eeda4204d9c6fe4f8e5715d7c400fe820e` alongside `scripts/dated-files.ts`, `scripts/page-archive.ts`, `scripts/page-writer-core.ts`, `scripts/lor-journal.mjs`, `scripts/systemd/lor-backup.service`, `scripts/systemd/lor-web.service`, `scripts/systemd/assistant-*.service`, `README.md`, `src/server/env.ts`, `.env.example`, and `docs/dated-writer.md`.
- Ran the item's validation commands against the two authorized disposable socket databases (`journal_backup_src_test`, `journal_backup_target_test`, `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1`):
  - `pnpm test:dated-writer tests/dated-writer/backup-postgres.test.ts tests/dated-writer/writer.test.ts` (40/40 passed)
  - `pnpm typecheck`, `bash -n scripts/backup-postgres.sh`, `node --check scripts/backup-postgres.mjs`, `git diff --check`, `atelier check` (all passed).
- Ran independent synthetic probes in disposable temporary `HOME` directories against the same two databases:
  - Verified default `~/.config/life-on-rails/env` discovery without `LOR_ENV_FILE`, `DATABASE_URL`, `PGHOST`, or `LOR_NO_JOBS` in the process environment (ordinary and active dated modes), `process.env` override precedence (`LOR_DATED_MODE=off` overriding `git` in the file refuses), shell-metacharacter non-execution (`$(touch ...)`), refusal of unexpected CLI arguments, refusal on unfinished enrollment (`baseline`/`projected` NULL), refusal on active DB with missing env file, `0755 -> 0700` backup-directory tightening, `pg_restore --list` schema/trigger contents, and full backup + isolated restore of an `after-journal` pre-ref crash (`marker.heads.length === 2`) without the source vault.
  - Reproduced the four issues documented below: minimal service `PATH` without system `node` when Node 22 is at `$HOME/.local/opt/node/bin/node`, `LOR_ENV_FILE=""` bypassing the env file, ascending name tie-break and clock-skew self-deletion in SQL dump rotation, and ambient `PGPORT` leaking into `pg_dump`.
- Could not check: the three-database `tests/dated-writer/vault.test.ts` suite (only two test databases are authorized), live systemd timers/units, power-cut durability, or network filesystems.

## Finding 1: Important: `scripts/backup-postgres.sh` relies on bare `node` on `PATH` instead of resolving the documented service Node 22

Recommendation: fix now

`scripts/systemd/lor-backup.service` is intentionally unchanged and sets no `Environment=PATH=...` (unlike `scripts/systemd/assistant-*.service`, which prepend `%h/.local/opt/node/bin`). Across the repository (`README.md:17`, `docs/v2-product-engineering-spec.md:64`, `scripts/systemd/lor-web.service:13`, `scripts/ui-server.sh:15`), the service Node 22 toolchain is installed at `~/.local/opt/node/bin/node` and invoked by absolute path, while the original `scripts/backup-postgres.sh` did not use Node at all.

Because `scripts/backup-postgres.sh:6` runs bare `exec node "$SCRIPT_DIR/backup-postgres.mjs" "$@"`, the nightly unit only works if `/usr/bin/node` happens to exist and be Node 22+ (supporting `node:util` `parseEnv`). On a host following the documented setup without `/usr/bin/node` (or with an older distro `/usr/bin/node`), `lor-backup.service` fails immediately; even on hosts that also have `/usr/bin/node`, it runs a different Node toolchain than `lor-web.service`.

**Reproduction:** Running `scripts/backup-postgres.sh` with a disposable `HOME` containing Node 22 at `$HOME/.local/opt/node/bin/node` and a minimal `PATH` containing `bash`, `dirname`, `pg_dump`, and `git` (no system `node`) exited 127 with `scripts/backup-postgres.sh: line 6: exec: node: not found`.

**Fix:** Resolve `${HOME:+${HOME}/.local/opt/node/bin/node}` when executable before falling back to `node` on `PATH`, and add a synthetic test in `tests/dated-writer/backup-postgres.test.ts` covering a `PATH` without system `node` and Node 22 at `$HOME/.local/opt/node/bin/node`.

## Finding 2: Important: Default env-file loading is untested and `LOR_ENV_FILE=""` silently skips refusal

Recommendation: fix now

Because `scripts/systemd/lor-backup.service` has no `EnvironmentFile=` directive, reading `~/.config/life-on-rails/env` via `scripts/backup-postgres.mjs:10-15` is the primary production configuration path, and the report explicitly claims the command reads only the four backup settings from env-file data and existing environment values. However, `tests/dated-writer/backup-postgres.test.ts:34-36` hardcodes `LOR_ENV_FILE: "/dev/null"` and passes `DATABASE_URL` / `LOR_DATED_*` via `process.env` in every test, so the env-file loading branch has no test coverage.

In that untested branch, `scripts/backup-postgres.mjs:13` checks truthiness (`if (process.env.LOR_ENV_FILE || error.code !== "ENOENT") throw error;`) instead of `process.env.LOR_ENV_FILE !== undefined`. When `LOR_ENV_FILE=""` is passed, `readFileSync("", "utf8")` throws `ENOENT`, the catch block swallows it, and the script silently ignores both the invalid empty path and `~/.config/life-on-rails/env`.

**Reproduction:** With a disposable `$HOME/.config/life-on-rails/env` setting `LOR_DATED_MODE=git` against an ordinary test database (which must refuse mismatched dated settings), invoking `scripts/backup-postgres.sh` with `LOR_ENV_FILE=""` and `DATABASE_URL=<test-url>` bypassed the env file and exited 0 (`backup ok: SQL dump`).

**Fix:** Change `scripts/backup-postgres.mjs:13` to `process.env.LOR_ENV_FILE !== undefined`, and add focused coverage in `tests/dated-writer/backup-postgres.test.ts` exercising `~/.config/life-on-rails/env` (ordinary and dated modes, non-execution of shell syntax / ignored unrelated keys, `process.env` override precedence, missing default env file, and refusal on explicit empty or missing `LOR_ENV_FILE`).

## Finding 3: Useful: SQL dump rotation tie-breaks ascending and can unlink the dump just created

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: b6f33a7a pins the new dump during rotation and tests tied timestamps and a backward clock.

In `scripts/backup-postgres.ts:51-52`:

```ts
dumps.sort((a, b) => a.at > b.at ? -1 : a.at < b.at ? 1 : a.name.localeCompare(b.name));
for (const old of dumps.slice(7)) await unlink(path.join(out, old.name));
```

1. `mtimeNs` is sorted descending (newest first), while the tie-breaker `a.name.localeCompare(b.name)` is ascending (oldest timestamp name first). **Reproduced:** With eight dumps sharing an identical `mtimeNs` (`lor-20200101T000001.dump`..`07` and `lor-20260101T000008.dump`), rotation retained `20200101T000001`..`06` and deleted `lor-20260101T000008.dump`.
2. If existing dumps have a newer `mtimeNs` than the current clock (e.g., after a backward clock step), `dumps.slice(7)` unlinks the newly created `complete` file itself while still reporting `backup ok: SQL dump` (**reproduced** with seven future-dated existing dumps).

Reversing the tie-breaker to `b.name.localeCompare(a.name)` and keeping `path.basename(complete)` exempt from deletion avoids both edge cases.

## Finding 4: Useful: `pg_dump` inherits ambient `PG*` environment variables instead of matching `localDatabase()`

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: b6f33a7a isolates pg_dump from ambient PG variables. Ordinary and dated backup tests pass with hostile defaults.

`withBackupLock` (`scripts/dated-backup.ts:19-21`) parses `databaseUrl` via `localDatabase()` (defaulting `port` to `5432` and `username` to `userInfo().username`) and verifies the connection via `checkConnection()`. However, `scripts/backup-postgres.ts:42` and `scripts/dated-backup.ts:68` invoke `exec("pg_dump", ["--dbname", databaseUrl, "--snapshot", snapshot!.id, ...])` with the inherited `process.env` and without pinning `--port` or `--username` (unlike `archiveGit` in `scripts/page-archive.ts:142`).

**Reproduced:** Setting `PGPORT=59999` in the caller environment while `DATABASE_URL` omits `&port=` caused `withBackupLock` to connect and export a snapshot on port `5432`, then `pg_dump` tried port `59999` and failed (exit 1). Because `--snapshot` is server-specific this fails closed rather than silently dumping the wrong database, and `PGPORT`/`PGUSER` are normally unset under `lor-backup.service`, so this is safe to defer; pinning `--port` and `--username` or stripping ambient `PG*` variables from `pg_dump`'s env would keep both connections aligned.
