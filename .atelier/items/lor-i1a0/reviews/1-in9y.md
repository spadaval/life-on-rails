---
schema: atelier.review
schema_version: 3
round: 1
commit: bae56843c89348a116579791dc3b1754fb68c423
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A2ecc288d-5869-42cc-a078-0dc191bdc921
model: null
verdict: approve
created_at: 2026-12-20T09:57:52.399Z
---

## Summary

- **Complexity:** high — introduces a new durable SQL table (`note_receipt`), an exact versioned wire contract (`POST /device/notes/v1`) that the phone client will depend on, and a transaction-scoped discovery probe parameter in page-writer selection.
- **Value:** high — the mission outcome requires atomic append-plus-receipt acceptance and post-restart recovery before phone-side persistence and retry can be built.
- **Risk of merging it:** low — purely additive table and dedicated route under the existing device gates, keeping `/device/capture` and unrelated page-writer callers unchanged; failures are isolated to the new endpoint and cheap to fix before phone adoption.

### What I checked and how

1. **Diff and contract audit (`main...bae56843c89348a116579791dc3b1754fb68c423`):**
   - Inspected `drizzle/0021_note_receipt.sql`, `drizzle/meta/_journal.json`, `drizzle/meta/0021_snapshot.json`, and `src/db/schema.ts`. Confirmed `note_receipt` is additive, has no foreign keys or text copies, enforces lowercase 64-hex digest and positive `accepted_version` via SQL `CHECK` constraints, and has a strictly monotonic journal timestamp after `0020_assistant_work`.
   - Inspected `src/server/noteProtocol.ts`, `src/server/noteCapture.ts`, `src/routes/device/$.ts`, `src/server/access.ts`, `src/server/memory/client.ts`, `src/server/memory/pageServing.ts`, `docs/phone-note-capture.md`, `docs/v2-product-engineering-spec.md`, `tests/note-capture/digest-vectors.json`, `tests/note-capture/process.ts`, `tests/note-capture/run.sh`, `tests/note-capture/server.trial.ts`, and `tests/note-protocol.test.ts` against `.atelier/missions/lor-7oif/decisions.md` and every Done when line.
   - Confirmed `handleNoteRequest` runs outside `src/routes/device/$.ts`'s generic error logger, never logs SQL or request contents, always returns fixed safe errors with `Cache-Control: no-store`, and preserves `/device/capture` and other `/device/*` endpoints.
   - Confirmed `src/server/access.ts` loads directly under Node native type stripping (as imported by `scripts/serve.mjs`) and returns 403 JSON with `Cache-Control: no-store` on `/device/notes/v1` while keeping plain-text 403 on other paths.

2. **Submitted test harness (`bash tests/note-capture/run.sh all` with scoped `PATH`, `LOR_NOTE_NODE_BIN`, private `HOME`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`):**
   - Typechecking (`tsc --noEmit`) passed.
   - 110 tests passed sequentially across ephemeral PG18 Unix-socket databases: 47 pure/protocol/access/page-error tests (`tests/note-protocol.test.ts`, `tests/access.test.ts`, `tests/page-write-error.test.ts`), 11 new server trials (`tests/note-capture/server.trial.ts`), 3 existing capture trials (`tests/remaining-wiki/capture-recovery.trial.ts`), and 49 existing database tests (`tests/db/device.test.ts`, `tests/db/memory.test.ts`).

3. **Independent verification against a separate ephemeral PG18 Unix-socket cluster (disposed on exit) and unrelated-caller checks:**
   - Independently recomputed all three vectors in `tests/note-capture/digest-vectors.json` with Python `hashlib.sha256` and verified both `utf8_lengths` and hex digests.
   - Ran `vitest --config vitest.dated-writer.config.ts tests/dated-writer/boot.test.ts` (5/5 passed) to confirm unrelated callers of `initializePageWriter` and `withPageRead` keep their existing behavior.
   - Verified protocol and HTTP edge cases: `uuidv7()` seeded `inbox_id`, empty/missing body (400 `bad-input` + `no-store`), `application/json; charset=utf-8` (200 + `no-store`), JSON primitives and `__proto__` payloads (400 `bad-input`), reversed/lone surrogates, NBSP/line-separator trimming boundaries, and U+200B preservation.
   - Exercised heavier multi-pool concurrency across three independent `postgres.js` pools:
     - 12 simultaneous same-ID requests (8 identical + 4 conflicting digest): 1 append, 1 receipt, all requests matching the winning digest returned the identical receipt, and all conflicting requests returned `operation-conflict`.
     - 10 simultaneous distinct-ID requests with identical text plus 2 concurrent `updatePage` agent appends on `inbox`: all 12 committed cleanly with sequential versions, 10 distinct receipts, and matching `via = ui` / `source_ref` provenance.
   - Verified the optional transaction `probe` parameter in `src/server/memory/client.ts` and `src/server/memory/pageServing.ts`:
     - Default omitted-`probe` callers (`selectedPageWriter`, `initializePageWriter`, `withPageRead`) behave identically with and without `lor_topic_writer` present, including refusing non-`managesAllReads` registrations on `topics/` while leaving `inbox` unaffected.
     - Cold discovery inside `captureNote` on a saturated 5-connection pool (4 reserved, 1 held by the acceptance transaction) when `lor_topic_writer` exists and no coordinator is pre-installed succeeds without deadlocking, installs the coordinator on the pool, and still blocks `topics/*` while keeping `inbox` SQL-owned.
   - Verified `note_receipt` SQL `CHECK` constraints reject non-hex, uppercase, and `accepted_version <= 0` inserts (`23514`).

### What I could not check

- Android build/emulator/app persistence, real HTTP listeners, live proxy identity verification, and matched SQL backup restore (out of scope for this item; reserved for subsequent mission items).

No findings. Ready to approve.
