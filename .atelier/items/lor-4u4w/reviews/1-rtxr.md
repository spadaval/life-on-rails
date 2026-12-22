---
schema: atelier.review
schema_version: 3
round: 1
commit: e35eea3e85f717701da9a7d69803dc0ee57c6f9c
reviewers:
- thread:delegated-task:command%3Amcp%3A8f955edc-cfac-4d54-9c58-3857353ddd84%3Adelegate-task%3Af2033a1a-5cce-4fc4-a03f-1f272a3fefd1
model: null
verdict: changes
created_at: 2026-12-22T21:15:55.555Z
---

## Summary

Read the full diff (`main...e35eea3e85f717701da9a7d69803dc0ee57c6f9c`), `src/server/voice.ts`, `src/routes/device/$.ts`, `tests/db/voice.test.ts`, and `docs/v2-product-engineering-spec.md`, alongside `src/server/access.ts`, `scripts/serve.mjs`, `src/server/api/v1.ts`, and `src/server/memory/{vault,pages,search,context,noteFile,todaySection,peopleSection,worldSections}.ts`.

Ran `pnpm typecheck`, `pnpm test` (52 test files), and `pnpm test:db:fast` (all 4 shards, including `tests/db/voice.test.ts`): all passed. Reproduced edge cases directly against `life_on_rails_test` and temporary Git vaults (crowding out briefs/inbox behind 9 matching Wiki pages, spoken/multi-word questions against briefs/inbox/tasks/goals/people, reading a `.gitignore`d `Wiki/` file via `voiceNote` by slug, reading a tracked file behind a symlinked parent directory, and `titleOf` on body `---` rules and CRLF frontmatter).

Could not check a live Tailscale Serve request against the running `lor-web` service; verified `/device/voice/*` access control by reading `tailscaleGate`, `cloudflareGate`, `scripts/serve.mjs`, and `tests/access.test.ts`.

- **Complexity:** low — one read-only module (`src/server/voice.ts`) and four `GET` routes under `/device/voice/`, with no new tables or background jobs.
- **Value:** high — gives LoRA one read-only place to search and read the whole vault, today's state, and the assistant thread without an index to maintain.
- **Risk of merging it:** high — `voiceNote` leaks `.gitignore`d files under `Wiki/` or `Journal/` by slug, `readFileAt` follows symlinked parent directories outside the vault, and `voiceSearch` silently drops matching briefs and the inbox when 8+ vault pages match.

## Finding 1: Critical: Ignored vault files can be read by slug, and symlinked parent directories escape the vault

Recommendation: fix now

Breaks Done when line 3: *"Hidden folders, ignored files, links out of the vault and paths outside it cannot be read."*

Two containment gaps were reproduced directly against `voiceNote` and `voiceSearch`:

1. **Ignored files under `Wiki/` or `Journal/` are readable by slug (`src/server/voice.ts:170-172`):** `src/server/memory/vault.ts`'s `scan()` walks `Wiki/` and `Journal/` with `readdir` and does not apply `.gitignore`, so an ignored file like `Wiki/Private/secret.md` (with `Private/` in `.gitignore`) is imported into Postgres `page` as slug `private/secret`. `voiceNote(sql, "Wiki/Private/secret.md", null)` correctly rejects it because `git ls-files --exclude-standard` omits it, but `voiceNote(sql, "private/secret", null)` takes the non-`.md` `else` branch and calls `readPage(db, wanted)` without checking that the slug is a non-file page. Reproduced: `voiceNote(sql, "private/secret", null)` returned the full body of `Wiki/Private/secret.md`. When `vaultRoot()` is set, the non-`.md` branch in `voiceNote` should allow only `wanted === "inbox" || wanted.startsWith("briefs/")` (matching `voiceSearch` and `vault.ts`'s `inVault`).
2. **Symlinked parent directories bypass `lstat` (`src/server/voice.ts:47-56`):** `readFileAt` only checks `(await lstat(at)).isFile()`, which refuses a symlink at the final component but follows symlinks in intermediate directory components. Reproduced: with a tracked `Sub/a.md` in the Git index and `Sub` replaced by a symlink to an outside directory containing `a.md`, `git ls-files --cached` still lists `Sub/a.md`, `lstat(at).isFile()` is `true`, and `voiceNote(sql, "Sub/a.md", null)` returned the outside file's contents. In addition, replacing a tracked directory with a regular file causes `lstat` to throw `ENOTDIR`, which `readFileAt` does not catch (unlike `vault.ts:55`), crashing `voiceSearch` with a 500. Fix by confirming `realpath(at)` stays under `realpath(root) + path.sep` (after `lstat(at).isFile()`) and ignoring `ENOTDIR` alongside `ENOENT`.
3. **Hidden files inside `.atelier/work/` (`src/server/voice.ts:44`):** `file.startsWith(".atelier/work/")` short-circuits the dot-segment filter, so a hidden file or subfolder beneath `.atelier/work/` (such as `.atelier/work/.draft.md`) would pass. Check that no path segment after `.atelier/work/` starts with `.`.

