---
schema: atelier.review
schema_version: 3
round: 1
commit: a8de312965af544edfb6edb1c358d19793ba4d9b
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A695efabe-0036-4355-b9b9-f027b56f7340
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-04T05:30:34.951936091Z
---

## Summary

Complexity is high because two new listeners introduce contracts with Cloudflare and the Android uploader. Value is high because remote phone access and nightly backups depend on those contracts. Merge risk is high because a routing or identity error changes who can reach this personal service.

I reviewed the middleware order, JWT verification, path rules, upload authentication, configuration, documentation and socket tests at a8de3129. The upload headers and signed fields match the December 4 ruling. TypeScript and all 277 Vitest tests passed in a temporary Git clone using the installed dependencies and generated route tree. I did not contact a live Cloudflare tenant or test a phone upload.

## Finding 1: Critical: The documented wildcard bind exposes the backup listener beyond the home LAN
Recommendation: fix now

The third Done when line requires a LAN-only listener. At .env.example:29 the example suggests 0.0.0.0, and scripts/serve.mjs:104 passes it straight to the socket. On this host that includes the Tailscale interface. Both the probe and authenticated upload are then served there, regardless of the refusal on port 3848. Require an explicit home LAN address, refuse wildcard binds (including IPv6), and update the example and startup tests to match.

## Finding 2: Critical: The Service Token can pass the gate for the entire ingest subtree
Recommendation: fix now

The first Done when line allows the Service Token on /device/* and the exact /ingest endpoint. src/server/access.ts:57 also admits every path below /ingest/, and tests/access.test.ts:213 explicitly expects a descendant to pass. These requests reach the general app and static middleware. Match /ingest exactly and assert that a descendant receives 403 before the downstream handler runs.

## Finding 3: Important: A cached signing key can remain trusted indefinitely after withdrawal
Recommendation: fix now

At src/server/access.ts:173 a known key returns immediately regardless of the last successful JWKS refresh. If Cloudflare removes a key while the listener continues to see only known key IDs, the verifier never learns of its removal. The rotation test at tests/access.test.ts:132 first presents a different key, so it misses this case. Bound the lifetime of a successful key-set fetch, refresh on expiry even for a known key, and fail closed once that lifetime expires if the refresh fails. Keep the unknown-key rate limit. Cover removal and refresh failure with the injected clock and key set.

## Finding 4: Useful: Cloudflare callers are reported as local in device responses
Recommendation: defer

src/server/access.ts removes the untrusted Tailscale login before dispatch. The device route then uses its loopback fallback at src/routes/device/$.ts:11, so a Cloudflare state or timer response identifies the caller as “this box”. Carry a trusted display identity from the verified claims into the response if the phone is to show who connected.
