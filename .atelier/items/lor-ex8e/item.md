---
schema: atelier.item
schema_version: 3
id: lor-ex8e
title: Keep one queued inbound turn across short-lived T3 sessions
status: changes_requested
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac75ef05f-5237-434c-acf8-fe44ed106745
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T00:55:23.889Z
---

## Goal

Losing the acknowledgement of an incoming message should leave one turn
in the existing conversation. The CLI can duplicate that turn. The
[later MCP route](../lor-wny6/item.md) keeps a key inside one session,
but renewing an expired login creates a different namespace. In a
fictional local replay on T3 Code nightly 0.1.17-nightly.20261217.6373,
native dispatch returned the same sequence after switching between two
short-lived authorizations. The pending question stayed open. Use that
contract to cover routine expiry without a standing bearer secret.

## Ready for review

- [x] Provide a deliberate local opt-in for the existing WhatsApp poller. Bind the intended local T3 installation, receipt storage, endpoint and existing conversation. Use a supported, short-lived, minimally scoped CLI authorization and the native explicit queue operation. Do not answer or steer a pending question.
- [x] Persist exact command and message IDs and bytes before dispatch. Preserve the shared receiver lock, completed observations, media handling, pending MCP records and downgrade refusal. Distinguish native sequence acceptance from a run result. Validate replies and bind retries even across process restarts.
- [x] In synthetic tests lose the reply and terminate the receiver after acceptance. Recover with a different short-lived credential. Show one turn, one observation and progress of the poll cursor. Cover simultaneous receivers, changed input, distinct identical messages, missing or replaced history, mixed settings, expiry, rejections, ambiguous results and reversal. A missing binding or uncertain recovery must hold the attempt without changing its key or falling back.
- [x] Document exact permission and trust limits, compatible versions, reversal and recovery after an outage, including re-enrollment for old attempts and the requirement to preserve the original receipts. Provide a bounded way to exercise the implementation on a fresh fictional local server without sending to another service. Run the existing channel tests and typechecks.

## Scope

Keep this local to the same trusted OS user who can already use the T3
CLI. Preserve ordinary and MCP behavior when the new setting is absent.
Never store, log or include credentials in arguments. Do not change
T3, its receipt store, authentication policy or grants. No migrations,
live configuration, external sends, new service or background credential
renewal. Use disposable databases and fictional conversations only.


## Report

Native inbound delivery now recovers one queued acceptance across short-lived
sessions. Opt in with `LOR_CHANNEL_T3_NATIVE_BASE_DIR` and
`LOR_CHANNEL_T3_NATIVE_URL`, plus the existing absolute `LOR_T3_BIN` and thread.
Exact commands commit before two-minute, operate-only CLI authorization;
revocation follows each call. Recovery binds installation and receipt-file
identity, validates native sequence acceptance and preserves the messaging
boundary. Mixed settings, corrupt/empty recovery state and changed bindings
hold all transports. Existing MCP attempts require their original identity.

Validation, serially on the authorized disposable database:

- `pnpm test:db tests/db/channel-native.test.ts tests/db/channel-mcp.test.ts tests/db/channel.test.ts`: 64 passed.
- `pnpm test tests/channel tests/shared/channel.test.ts --no-file-parallelism`: 17 passed.
- `pnpm typecheck`, `git diff --check`, `atelier check`: passed.

SIGKILL after acceptance, lost replies and observation-write rollback recover
identical commands under different bearers with one observation and cursor
advance. Configuration inspection issues no grant. See [evidence](evidence.md),
`docs/whatsapp-native.md` and `scripts/whatsapp-native-probe.ts`.

Caveats: in-place receipt restore requires operator hold/reconciliation;
operate authority remains broad; failed cleanup relies on TTL. Packaged
adapter interoperability and independent review belong to the parent after
submission. No real T3, external sends, builds, agents, push or merge ran.

### Service integration

The first review identified a real 0664 environment ID under umask
0002. Allow primary-group write only there, inside two checked 0700
directories. Refuse a non-executable CLI during inspection. The runbook
now calls out ownership of the installed CLI and base directory. The
three serial database suites passed 65 tests, the focused unit suites
passed 17, and typecheck, diff and record checks passed on the combined
tree.

The [packaged trial](../../../docs/whatsapp-native.md#bounded-fictional-verification)
used one isolated devReplay conversation and disposable PostgreSQL.
The insert failed after acceptance. A new receiver and restarted server
recovered the single matching sequence using a fresh two-minute grant.
Both dispatch sessions were revoked. No WhatsApp operations or actual
conversations participated.

### Responses

- 1-qltv.1: fixed in 9d281e203c090c2486d0b3f7cbf63e90e9d71dcb
