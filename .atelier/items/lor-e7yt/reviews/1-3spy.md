---
schema: atelier.review
schema_version: 3
round: 1
commit: f38cd24726f0e86b53b37d2ba8eda006a2be9c77
reviewers:
- thread:delegated-task:command%3Amcp%3Aafa1ce3a-5df7-4e04-83f4-5e168622cd2e%3Adelegate-task%3Aa4e8236e-eb80-489e-87c2-7e11996af44b
model: null
verdict: changes
created_at: 2026-12-22T18:53:29.823Z
---

## Summary

Reviewed the full change (`main...f38cd24726f0`, 237 files, +5,099 / -27,597) against all ten Ready-for-review criteria and the goal. Read the new vault subsystem (`src/server/memory/vault.ts`, `src/server/memory/noteFile.ts`, `src/server/memory/vaultGit.ts`, `drizzle/0022_page_file.sql`, `.atelier/items/lor-e7yt/cutover.ts`, `docs/notes-in-files.md`), all modified page writers/consumers (`pages.ts`, `versions.ts`, `notes.ts`, `entities.ts`, `intents.ts`, `graph.ts`, `people.ts`, `review.ts`, `noteCapture.ts`, `notebookFiles.ts`, `server.ts`, `boot.ts`, `env.ts`, `jobs/registry.ts`, `api/v1.ts`, `notes.tsx`, `review.tsx`, `NotebookCapture.tsx`), launcher/test isolation (`vitest.config.ts`, `vitest.db.config.ts`, `scripts/test-db-fast.sh`, `scripts/ui-dev.sh`, `scripts/ui-server.sh`, `.claude/skills/verify-lor/verify.mjs`), and the new test suites. Verified there are no stale references to the removed writers or env variables outside `.atelier/` and `archive/`.

Ran:
- `pnpm typecheck` — passed.
- `pnpm test` — 52 files, 530 tests passed.
- `pnpm test:db:fast` — 4 shards, 36 files, 375 tests passed.
- Targeted reproductions in `/tmp` for `git status --porcelain -z --no-renames` with hidden subdirectories (`Wiki/.trash/old.md`), staged renames, and `df -T /tmp /home/supadava` (confirming `/tmp` is `tmpfs` and `/home` is `ext4`).

Could not check: the browser UI flows, the production Chrome rehearsal, or running `cutover.ts` against a restored copy of the owner's live database and vault.

### Size and Verdict

- **Complexity:** high — replaces ~25k lines of page publishers and admission records with a new file-backed vault subsystem, migration, cutover script, and updates across every page consumer, UI route, CLI, and test runner.
- **Value:** high — directly delivers plain-Markdown notes as LoR's originals while removing a large, overbuilt publishing layer.
- **Risk of merging it:** high — silent loss of pages and `page_version` history when the vault is on another Git branch or a small vault is unmounted, frontmatter deletions being silently reverted on the next LoR save, and unintended commits of hidden-directory/non-note files.

The value clearly outweighs the cost: the overall architecture (`noteFile.ts`, `vault.ts`, `vaultGit.ts`, advisory-locked pre-commit file writes, `LOR_ENV_FILE=/dev/null` test isolation) is clean and much simpler than what it replaces. No shrink or reject finding; fix the four findings below first.

## Finding 1: Critical: Another Git branch or a small unmounted vault still deletes pages and their history

Recommendation: fix now

Done-when line: *"Deleting or renaming a file does what it says, and an unmounted folder or another branch removes nothing."*

In `src/server/memory/vault.ts:254-278`, `vaultJob` never checks whether `LOR_VAULT_DIR` exists or whether a Git vault is currently on `main` (unlike `src/server/memory/vaultGit.ts:31`). Its only guard against mass removal is line 271:

```ts
if (absent.length > 5 && absent.length * 2 > pages.length) {
  throw new Error(...);
}
```

