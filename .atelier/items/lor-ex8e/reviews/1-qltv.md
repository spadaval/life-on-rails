---
schema: atelier.review
schema_version: 3
round: 1
commit: d31be6f363d81b31cb4df9a163a13295edf14eff
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A95880afe-b92e-40a7-ab6f-3333acdae517
model: null
verdict: changes
created_at: 2026-12-20T01:08:06.376Z
---

## Summary

Reviewed the full diff `main...d31be6f363d81b31cb4df9a163a13295edf14eff` (11 files: `src/server/channel/t3-native.ts`, `src/server/channel/channel.ts`, `src/server/env.ts`, `scripts/whatsapp-native-probe.ts`, `tests/fixtures/t3-native.ts`, `tests/db/channel-native.test.ts`, `docs/whatsapp-native.md`, `docs/whatsapp-mcp.md`, `docs/v2-product-engineering-spec.md`, `.atelier/items/lor-ex8e/item.md`, `.atelier/items/lor-ex8e/evidence.md`) and cross-checked T3's public contract in `../t3-library-work` (`apps/server/src/cli/auth.ts`, `cliAuthFormat.ts`, `config.ts`, `serverRuntimeState.ts`, `serverOwnership.ts`, `environment/ServerEnvironment.ts`, `auth/http.ts`, `auth/EnvironmentAuth.ts`, `auth/RpcAuthorization.ts`, `auth/SessionStore.ts`, `ws.ts`, `orchestration-v2/Orchestrator.ts`, `orchestration-v2/CommandPolicy.ts`, `packages/contracts/src/orchestrationV2.ts`, `packages/shared/src/atomicWrite.ts`, and Effect RPC `RpcMessage.ts`/`RpcSerialization.ts`/`RpcServer.ts` plus `@effect/platform-node-shared` `NodeFileSystem.ts`).

Verified serially against the assigned synthetic disposable PostgreSQL fixture (`LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`):
- `pnpm test:db tests/db/channel-native.test.ts tests/db/channel-mcp.test.ts tests/db/channel.test.ts`: 64/64 passed.
- `pnpm test tests/channel tests/shared/channel.test.ts --no-file-parallelism`: 17/17 passed.
- `pnpm typecheck`, `git diff --check`, and `atelier check`: all passed.

Assessed auth/grant issuance and revocation, credential non-leakage, Effect RPC wire contract, pending-ask preservation (`message.dispatch` with `queue_after_active` and `explicitQueue: true`, `wrapInbound` preventing slash commands), lost-reply/SIGKILL/observation-rollback recovery across bearer rotation, advisory lock serialization, downgrade/mixed-config/corrupt-attempt refusal, and continuity/backup/in-place-restore documentation.

Limitations: No real T3 executable or live server was executed; packaged adapter interoperability is handled separately by the parent and was not tested here.

### Size

- **Complexity:** medium — adds one self-contained native transport module, strict binding/attempt validation in the channel coordinator, a bounded probe script, and fixture-backed DB tests.
- **Value:** high — closes the inbound duplicate-turn gap across routine T3 session expiry without a standing bearer secret, which the 30-day MCP session namespace cannot cover.
- **Risk of merging it:** medium — opt-in only and fails closed on recovery/downgrade mismatches, but an overly strict file-mode check breaks real T3 installations on standard `umask 0002` Linux hosts.

Value is well worth the change once the Linux `umask 0002` file-mode blocker below is resolved.

## Finding 1: Important: `inspect()` rejects T3's `userdata/environment-id` on standard `umask 0002` Linux hosts

Recommendation: fix now

In `src/server/channel/t3-native.ts:45-52,67`, `inspect(path.join(base, "userdata/environment-id"), true)` rejects any file with `(s.mode & 0o022n)` (group- or world-writable).

In T3 (`../t3-library-work/apps/server/src/environment/ServerEnvironment.ts:134-145`), `userdata/environment-id` is created via `fileSystem.makeTempFileScoped(...)` -> `NodeFileSystem.ts:506,746` (`fs.writeFile` with no `mode` option) and hardlinked into `userdata/`. T3 explicitly relies on `userdata` being `chmod 0o700` rather than chmodding files inside it (`../t3-library-work/apps/server/src/config.ts:211-213`: *"Logs, traces and the database are written with the process umask; keep them owner-only."*).

On standard Linux distributions using user-private groups (`umask 0002`, including this host), `0o666 & ~0o002` creates `userdata/environment-id` with mode `0664`. Because `0o664 & 0o022 !== 0`, `localNative()` immediately refuses a real fresh T3 installation with `invalid owned installation file`, even though `privateDirectory(path.join(base, "userdata"))` already proved the parent directory is owner-only (`0700`). `tests/fixtures/t3-native.ts:13-14` masked this by hardcoding `{ mode: 0o600 }`. Also note that T3 does not `chmod 0o700` on `baseDir` itself (only `userdata`), so `docs/whatsapp-native.md` should clarify that operators preparing a fresh T3 base directory must `chmod 700` the base directory explicitly.

For files already inside the verified `0700` owner-only `userdata/` directory (`environment-id`, `server-runtime.json`, `statev2.sqlite`), allow owner-group UPG modes (e.g., reject world-writable `0o002n` and reject group-writable `0o020n` only when `s.gid !== BigInt(process.getgid!())`, or rely on the verified `0700` directory + `s.uid` + `!(s.mode & 0o002n)`), while keeping strict `0o022n` checks on `executable` outside `userdata/`. Add a test case covering a `0664` `userdata/environment-id` inside a `0700` `userdata` directory.

## Finding 2: Useful: `inspect(bin, false)` rejects root-owned system `LOR_T3_BIN` installations without documenting user-ownership

Recommendation: defer

In `src/server/channel/t3-native.ts:49,73`, `executableIdentity: inspect(bin, false).identity` enforces `s.uid === BigInt(process.getuid!())` and `s.nlink === 1n` on the canonical `LOR_T3_BIN` binary. Standard T3 user installs (`~/.local/bin/t3`) are owned by the service user, so normal setups pass, but a system-wide root-owned install (e.g. `/usr/local/bin/t3`, `uid === 0`) is rejected, and `docs/whatsapp-native.md:38-40` does not state that `LOR_T3_BIN` must be owned by the service user rather than root. Either allow `s.uid === 0n` (non-group/world-writable) for `executable` or document service-user ownership for `LOR_T3_BIN`.
