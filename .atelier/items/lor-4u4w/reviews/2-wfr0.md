---
schema: atelier.review
schema_version: 3
round: 2
commit: f31e90923088c9eda5851f48c34bb4eb30e7722d
reviewers:
- thread:delegated-task:command%3Amcp%3A8f955edc-cfac-4d54-9c58-3857353ddd84%3Adelegate-task%3A982622ac-536c-4758-b6f2-bc3e42f6aa2e
model: null
verdict: conditional
created_at: 2026-12-22T21:25:27.023Z
---

## Summary

Read the full diff (`main...f31e90923088c9eda5851f48c34bb4eb30e7722d`) and round-2 fix commit (`b23d726e6fcc7fdd502ae5c5eede878d15d11813`), plus `src/server/voice.ts`, `src/routes/device/$.ts`, `tests/db/voice.test.ts`, `docs/v2-product-engineering-spec.md`, `src/server/memory/{vault,noteFile,pages,search,context}.ts`, `src/server/access.ts`, `scripts/serve.mjs`, and `src/db/schema.ts`.

Ran `pnpm typecheck`, `pnpm test` (52 test files), and `pnpm test:db:fast` (all 4 shards, including `tests/db/voice.test.ts`): all passed. Reproduced UUIDv7 matching in `rank()` against synthetic intent/entity `Doc` rows via `pnpm exec tsx`.

Could not hit a live Tailscale Serve endpoint on `lor-web`; verified `/device/voice/*` routing and access gates statically in `src/routes/device/$.ts`, `src/server/access.ts`, `scripts/serve.mjs`, and `tests/access.test.ts`.

Both blocking round-1 findings (and both deferred round-1 suggestions: `splitNote` frontmatter parsing and `todaySection` import order) are fixed. One small regression was introduced when `readOthers` switched to `rank()`: intent and entity UUIDs are passed as `Doc.id` and matched as part of the title/name field. Approving conditionally on clearing `id` in `readOthers` and adding a regression test.

## Finding 1: Critical: Ignored vault files can be read by slug, and symlinked parent directories escape the vault
Recommendation: fix now
Was: 1-rtxr.1
Response: fixed in b23d726e6fcc7fdd502ae5c5eede878d15d11813
Now: fixed

Verified in `src/server/voice.ts` and `tests/db/voice.test.ts`:
- `voiceNote` rejects any non-`.md` slug other than `inbox` and `briefs/*` when `vaultRoot()` is set, blocking ignored `Wiki/`/`Journal/` files read by slug (`private/diary`).
- `readFileAt` checks `lstat(at).isFile()` and `realpath(at) === path.join(await realpath(root), file)`, and catches both `ENOENT` and `ENOTDIR`, blocking symlinked parent directories (`Moved/secret.md`) and directory-replaced-by-file crashes (`Flat/note.md`).
- `vaultFiles` strips only the leading `.atelier/work/` prefix before rejecting dot-segments, blocking hidden files under `.atelier/work/` (`.atelier/work/.draft.md`).

## Finding 2: Important: Briefs and the inbox are crowded out by vault pages, and spoken questions miss briefs, the inbox, goals, tasks and people
Recommendation: fix now
Was: 1-rtxr.2
Response: fixed in b23d726e6fcc7fdd502ae5c5eede878d15d11813
Now: fixed

Verified in `src/server/voice.ts` and `tests/db/voice.test.ts`:
- `readPages` filters to `inbox` and `briefs/%` in SQL when a vault is configured, and `voiceSearch` ranks `pages` separately with their own `PAGES = 3` slots so matching vault notes cannot crowd them out.
- `pages` and `others` now rank with `rank()` / `searchWords()`, answering spoken questions for briefs, the inbox, tasks, goals, and people even alongside 9 matching `Wiki/` notes.

## Finding 3: Important: Intent and entity UUIDs are searched as names, matching unrelated rows on queries with digits or hex prefixes
Recommendation: fix now

`readOthers` (`src/server/voice.ts:78-84`) selects `id::text` (a UUIDv7 like `019c8e12-4a2b-7c3d-9e4f-123456789001`) into `Doc.id`, and `rank` (`src/server/voice.ts:111`) searches `plain(\`${doc.id} ${doc.title}\`)` with the `1.5x` name/title bonus. Because UUID hyphens create word boundaries and UUIDv7's 3rd segment always starts with `7` (and its 4th with `8`, `9`, `a`, or `b`, and its 1st with `019…`), normal spoken queries containing times or numbers/letters match unrelated intents and entities as if they were in the title.

Reproduced with `rank()` on four UUIDv7 `Doc` rows (`Buy milk`, `Ada Lovelace`, `Pick up Sarah at 7`, `Dentist`):
- `rank(docs, "what do I have at 7?", 8)` matched all four rows with the same `named` bonus and returned `['Dentist', 'Ada Lovelace', 'Buy milk', 'Pick up Sarah at 7']` (burying the actual match by `modified` time, and dropping it once >8 newer rows exist).
- `rank(docs, "meeting at 9", 8)` returned `['Buy milk']` solely because its UUID contained `-9e4f-`.

Condition to merge: `voiceSearch` does not use `o.id` in `others` (`src/server/voice.ts:169`). Change `readOthers` to select `'' AS id` (both branches of the `UNION ALL`), and add a test in `tests/db/voice.test.ts` verifying that a query like `"what do I have at 7?"` does not match unrelated intents/entities via their UUIDs.
