---
schema: atelier.review
schema_version: 3
round: 2
commit: b4d066c9de4d084265c925b88ab6ebf5e765dcab
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Af28b45b2-c27d-4483-96a2-d20574c04e92
model: null
verdict: approve
created_at: 2026-12-20T01:22:30.802Z
---

## Summary

Reviewed the full diff `main...b4d066c9de4d084265c925b88ab6ebf5e765dcab` across all 12 changed files (`src/server/channel/t3-native.ts`, `src/server/channel/channel.ts`, `src/server/env.ts`, `scripts/whatsapp-native-probe.ts`, `tests/fixtures/t3-native.ts`, `tests/db/channel-native.test.ts`, `docs/whatsapp-native.md`, `docs/whatsapp-mcp.md`, `docs/v2-product-engineering-spec.md`, `.atelier/items/lor-ex8e/item.md`, `.atelier/items/lor-ex8e/evidence.md`, `.atelier/items/lor-ex8e/reviews/1-qltv.md`) and specifically audited the round-2 fix commit `9d281e203c090c2486d0b3f7cbf63e90e9d71dcb` against every goal, checklist item, and scope boundary.

Verified serially against the assigned isolated synthetic PostgreSQL fixture (`LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`):
- `pnpm test:db tests/db/channel-native.test.ts tests/db/channel-mcp.test.ts tests/db/channel.test.ts`: 65/65 passed (35 native, 17 MCP, 13 channel).
- `pnpm test tests/channel tests/shared/channel.test.ts --no-file-parallelism`: 17/17 passed.
- `pnpm typecheck`: passed.
- `git diff --check main...b4d066c9de4d084265c925b88ab6ebf5e765dcab`: passed.
- `atelier check`: passed (every record reads; zero component descriptors).

Confirmed opt-in isolation, strict binding and file-mode validation (`0700` `base` and `userdata`, primary-group `0664` allowed solely on `userdata/environment-id`, strict `0o022` rejection on `statev2.sqlite`, `server-runtime.json`, and `LOR_T3_BIN` plus owner-executable check), pre-dispatch command persistence and digest/key verification, shared advisory lock and corrupt/empty-row holds across all three transports, two-minute `orchestration:operate` grant scoping and immediate revocation without credential leakage, non-fabrication of `runId`, and runbook/probe coverage.

Limitations: Only the isolated synthetic PostgreSQL fixture and the in-repo fake CLI/RPC test harness were executed; no real T3 executable/server, live services, credentials, WhatsApp endpoints, or external requests were accessed.

## Finding 1: Important: `inspect()` rejects T3's `userdata/environment-id` on standard `umask 0002` Linux hosts
Recommendation: fix now
Was: 1-qltv.1
Response: fixed in 9d281e203c090c2486d0b3f7cbf63e90e9d71dcb
Now: fixed

Verified in `src/server/channel/t3-native.ts:45-59,73-80`: `inspect()` now accepts group-write (`0o020n`) only for `kind === "environment"` when `s.gid === BigInt(process.getgid!())` inside the verified `0700` `base` and `userdata` directories, still refuses world-write (`0o002n`) and any group/world write on `statev2.sqlite`, `server-runtime.json`, and `LOR_T3_BIN`, and requires owner-execute (`0o100n`) on `LOR_T3_BIN`. Covered by the new test case in `tests/db/channel-native.test.ts:266-286`, and `docs/whatsapp-native.md:25-46` documents both the `0700` base-directory requirement, the `0664` environment-ID primary-group rule, and service-user ownership of `LOR_T3_BIN`.
