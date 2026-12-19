---
schema: atelier.review
schema_version: 3
round: 1
commit: 86d2860495034c1ecdd196bad49fbfde19954af4
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Aacbab51b-6146-44ca-9867-431318ba1707
model: null
verdict: changes
created_at: 2026-12-19T17:48:19.579Z
---

## Summary

Reviewed the mission plan as pinned at `86d2860495034c1ecdd196bad49fbfde19954af4` (`.atelier/missions/lor-v6f3/mission.md`, `.atelier/missions/lor-v6f3/decisions.md`, and `.atelier/items/lor-tcsv/item.md`) against the repository's PostgreSQL schema (`src/db/schema.ts`, `drizzle/0001_amazing_the_fury.sql`), migrations and seeding (`src/db/migrate.ts`, `src/db/seed.ts`), DB client and test harness (`src/db/client.ts`, `scripts/install-postgres.sh`, `vitest.db.config.ts`, `tests/db/globalSetup.ts`, `tests/db/setup.ts`), page write semantics (`src/server/memory/pages.ts`, `src/shared/wiki.ts`), and page consumers (`src/server/api/v1.ts`, `src/server/functions/today.ts`, `src/server/review.ts`, `src/server/trmnl/device.ts`, `src/server/device.ts`, `src/server/memory/context.ts`, `src/server/graph.ts`). I did **not** open or read the other round-1 reviewer's file before writing this assessment and issuing my verdict.

- **Complexity:** high — introduces a new offline Git/PostgreSQL archive format, sidecar contract, read-only snapshot exporter, exact comparator, two-mode recovery/delta-return flow, isolation guards, and multi-database integration harness inside a single item.
- **Value:** high — the owner's outcome (keeping authored knowledge in ordinary Git Markdown without losing history, links, subject references, or rollback safety) directly requires proving a lossless, reversible transfer path before moving any live writer.
- **Risk of merging it:** medium — the plan stays offline on disposable local copies and keeps live readers/writers untouched, but three unresolved contracts (page-group export boundary, full-restore vs. delta-return semantics, and PostgreSQL test/isolation mechanics) would let an implementation pass its own checks while hiding real recovery or cutover failures.

The mission direction is sound and worth building without shrinking or rejecting the outcome, but `decisions.md` and `lor-tcsv` need three fix-now contract clarifications before implementation starts.

## Finding 1: Important: Unresolved page-group boundary between exporting all pages and exporting authored pages only

Recommendation: fix now

`mission.md`, `decisions.md`, and `lor-tcsv` pull in two incompatible directions on which rows of the `page` table belong in the Git archive versus only in an inventory/accounting report:

