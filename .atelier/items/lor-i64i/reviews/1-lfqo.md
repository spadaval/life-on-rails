---
schema: atelier.review
schema_version: 3
round: 1
commit: 61c74b9a32a6783a0868c2b025f9852ac0883421
reviewers:
- thread:delegated-task:command%3Amcp%3A5187cbbd-1c9a-47d2-8469-40d878a8c3dd%3Adelegate-task%3A72152a2d-55d0-4dc3-91a1-7fb5bbf799b7
model: null
verdict: approve
created_at: 2026-12-18T03:17:50.395Z
---

## Summary

- **Complexity:** low — small, self-contained route, two server functions, and a 116-line filesystem helper with no database or cross-route state.
- **Value:** high — delivers read and capture for top-level Markdown files in one private folder while keeping LoR pages local and unchanged.
- **Risk of merging it:** low — off by default (`LOR_NOTEBOOK_DIR=""`), cleared in test launchers, pinned via `/proc/self/fd` with `O_NOFOLLOW`/`O_EXCL`, protected against cross-site POSTs, and isolated from existing routes.

Checked the full diff `main...61c74b9a32a6` across `src/server/notebookFiles.ts`, `src/server/functions/notebookFiles.ts`, `src/routes/notebook-files.tsx`, `src/server/env.ts`, `.env.example`, `scripts/ui-dev.sh`, `scripts/ui-server.sh`, and `tests/notebookFiles.test.ts` against the item's goal, scope, and Done when lines.

Verification run:
- `pnpm typecheck` and `pnpm test` (41 test files, 358 tests) all passed.
- Ran `vite build` in a temporary copy outside the checkout to confirm the production client/server split compiles cleanly and wires `createCsrfMiddleware()` into the server bundle while omitting it from the client bundle.
- Verified Node's `process.loadEnvFile` preserves an empty `LOR_NOTEBOOK_DIR=` set by `scripts/ui-dev.sh` and `scripts/ui-server.sh`.
- Exercised `/notebook-files` live in headless Chrome against an isolated Vite copy with a stubbed shell and temporary folder: verified `Cache-Control: private, no-store` on both SSR and client `_serverFn` GET responses, inert rendering of `<script>`, `<img>`, Markdown links, and `[[wiki]]` links with zero external requests, conflict handling preserving the draft, recreating a previously missing file with the same URL `file` id, and `403 Forbidden` responses (with no file created) for cross-site, foreign-Origin, and headerless POSTs to `createNotebookFileFn`.

Could not check against a live `tailscale serve` or `cloudflared` proxy or a real Holocron folder (by design, out of scope for this item); inspected `createCsrfMiddleware` and confirmed same-origin `Sec-Fetch-Site` passes without relying on forwarded URL scheme.

No findings. Everything matches the goal, scope, and Done when lines.
