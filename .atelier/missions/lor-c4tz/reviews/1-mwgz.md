---
schema: atelier.review
schema_version: 3
round: 1
commit: 65e057634f65190ee37404ba3783667cc682d498
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Afd5d7fd5-284a-4073-b31c-65713e604f2d
model: grok-4.6
verdict: changes
created_at: 2026-12-19T19:48:11.737Z
---

## Summary

Reviewed the plan of lor-c4tz at 65e057634f65190ee37404ba3783667cc682d498: `mission.md`, `decisions.md`, lor-a27b, and lor-r2pv. Checked those against the current page writer ([src/server/memory/pages.ts](../../../src/server/memory/pages.ts)), editor save path ([src/routes/notes.tsx](../../../src/routes/notes.tsx), [src/server/functions/memory.ts](../../../src/server/functions/memory.ts)), archive ([scripts/page-archive.ts](../../../scripts/page-archive.ts), [docs/page-archive.md](../../../docs/page-archive.md)), search and change feed, assistant context, and the existing UI check ([scripts/ui-check.mjs](../../../scripts/ui-check.mjs)). This is a plan review; no builds, live data, merge, or push. I formed this assessment without opening [.atelier/missions/lor-c4tz/reviews/1-cqek.md](1-cqek.md).

Complexity: high. A Git-first writer, crash recovery, rebuild, and reversal are a new contract that every existing page reader must keep, split across two items.

Value: high. The owner asked on 19 December 2026 to keep authored Markdown in Git while clients and operational records stay as they are. lor-v6f3 recovered a snapshot; this mission is the missing live-writer rehearsal.

Risk of merging it: high. Agreeing the plan as written leaves UI amend, enrollment, and the Git history layout unspecified. An implementer can pass the checklists with a writer that rewrites Git, copies live topics into a disposable repo, or treats ui-check screenshots as editor proof.

The split is right: one writer and recovery, then existing readers. Keep the archive as a snapshot tool. Close the four holes below so a saved UI edit has one Git meaning, the rehearsal stays fictional, rebuild has a format, and draft-keeping is actually proven.

## Finding 1: Important: Decide how UI amend maps to immutable Git commits
Recommendation: fix now

Success criterion 2 requires existing editing paths to make a durable, recoverable edit ([.atelier/missions/lor-c4tz/mission.md](.atelier/missions/lor-c4tz/mission.md) lines 37–40). lor-a27b exercises UI amend and must preserve previous Git commits and version gaps ([.atelier/items/lor-a27b/item.md](.atelier/items/lor-a27b/item.md) lines 32–34). Decisions publish an immutable Git commit as the commit point, then a matching database view, and tell the writer to preserve every retained row including UI amends ([.atelier/missions/lor-c4tz/decisions.md](.atelier/missions/lor-c4tz/decisions.md) lines 14–20 and 38–40).

The current writer folds a UI save inside ten minutes by rewriting the head `page_version` row and bumping its number. Intermediate typing is not retained. A reader holding the old number is still stale ([src/server/memory/pages.ts](../../../src/server/memory/pages.ts) lines 225–228 and 291–301; [tests/db/memory.test.ts](../../../tests/db/memory.test.ts) lines 111–121). The change feed and history both key off those retained rows ([src/server/memory/changes.ts](../../../src/server/memory/changes.ts) lines 62–68).

Git-first plus an immutable commit cannot do that without a choice the plan never makes. A new commit per keystroke-save creates extra Git objects; a rebuild that materializes each one adds versions the database never kept. Replacing the last commit rewrites history the item says to preserve and makes recovery after a published ref race. Delaying Git until the amend window closes means an acknowledged UI save is not yet in Git, so a kill after `savePageFn` returns can lose the edit the editor already treated as saved ([src/routes/notes.tsx](../../../src/routes/notes.tsx) lines 577–589; [src/server/functions/memory.ts](../../../src/server/functions/memory.ts) lines 96–101).

Record one rule in `decisions.md` and restated in lor-a27b. Either enrolled UI amend publishes a new retained version (changing current folding for the trial group), or the private ref moves to a replacement commit that still represents one retained row and recovery treats that tip as a single version, or the editor must not report saved until Git has the bytes. Prove amend, a kill during the window, rebuild, history, and the change feed against that rule. The archive already keeps the previous head inside the amend window ([docs/page-archive.md](../../../docs/page-archive.md) lines 110–114); this writer needs the same clarity.

## Finding 2: Important: Enroll a synthetic group, not every live topics page
Recommendation: fix now

Authority is fictional content in isolated databases ([.atelier/missions/lor-c4tz/mission.md](.atelier/missions/lor-c4tz/mission.md) lines 51–54). Success criterion 1 rehearses on synthetic pages ([.atelier/missions/lor-c4tz/mission.md](.atelier/missions/lor-c4tz/mission.md) lines 32–35). lor-v6f3 already used a twelve-page fictional fixture for the archive.