## Finding 2: Important: Briefs and the inbox are crowded out by vault pages, and spoken questions miss briefs, the inbox, goals, tasks and people

Recommendation: fix now

In normal use on a vault with hundreds of notes, `voiceSearch` loses matching briefs, the inbox, goals, tasks, and people (`src/server/voice.ts:147-156`, affecting Done when line 4 *"Briefs, the inbox, goals, tasks and people are found too"* and line 1 *"A question in ordinary words..."*):

1. **Vault pages crowd out briefs and the inbox before filtering (`src/server/voice.ts:147,153-156`):** `search(db, { q: query, in: ["page"], limit: NOTES })` runs `LIMIT 8` across *all* rows in `page` (including every Wiki and Journal page that has a vault file), and only afterwards discards rows other than `inbox` and `briefs/*`. Because Wiki pages with matching titles score higher than `inbox` or `briefs/YYYY-MM-DD`, any topic that appears in 8+ Wiki/Journal pages fills the `LIMIT 8` and drops every matching brief and the inbox. Reproduced: with 9 Wiki pages (`topics/harbor-1`..`9`), `briefs/2026-12-01` ("Harbor meeting at ten."), and `inbox` ("Remember to check the harbor schedule."), `voiceSearch(sql, "harbor")` returned only 8 Wiki files and dropped both `briefs/2026-12-01` and `inbox`. The existing test only creates one Wiki page, so it never triggers this.
2. **Spoken and multi-word queries miss briefs, the inbox, goals, tasks, and people (`src/server/voice.ts:147-148`):** As the Report notes, Postgres `websearch_to_tsquery` requires every non-stopword to appear; meanwhile `search.ts` matches `intent` and `entity` only by whole-query `ILIKE '%<query>%'` or trigram `similarity > 0.3`. Because `voiceSearch` forwards the raw spoken query directly to `search(db, ...)`, ordinary spoken questions and short multi-word queries return nothing. Reproduced on `life_on_rails_test` (with `briefs/2026-12-01`, `inbox`, task `"Call the harbor office"`, goal `"Run a marathon"`, person `"Ada Lovelace"`):
   - `"did the morning brief mention the harbor meeting?"` -> `notes: []`
   - `"what did I capture in my inbox about the harbor schedule?"` -> `notes: []`
   - `"what is my task about the harbor?"`, `"harbor task"` -> `others: []`
   - `"how is my marathon training going?"` -> `others: []`
   - `"when did I last talk to Ada?"`, `"tell me about Ada"`, `"Ada birthday"` -> `others: []`

Filter `inbox` and `briefs/*` in SQL before any limit (or load non-file pages and rank them with `rankNotes` / `searchWords` so briefs and the inbox get the same spoken-question ranking as vault files), and match `intent` and `entity` rows using the telling words from `searchWords(query)` rather than requiring the full spoken sentence as one `ILIKE` / trigram string. Add DB tests for >8 matching Wiki pages alongside a brief and the inbox, plus spoken questions hitting a brief, the inbox, a goal, a task, and a person.

## Finding 3: Useful: Frontmatter title extraction crosses closing fences, matches body horizontal rules, and misses CRLF

Recommendation: defer

`titleOf` (`src/server/voice.ts:76-79`) uses `/^---\n[\s\S]*?^title: *(.+)$[\s\S]*?^---$/m`. Because `[\s\S]*?` matches across closing `---` fences and `/m` lets `^---` match horizontal rules anywhere in the document, a note whose frontmatter has no `title:` (or no frontmatter at all) followed by a body containing `title: ...` before a `---` rule returns that body line as its title (reproduced: returned `"Wrong Body Title"` instead of `"Real Heading"`). Files with CRLF line endings also fail `^---\n` and lose their frontmatter title (reproduced: returned `"Crlf"` instead of `"CRLF Title"`).

`splitNote` in `src/server/memory/noteFile.ts` is already in this codebase and handles start-of-file frontmatter, CRLF, BOM, and escaped YAML quotes cleanly.

## Finding 4: Useful: Context section imports in voice.ts register People ahead of Today

Recommendation: defer

`src/server/voice.ts:13-17` imports `./memory/peopleSection.js` before `./memory/todaySection.js`, whereas `src/server/api/v1.ts:26-32` imports `todaySection` first. Because `registerContextSection` appends to a single module-level `providers` array in `src/server/memory/context.ts`, loading `voice.ts` before `api/v1.ts` puts `## People` ahead of `## Today` in both `voiceToday` and the agent's digest. Importing `todaySection.js` before `peopleSection.js` keeps section ordering consistent.
