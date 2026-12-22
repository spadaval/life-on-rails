---
schema: atelier.review
schema_version: 3
round: 2
commit: 7490e1e9eefdcf112c780d9733cdb3ca92a13c8a
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A10046b72-e4f9-4537-8453-822db716663c
model: null
verdict: approve
created_at: 2026-12-22T16:04:34.345Z
---

## Summary

Reviewed the full change `main...7490e1e9eefdcf112c780d9733cdb3ca92a13c8a` and the round 2 delta `cda50c86..7490e1e9eefdcf112c780d9733cdb3ca92a13c8a` against the item goal, [the mission decisions](../../../missions/lor-6dc7/decisions.md#decisions), [the server contract](../../lor-3k3v/item.md), [the submission protocol](../../../../docs/assistant-submissions.md) and [round 1 review](1-p2z0.md).

**What I checked and how**
- Audited the round 2 change in [src/shared/submissionComposer.ts](../../../../src/shared/submissionComposer.ts), [tests/shared/submissionComposer.test.ts](../../../../tests/shared/submissionComposer.test.ts), [scripts/ui-check.mjs](../../../../scripts/ui-check.mjs) and [item.md](../item.md): releasing `submission: null` alongside `text: ""` and `replyTo: null` when `clearOnAccepted` is `true` removes the redundant **Start a new submission** button after confirmed sends on Today and Assistant while preserving the explicit repeat button on Search (`clearOnAccepted: false`), keeping `"Sent"` disabled until a new edit or reply selection, and still rejecting any late response from an older submission reference.
- Re-audited all changed runtime, UI, routing, client, test and documentation files ([src/shared/routeReads.ts](../../../../src/shared/routeReads.ts), [src/components/SubmissionControls.tsx](../../../../src/components/SubmissionControls.tsx), [src/components/assistantClient.ts](../../../../src/components/assistantClient.ts), [src/components/AssistantInbox.tsx](../../../../src/components/AssistantInbox.tsx), [src/components/ui.tsx](../../../../src/components/ui.tsx), [src/router.tsx](../../../../src/router.tsx), [src/routes/__root.tsx](../../../../src/routes/__root.tsx), [src/routes/assistant.tsx](../../../../src/routes/assistant.tsx), [src/routes/index.tsx](../../../../src/routes/index.tsx), [src/routes/search.tsx](../../../../src/routes/search.tsx), [docs/assistant-submissions.md](../../../../docs/assistant-submissions.md), [docs/v2-product-engineering-spec.md](../../../../docs/v2-product-engineering-spec.md), [tests/assistant.test.ts](../../../../tests/assistant.test.ts) and [tests/shared/routeReads.test.ts](../../../../tests/shared/routeReads.test.ts)) against all five Done-when criteria and the server boundaries in [src/server/functions/today.ts](../../../../src/server/functions/today.ts), [src/server/assistantHttp.ts](../../../../src/server/assistantHttp.ts) and [src/shared/assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts). Confirmed no Android, database schema, server-endpoint or browser-storage additions and clean whitespace (`git diff --check`).
- Ran `pnpm typecheck` and `pnpm test`: TypeScript passed with no errors; all 58 test files (574 pure tests) passed.
- Verified the isolated, prebuilt, fictional-only check kit (`checks.sha256` SHA-256 `bdadcea0bd210f255a843bcaa058e177626433ce0f180c505a9e244d153c267a`, production archive `dist.tgz` SHA-256 `d3dc0300b2793c9380743d6fd2ffe087138294942f972f0187873f816eabb04a`, earlier archive SHA-256 `c5bcc3b41031e77fa665ad32f9bdeeb54e69993a6990fa875212ab01fe2dc1cd`), inspected all sandboxed scripts, verified `git diff --quiet fac251f2235d70539ea80aa2b3e204a839178b55 HEAD` across all application and config files, and ran it once from the checkout. All six isolated browser suites passed against fresh loopback PostgreSQL 18 databases with 22 migrations:
  - `screens`: Assistant (22), Search (12), Today (117) and Assistant ordering (25) checks passed, including assertions that cleared Today and Assistant composers hide **Start a new submission**.
  - `outage`: Assistant (390px, with quote evicted from the 50-message window), Search (1280px) and Today (390px, across midnight rollover) survived forced service stops and failed reads in the same tab, confirmed via Check with 0 extra receiver calls, hid **Start a new submission** on cleared composers while keeping it on Search, and completed a deliberate repeat (6 total calls, 6 observations, 6 receipts).
  - `review`: verified dismiss button type (`button`) with 0 requests, Search refresh finding the accepted message in results, router wait on Back, and Today opened via a linked block across midnight keeping the draft and Check intact.
  - `held`: verified preflight refusal when unconfigured, interrupted post-handoff holds staying uncertain across Today Delete and Undo, explicit **Start a new submission** sending nothing with duplicate warning, and separate subsequent sends (9 receiver calls, 6 observations).
  - `versions`: verified the earlier server rejects new Send and Check on Today (500), Assistant (400) and Search (400) with 0 deliveries, and earlier clients still succeed on legacy Send across all three surfaces.
  - `later`: verified delayed acceptances do not overwrite same-text edits, quote changes or new Search queries; both missing-quote removal paths warn without sending; duplicate JSON keys and inapplicable `quote-missing` refusals fall back to Check with 0 extra calls.
- What I could not check: did not run `pnpm test:db` outside the isolated check kit's PostgreSQL instances, and did not rebuild `dist.tgz` (relied on the checksum-verified prebuilt archive and `git diff --quiet` against `fac251f2`).

No findings. Ready to merge.