Decisions freeze membership by ID and slug, then “Select every existing `topics/…` page without a subject or digest flag” ([.atelier/missions/lor-c4tz/decisions.md](.atelier/missions/lor-c4tz/decisions.md) lines 42–45). lor-a27b tells the implementer to enroll that group and pin complete snapshots ([.atelier/items/lor-a27b/item.md](.atelier/items/lor-a27b/item.md) lines 27–30).

That sentence reads as a copy of live topics, including personal pages, into a disposable Git tree. A disposable database copy of serving data still fails Authority. The predicate is the right one: unbound, non-digest `topics/…` pages, plus one cross-group link and sparse history. Name a synthetic fixture that satisfies it, freeze those IDs and slugs, and keep live topics out of the rehearsal repo.

## Finding 3: Important: Specify the Git tree and history metadata for rebuild
Recommendation: fix now

Rebuild from published Git objects into a clean test copy, including CRLF, Unicode, provenance, six-digit timestamps, and version gaps, is a Done-when line of lor-a27b ([.atelier/items/lor-a27b/item.md](.atelier/items/lor-a27b/item.md) lines 39–42). Decisions require one Markdown path per slug and metadata sufficient to reconstruct every retained row, and they reject the archive’s `git-import` apply as a sequence of writer operations ([.atelier/missions/lor-c4tz/decisions.md](.atelier/missions/lor-c4tz/decisions.md) lines 38–40 and 61–64).

The archive already defines `pages/<slug>.md` plus `lor-page-archive-1` with IDs, via, `source_ref`, notes, microsecond timestamps, digest flags, subjects, and head checksums ([scripts/page-archive.ts](../../../scripts/page-archive.ts) lines 22–38 and 50–55). `Via` in the live writer is only `"ui" | "agent" | "seed"` ([src/server/memory/pages.ts](../../../src/server/memory/pages.ts) line 14); archive writes `git-import` outside that type. The plan names neither a new format nor a compatible extension, so two rebuilds can both “compare all fields” against different trees.

Add `architecture.md`, or a contract section in `decisions.md`, that states: blob paths, what is in Markdown versus metadata, how sparse versions and UI-amend gaps are stored, how `via` / `source_ref` / `note` / `created_at` round-trip without a production schema change, and that this is not `pages:archive apply`. Mark unverified layout choices as assumptions. lor-a27b then compares against that contract.

## Finding 4: Important: Name a focused editor trial; ui-check does not prove a refused save
Recommendation: fix now

Success criterion 2 requires a refused edit to keep the draft ([.atelier/missions/lor-c4tz/mission.md](.atelier/missions/lor-c4tz/mission.md) lines 37–38). lor-r2pv asks for a real UI save, stale-base conflict, and “the editor keeps the exact draft on a failed write”, then “Use the repository’s browser checks for actual editor behavior on synthetic data” ([.atelier/items/lor-r2pv/item.md](.atelier/items/lor-r2pv/item.md) Ready-for-review bullets 2 and 4).

[scripts/ui-check.mjs](../../../scripts/ui-check.mjs) `notes()` is a layout and navigation pass. `search()` saves a new `notes/stargazing-on-friday` page, which the enrollment rule would leave on the old writer, and it never fails a write or asserts the textarea after a conflict (lines 319–379). The file-capture browser trial is a different form ([tests/notebook-capture.browser.mjs](../../../tests/notebook-capture.browser.mjs)).

The live editor already keeps `current.current` on error and merges on a stale-base message ([src/routes/notes.tsx](../../../src/routes/notes.tsx) lines 577–614). That is the path to prove. Name a focused browser or driver check against the isolated writer: UI save of an enrolled topic, dropped reply, stale base, exact draft still in the textarea, reread after conflict, no automatic append retry. API tests can cover CLI and agent. Do not treat `ui-check` as that proof.

## Finding 5: Useful: Name the focused suites in the success criteria
Recommendation: defer

lor-v6f3 named `pnpm typecheck` and the page-archive suites. This mission’s success criteria say “real Git and a test database” without a command. lor-a27b and lor-r2pv already list typecheck and repository checks. Add the rehearsal command and focused test paths to Success criteria so close-out is the same check the items run.

## Finding 6: Useful: Keep the ownership table out of application migrations
Recommendation: defer

Decisions install a test-only control table in the rehearsal database ([.atelier/missions/lor-c4tz/decisions.md](.atelier/missions/lor-c4tz/decisions.md) lines 55–56). lor-a27b forbids a schema migration ([.atelier/items/lor-a27b/item.md](.atelier/items/lor-a27b/item.md) Scope). Say the rehearsal creates that table on the isolated database and `drizzle/` on main stays unchanged.
