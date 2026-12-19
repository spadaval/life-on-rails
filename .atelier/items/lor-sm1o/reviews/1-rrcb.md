---
schema: atelier.review
schema_version: 3
round: 1
commit: c0d7f130ddc7c2f62de68a7fc282190caed699ff
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A9ebb0606-5480-408e-bc9e-718e8037be6a
model: null
verdict: approve
created_at: 2026-12-19T18:34:02.285Z
---

## Summary

- **Complexity:** low — localized 3-file change removing post-failure `rm`/`chmod`, pinning Linux Git writes via `/proc/<pid>/fd/<fd>` with `lstat` identity checks, stripping inherited forced-color vars in the archive test helper, adding 3 boundary tests, and updating the guide.
- **Value:** high — closes the real data-loss and wrong-directory write window exposed during `lor-v6f3` acceptance, unblocks strict stderr checks under conflicting terminal color variables, and closes the `lor-tcsv` review 1-gsz8.1 documentation gap.
- **Risk of merging it:** low — offline-only CLI, disposable test suite, and documentation; removes destructive cleanup rather than adding it, and all archive, unit, and type checks pass.

Checked `git diff main...c0d7f130ddc7c2f62de68a7fc282190caed699ff` across all four files (`scripts/page-archive.ts`, `tests/page-archive/archive.test.ts`, `docs/page-archive.md`, `.atelier/items/lor-sm1o/item.md`), read each changed file in full, verified the `lor changes` / `/api/v1/changes` inventory entry against `src/server/memory/changes.ts`, `src/server/api/v1.ts`, and `cli/lor.mjs`, confirmed every relative link in `docs/page-archive.md` resolves and no stale failure-deletion wording remains, and confirmed `scripts/page-archive.ts` no longer imports or calls `rm` or `chmod`.

Ran offline with `LOR_NO_JOBS=1` and `LOR_ENV_FILE=/dev/null` against only the two supplied disposable databases (`archive_test` and `recovery_test` on `/tmp/os-routing.6wpTxXxx/pg-socket`):

- `FORCE_COLOR=1 NO_COLOR=1 pnpm test:page-archive` with explicit `LOR_ARCHIVE_SOURCE_URL` and `LOR_ARCHIVE_TARGET_URL`: 1 file, 27/27 tests passed (Node emitted its `NO_COLOR`/`FORCE_COLOR` conflict warning in the parent runner while child CLI stderr checks stayed strict).
- `pnpm typecheck`: passed cleanly.
- `pnpm test`: 42/42 files, 388/388 unit tests passed.
- `git diff --check main...c0d7f130ddc7c2f62de68a7fc282190caed699ff` and `atelier check`: both passed.
- Additional live CLI probes against `archive_test` in a temporary directory:
  - Clean export via `/proc/<pid>/fd/<fd>` produced mode `0700`, no `/proc` strings in `config`, and passed `git fsck --full --strict`.
  - Moving and replacing `archive.git` (with mode `0755` and a `keep` marker) immediately before `hash-object`, `mktree`, or `update-ref` exited 1 with `page-archive: archive directory moved`, left the replacement's contents and mode untouched, and only created `refs/heads/pages` in the moved original when moved right before `update-ref` (matching the guide).
  - `rmdir` + recreate before `init`, existing dangling symlink at `--out`, and replacing with a symlink to another directory on failed `init` all exited 1 and left the replacement/target untouched.

What I did not check: production builds (`vite build`), non-Linux platforms (where `repo` falls back to `destination`), browser/UI flows, or live databases (all outside scope).

Every Done when line holds. One low-severity edge case is noted below.

## Finding 1: Useful: normalize trailing slashes before `open` and `lstat` in `exportArchive`

Recommendation: defer

In `scripts/page-archive.ts` (`exportArchive`), `destination` is passed verbatim to `mkdir`, `open(..., O_DIRECTORY | O_NOFOLLOW)`, and `lstat(destination)`. On Linux/POSIX, a trailing slash on the path (for example `--out /path/to/archive.git/`) forces symlink resolution on the final path component for both `open(..., O_NOFOLLOW)` and `lstat`. Reproduced live: moving `archive.git` to `moved.git` and replacing `archive.git` with a symlink to `moved.git` before `commit-tree` fails with `page-archive: archive directory moved` when `--out` has no trailing slash, but exits `0` and reports a revision when `--out` ends with `/`. Replacements by a different directory or symlink to another directory are still caught and untouched. Normalizing `const target = path.resolve(destination)` (matching `git()`) strips trailing slashes and closes the symlink-to-moved edge case.