- `mission.md` (`Why`) states the goal is to keep "authored knowledge in ordinary Markdown under Git while LoR continues to own the day and operational records", and `mission.md` (`Scope`) and `lor-tcsv` (`Ready for review` #2) say to "Include authored pages, daily and weekly records, generated summaries, instructions and capture inbox pages in the accounting" / "Account for guidance, inbox, generated summaries, daily and weekly pages and unknown groups."
- Meanwhile, `mission.md` (`Outcome`) and `decisions.md` (`What has to round-trip?`) say "read each current page as Markdown", "recover every retained version", and "Keep a plain Markdown file per current slug" — implying every row in `page` is exported and round-tripped.

In the codebase, all six groups live in the same `page` table: authored pages (`people/*`, `projects/*`, `topics/*`, `notes/*`, `me`), seeded guidance and capture (`agent`, `messaging-rules`, `inbox` in `src/db/seed.ts:12-17`), generated briefs (`briefs/<date>` in `src/server/trmnl/device.ts:156` and `src/server/functions/today.ts:77`), daily and weekly pages (`days/<date>` in `src/server/api/v1.ts:129`; `weeks/<iso-week>` in `src/server/review.ts:608-617`), and arbitrary unknown prefixes. Leaving this fork open in `decisions.md` leaves `export`, `compare`, and `recover` ambiguous: an implementer could either export all rows and classify each group in the manifest, or filter out non-authored groups and silently diverge on what `compare` checks, what `recover` restores, how unknown slug prefixes are handled, and how `mission.md` (`Authority`)'s rule against activating an assistant role from an imported file is enforced.

Decide this fork explicitly in `decisions.md` and align `mission.md` and `lor-tcsv`. Either (a) export and round-trip every row in `page` while recording each page's group classification (`authored`, `guidance`, `inbox`, `brief`, `daily`, `weekly`, `unknown`) in the archive manifest/accounting so nothing is dropped silently, or (b) specify an exact per-group export/exclude policy, the default handling for unknown groups, and how `compare` and `recover` treat excluded groups.

## Finding 2: Important: Recovery contract conflates full snapshot restore with post-export delta return and leaves seed-page, baseline, draft, and amend rules undefined

Recommendation: fix now

`mission.md` (`Success criteria` #1–#2), `decisions.md`, and `lor-tcsv` (`Ready for review` #3) combine two distinct database-write operations — restoring a full retained-history snapshot into a separate test copy, and returning a later committed Markdown edit on top of an already-restored copy — without specifying how either handles real LoR state:

1. **Seeded rows on freshly migrated targets:** `runMigrations()` (`src/db/migrate.ts:13-21`) always invokes `ensureSeed()` (`src/db/seed.ts:50-58`), which inserts `agent`, `me`, `messaging-rules`, and `inbox` into `page` and `page_version` with fresh random `uuidv7()` IDs. The plan does not state whether full snapshot recovery requires empty `page`/`page_version` tables, replaces untouched default seed rows, or refuses any pre-existing rows — nor how full restore is distinguished from delta return on a database that already holds the baseline snapshot.
2. **Baseline identification vs. rejecting mismatched metadata:** `decisions.md` states "Do not duplicate a current body as a second editable source" and "Keep the initial commit available as the trusted baseline", while `lor-tcsv` #3 requires rejecting "corrupt or mismatched metadata." After an ordinary post-export Markdown edit is committed (`C2`) without modifying the sidecar, the `.md` body intentionally differs from the exported head recorded at `C1`. Without defining how `C1` is pinned or supplied (e.g., an immutable ref/tag written at export time or an explicit `--baseline <rev>`) and how `C1` integrity is checked separately from `C1 → C2` Markdown diffs, the contract cannot cleanly distinguish a legitimate later edit from a corrupted or tampered archive.
3. **Post-export structural edits and returned-version provenance:** The plan covers editing an existing exported `.md` body, but does not state whether adding, deleting, or renaming `.md` files (or modifying sidecar files) between `C1` and `C2` is supported or rejected. It also leaves returned-version provenance (`via`, `source_ref`, `note`, `created_at`) unspecified — which risks a real history-loss bug if the implementation calls `updatePage()` (`src/server/memory/pages.ts:294-298`) with `via: "ui"` and no `note` within `AMEND_WINDOW_MS` (10 minutes), because `updatePage()` overwrites and renumbers the head `page_version` row instead of appending a new version and retaining prior history.
4. **Conflicting draft semantics:** `decisions.md` says "Read an immutable commit for comparison. A draft in a working directory does not count as a saved change", while `lor-tcsv` #3 says "without partial edits or silently discarding a draft." It is ambiguous whether dirty working-tree/index edits in the target Git repository must simply be left untouched on disk while reading the committed revision, or must also be detected and rejected/reported so an operator's unsaved draft is not silently omitted from recovery.

Define both recovery modes and their preconditions explicitly in `decisions.md` and `lor-tcsv`: separate full-snapshot restore (including exact handling of `ensureSeed` rows) from post-export delta return; specify how the baseline commit is pinned/passed and how `C1` verification separates valid `C2` Markdown edits from sidecar corruption or unsupported adds/deletes/renames; define the returned `page_version` provenance and require an append-only new version that cannot trigger the 10-minute UI amend path; and clarify whether uncommitted working-tree edits are rejected by default or reported while left untouched on disk.

## Finding 3: Important: Read-only source, separate recovery database, and positive isolation guard do not account for the repo's PostgreSQL setup

Recommendation: fix now

`mission.md` (`Success criteria` #1, `Authority`) and `lor-tcsv` (`Ready for review` #1, `Scope`) require running the real commands against disposable PostgreSQL with "an explicit read-only source and a separate recovery database with a positive isolation guard" and "No ... database schema migration." Against the current repository, three concrete details are unaddressed:

1. **Single test database and `NOCREATEDB` role:** `scripts/install-postgres.sh:7-9` creates a non-superuser role (`$USER`, without `CREATEDB`) and only two databases (`life_on_rails` and `life_on_rails_test`), and `vitest.db.config.ts:11-25` / `tests/db/setup.ts:12-18` wire only a single `LOR_TEST_DATABASE_URL` whose `public` schema is truncated before each test. The plan does not say how automated tests provision two separate disposable databases (for example, starting an isolated temporary cluster with `/usr/lib/postgresql/*/bin/initdb` + `pg_ctl`, or requiring a second test DB URL).
2. **Read-only enforcement and `src/db/client.ts` traps:** No read-only PostgreSQL role is provisioned by `scripts/install-postgres.sh` (and creating one needs `sudo -u postgres`, outside mission authority). Meanwhile `src/db/client.ts:13-19,34` eagerly binds `export const sql = connect(env.DATABASE_URL)` at import time (defaulting to `life_on_rails`) and drops URL `port` and query parameters (such as `options=-c default_transaction_read_only=on`) in `parseDatabaseUrl()`. The plan does not clarify whether "only a read-only connection can supply an export" is enforced via connection/transaction read-only mode (`default_transaction_read_only=on` + `REPEATABLE READ READ ONLY`, without importing the default `sql` singleton) or via a distinct read-only database role.
3. **Undefined positive isolation guard without schema changes:** `tests/db/globalSetup.ts:5` only checks `/test/.test(url)`. Because `lor-tcsv` forbids schema migrations, the plan should state what positive isolation signal makes a database eligible for recovery (beyond merely rejecting `life_on_rails` / `DATABASE_URL`) so the guard is unambiguous and testable.

Specify in `decisions.md` and `lor-tcsv` how the integration test provisions isolated source and recovery PostgreSQL databases (a temporary local `initdb` cluster also lets tests verify a real read-only role and arbitrary socket/port without touching `life_on_rails_test`), require the offline tool to avoid importing `src/db/client.ts`'s default `sql` pool and to enforce `REPEATABLE READ READ ONLY` (supporting port/options if reusing `parseDatabaseUrl`), and define the exact positive isolation guard contract that requires no schema migration.

## Finding 4: Useful: Specify both DB-snapshot concurrency and unmappable Postgres slugs

Recommendation: defer

Two real edge cases in the current schema and concurrency requirements are easy to miss under the current wording:

1. **Unmappable slugs permitted by Postgres:** `drizzle/0001_amazing_the_fury.sql:34` and `src/server/memory/pages.ts:12` enforce `^[a-z0-9][a-z0-9/-]*$`, which accepts trailing slashes (`foo/`) and consecutive slashes (`foo//bar`). Mapping `<slug>.md` naively turns `foo/` into a hidden dotfile (`foo/.md`) and `foo//bar` into an invalid Git tree path (`foo//bar.md`). `lor-tcsv` #3 requires rejecting bad paths on recovery, but export also needs an explicit rule (e.g., reject unmappable DB slugs cleanly before writing) so the round-trip contract cannot break on legal Postgres rows.
2. **Two kinds of concurrent edits:** `mission.md` requires a "consistent local snapshot" and "no unrelated working tree or index changes, even during a concurrent edit", while `lor-tcsv` #4 says "Exercise a dirty index, concurrent change and interrupted export." Without naming both, an implementer can test only a concurrent Git working-tree edit and skip a concurrent PostgreSQL write between reading `page` and `page_version` (which requires `REPEATABLE READ` snapshot isolation to prevent head/version skew), or vice versa. Also note that `updatePage()` (`src/server/memory/pages.ts:296-303`) calls `clockNow()` twice, so `page.updated_at` and the head `page_version.created_at` must be stored and compared independently.

Call out both concurrent DB mutation during export and concurrent working-tree edits in `lor-tcsv` #4, and require export (as well as import) to validate slug-to-path mappability against empty/trailing slash segments.

## Finding 5: Useful: Split `lor-tcsv` along the enabler/export vs. recovery/docs seam and align field names with `mission.md`

Recommendation: defer

`mission.md` (`Scope`) notes "A synthetic fixture is the enabler", yet the entire mission — fixture and disposable multi-DB harness, archive format, read-only export, exact comparator, full-history recovery, post-export Git-edit return, fault/concurrency/interruption injection, and consumer inventory plus rollback/cutover documentation — is packed into one item (`lor-tcsv`) with five dense compound criteria. That makes the resulting diff likely too large to review cleanly in one pass. Additionally, `lor-tcsv` #2 lists "references, labels, wiki links" without naming `in_digest` explicitly (which `mission.md` lists as "digest flags") and uses "labels" even though `page` has no `labels` column (`title` and `[[slug|label]]` wiki link labels in `src/shared/wiki.ts:5` are what exist), and omits an explicit check that source `page`/`page_version` rows remain unchanged (named in `mission.md` `Success criteria` #1).

Consider splitting `lor-tcsv` into two sequential items — (1) synthetic fixture, disposable DB/Git harness, read-only export, exact comparison, and export-isolation tests; (2) full recovery, post-export edit return, conflict/corruption/missing-subject rejection, and operating documentation — and align `lor-tcsv` #2 with `mission.md` by naming `in_digest`, `title`, `[[slug|label]]` wiki links, and source-page immutability explicitly.