Two cases break the Done-when promise:
1. **Another Git branch:** If the vault is switched to a branch that is missing fewer than half the pages (for example, an older branch or topic branch missing 1–65 of 132 notes), `absent.length * 2 > pages.length` is false. After two ticks of `notes_files` (2 minutes), `vaultJob` runs `DELETE FROM page WHERE id IN ...`, permanently deleting those pages and cascading (`page_version.page_id ON DELETE CASCADE`) their LoR version history. Meanwhile, `freshVault`/`syncVault` also imports the other branch's older file contents as `"file"` versions.
2. **Small unmounted vault (or empty branch with `<= 5` pages):** When `pages.length <= 5` (e.g., a fresh vault with `agent`, `me`, `messaging-rules` and 0–2 notes), `absent.length > 5` is always false, and `scan()` swallows `ENOENT` on `Journal/days`, `Journal/weeks`, and `Wiki`. An unmounted/missing `LOR_VAULT_DIR` removes every page after two ticks; and if any page has `file IS NULL`, `exportPages` -> `replaceFile` calls `mkdir(..., { recursive: true })` and recreates subdirectories inside the missing path.

`tests/db/vault.test.ts:138-151` only tested `rename(at("Wiki"), at("Elsewhere"))` with 7 pages, so neither a non-`main` Git branch nor a missing root with `<= 5` pages was exercised.

Check that `root` itself exists as a directory (refusing before scanning/exporting/removing if not), and when `root` is a Git repository not on `main` (e.g., reading `.git/HEAD` or `git branch --show-current`), skip syncing/removals and fail the job.

## Finding 2: Important: `vaultGit` commits hidden subdirectory files and non-note files, and ignores the quiet window on deletes

Recommendation: fix now

Done-when line: *"Only note files are committed and pushed, on `main`, after two quiet minutes; failures show in `lor status`."*

In `src/server/memory/vaultGit.ts:34-39`:

```ts
const status = await git(root, ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--", ...folders(root)]);
const changed = status.split("\0").filter(Boolean).map((entry) => entry.slice(3)).filter((file) => !path.basename(file).startsWith("."));
const times = await Promise.all(changed.map((file) => lstat(path.join(root, file)).then((s) => s.mtimeMs, () => 0)));
if (changed.length && times.every((t) => now - t >= QUIET_MS)) {
```

Three issues occur in normal vault use:
1. **Hidden subdirectories are committed:** `!path.basename(file).startsWith(".")` checks only the final path component, not parent directories. Reproduced with `Wiki/.trash/old.md`: `git status --porcelain -z ... -- Wiki` emits `Wiki/.trash/old.md`, whose basename is `old.md`, so `saveNotesToGit` stages, commits, and pushes files inside `.trash/`, `.obsidian/`, or any other dot-directory under `Wiki/`, `Journal/days`, `Journal/weeks`, or `Notebook` — even though `vault.ts:81` and `docs/notes-in-files.md` skip hidden directories.
2. **Non-note files are committed:** Unlike `vault.ts:83` and `notebookFiles.ts`, which only treat regular `.md` files as notes, `vaultGit.ts` commits any non-`.md` file or symlink inside those folders (e.g., editor backup files like `note.md~`, temporary files, or binary attachments).
3. **Deletes skip the 2-minute quiet window:** When a file is deleted, `lstat` rejects with `ENOENT` and falls back to `0`, making `now - 0 >= QUIET_MS` immediately true. A file deleted moments earlier (or briefly absent during an editor save) is committed on the very next tick instead of waiting two quiet minutes.

Filter out any path with a dot-prefixed segment (`file.split("/").some((p) => p.startsWith("."))`) and non-`.md` entries (matching what `vault.ts` and `notebookFiles.ts` treat as notes), and use the parent directory's `mtimeMs` (or track first-seen absence) when `lstat` hits `ENOENT` so deletes also wait two quiet minutes.

## Finding 3: Important: Removing `digest: true` or a subject line in a file does not update Postgres and gets reverted on the next LoR save

Recommendation: fix now

In `src/server/memory/vault.ts`, LoR itself represents "not in digest" and "no subject" by **removing** the `digest:` and `person:`/`project:` lines from frontmatter (`finishVaultWrite` at lines 341-346; verified in `tests/db/vault.test.ts:82,169-170`). However, on read (`importFile` at lines 125-128 and 169):

- `subjectOf` returns `keep` when no subject key is present in `header.values`.
- `digest` uses `header.values.has("digest") ? header.values.get("digest") === "true" : page?.in_digest ?? false`.

