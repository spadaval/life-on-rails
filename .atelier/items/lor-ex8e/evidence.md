# Native inbound receipt verification

The implementation was exercised only with fictional messages, a disposable
LoR PostgreSQL database, and this item's own fake executable and loopback
HTTP/WebSocket peer. No T3 executable/server, real profile, provider, owner
credential, message, app or external endpoint was used. No dependencies,
migrations, background service, production build, deployment or push were added.

Tests used `/dev/null` configuration, disabled jobs, and matching explicit
disposable test database URLs on the authorized isolated Unix socket. They ran
serially. No fixture locations, authorization values or transcripts are copied
into this record.

| Command | Result |
| --- | --- |
| `pnpm test:db tests/db/channel-native.test.ts tests/db/channel-mcp.test.ts tests/db/channel.test.ts` | 64 tests in 3 files passed |
| `pnpm test tests/channel tests/shared/channel.test.ts --no-file-parallelism` | 17 tests in 3 files passed |
| `pnpm typecheck` | Passed |
| `git diff --check` | Passed |
| `atelier check` | Every record reads; zero component descriptors |

`tests/db/channel-native.test.ts` has 34 cases. Its fake server stores receipts
by command ID, separately from bearer sessions. An actual spawned receiver is
killed with SIGKILL after acceptance. A new receiver issues a different grant,
submits the identical command and records one observation and one cursor
advance. Another test refuses the local observation write after acceptance,
then changes runtime owner identity while retaining the store and recovers
the same sequence. No run ID is fabricated. These tests verify LoR's use of
the native contract; they do not independently prove T3's implementation.

Additional cases cover dropped replies, refusal, expiry, redirects, malformed
or mismatched RPC responses, negative sequences, CLI failures, unexpected
scope/method/token/expiry, changed message/media/context, simultaneous
receivers, a racing downgrade, distinct identical messages, mixed settings,
missing/replaced receipt files, changed installation/endpoint/thread/executable,
protected files, unchanged completed observations and drained reversal.
Null/empty recovery rows now hold all transports instead of being mistaken
for absent state. Saved command IDs and checksums are validated before issuing
authorization. Configuration inspection launches no CLI. The fake CLI's
recorded arguments contain explicit base/scope/TTL and no bearer or ticket.

Contract inspection covered the T3 native command schema, receipt replay,
RPC scope authorization, server paths/runtime record and CLI issuance/output
format. The separately authorized synthetic interoperability report establishes
the tested source/nightly contract across session rotation. Its fixture was
read only, never executed or changed. The parent owns actual packaged adapter
interop and independent review after this submission; neither is claimed here.

Residual limits are explicit in `docs/whatsapp-native.md`: broad host-owner
`orchestration:operate` authority; bounded TTL if cleanup cannot run; trusting
the same OS user/runtime record; no proof of continuity after in-place restore
or internal receipt deletion; reconciliation of old held MCP/CLI attempts.
There is no automatic resend, new key on failure, fallback, T3 SQL inspection
or attempt migration.