If the owner edits a vaulted note in Obsidian or a text editor and deletes `digest: true` or `person: Ada Example` (the natural way to remove a YAML property, and the exact representation LoR itself writes):
1. LoR ignores the edit: `page.in_digest` stays `true` and `page.entity_id`/`intent_id` stays set in Postgres.
2. On the next save from LoR, `finishVaultWrite` writes `digest: true` and the subject line right back into the file, silently reverting the owner's edit.
3. Rebuilding the index from the files alone produces `in_digest = false` and `entity_id = null`, so the live index and a rebuilt index disagree.
4. `docs/notes-in-files.md` does not even document `digest: false`, leaving no documented way to take a page out of the digest by editing the file.

Once a page already has a vault file (`page.file !== null`), LoR has already written its current `digest: true` and subject line into that file. Absent lines in an already-vaulted file (or at minimum when a `---` header is present) should clear `in_digest` and the subject link so the file stays the single source of truth and matches index rebuilds, with `docs/notes-in-files.md` updated to match.

## Finding 4: Important: The shared-name entity test never creates two people with the same name

Recommendation: fix now

In `tests/db/vault.test.ts:176-182`:

```ts
it("uses the id when two people share a name", async () => {
  const a = await upsertEntity(sql, { kind: "person", name: "Sam Example", identifiers: [{ kind: "email", value: "a@example.com" }] });
  await upsertEntity(sql, { kind: "person", name: "Sam Example", identifiers: [{ kind: "email", value: "b@example.com" }] });
  await createPage(sql, { slug: "people/sam", title: "Sam", body: "x\n", entityId: a.id, ...agent });
  const [{ n }] = await sql<[{ n: number }]>`SELECT count(*)::int AS n FROM entity WHERE name = 'Sam Example'`;
  expect(await read("Wiki/people/sam.md")).toContain(n > 1 ? `person: ${a.id}` : "person: Sam Example");
});
```

`upsertEntity` (`src/server/memory/entities.ts:196-205`) looks up by name within `kind` when none of the passed identifiers exist yet, so the second call finds `a` and merges `b@example.com` into it instead of creating a second entity. As a result, `n` is `1`, the conditional assertion passes on the `"person: Sam Example"` branch, and the ID-disambiguation path in `finishVaultWrite` (`shared`) and `subjectOf` (linking by UUID) is never exercised.

Create two distinct `entity` rows with the same name (e.g., create the second under another name and rename it via `updateEntity`, or insert directly), assert `n === 2`, and assert unconditionally that the file contains `person: ${a.id}` and rebuilds back to `a.id`.

## Finding 5: Useful: Renaming an entity or intent in LoR leaves its file pointing at the old name, breaking index rebuild

Recommendation: defer

`mergeEntities` and `deleteIntent` update linked page files as required, but `updateEntity` (`src/server/memory/entities.ts:288-315`) and `updateIntent` (`src/server/intents.ts:199-225`) do not. While LoR is running, `subjectOf` preserves the existing link (`if (now.entity_id || now.intent_id) return keep`), hiding the drift. If the index is later rebuilt from the files alone, `subjectOf` (`src/server/memory/vault.ts:133-135`) only matches `lower(name)` / `lower(title)` (not `entity.aliases`), so a renamed person or project fails to relink (or links to a different person who later takes the old name). Rewriting linked page files on entity/intent rename (and/or checking `aliases` on rebuild) closes that gap.

## Finding 6: Useful: `cutover.ts` drops database triggers and schemas before moving files with `rename`, which fails with `EXDEV` if the aside folder is in `/tmp`

Recommendation: defer

On this host, `/tmp` is `tmpfs` and `/home` is `ext4`. In `.atelier/items/lor-e7yt/cutover.ts:37-45`, `--apply` drops the `lor_(dated|topic)_*` triggers and both writer schemas first, then calls `fs.rename(path.join(root, file), path.join(aside, file))`. Passing an aside folder under `/tmp/...` passes the dry-run check and then aborts mid-cutover with `EXDEV: cross-device link not permitted` after mutating Postgres. Either move files via copy+unlink fallback (or check same device / verify before dropping triggers).

## Finding 7: Useful: `AGENTS.md` still carries the removed unattended-run rule for `agent`

Recommendation: defer

`AGENTS.md:77` still says `... from a thread Sumeet is in (an unattended run never edits agent)`, while `runner/launch.mjs`, `skill/SKILL.md`, `src/db/pages/agent.md`, `src/db/pages/messaging-rules.md`, and `docs/assistant-workspace.md` all removed that restriction as part of this item's scope.
