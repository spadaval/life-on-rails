---
schema: atelier.review
schema_version: 3
round: 1
commit: 2763c8ba2a2e92e9c3c45531d03b53312bb841f1
reviewers:
- thread:delegated-task:command%3Amcp%3Ad2510eb2-480c-4d95-b572-8e4a837bde9d%3Adelegate-task%3A1a66f2ce-2f8c-4e9b-9076-412b5e13dcd8
model: null
verdict: approve
created_at: 2026-12-26T14:42:47.700Z
---

## Summary

- **Complexity:** low; edits one section of `skill/SKILL.md` with no code or new moving parts.
- **Value:** high; every agent reads `skill/SKILL.md` to know where to leave follow-up cards once cards move to Atelier Server.
- **Risk of merging it:** low; a short documentation change that is cheap to revert, and the lead holds the merge until the cutover.

Checked the diff (`git diff main...2763c8ba2a2e92e9c3c45531d03b53312bb841f1`), which touches only `skill/SKILL.md` and `.atelier/items/lor-pvb8/item.md`. Every `lor card` route, CLI handler, test and `LOR_CARDS_READ_ONLY` setting is untouched.

Checked every claim in the updated "Leaving a card when you finish" section against the installed `atelier` and `atelier-server` 0.13.0 using a throwaway server on a temporary loopback port with its own config, data, state and token file, stopped and deleted afterwards:

- Verified `atelier card --help` matches every command and flag in the section (`add` with `--kind`, `--subject`, `--body`, `--link`, `--project`; `list --replied`; `settle <id>`; `--json`).
- Reproduced `card add` deduplication (same thread, kind, subject and body returns the existing card; changing subject, body or kind creates a second card; changing only a link returns the existing card).
- Reproduced `card list --replied` before a reply (`No cards.`, exit 0), after posting a reply (open, not delivered), after marking delivery (settled, delivered), and from a second thread id (returns replies across threads).
- Reproduced `card settle <id>` idempotently, `card add` outside a Git checkout failing without `--project` (exit 2) and succeeding with it, and `--json` output alongside the default text format (id at the end of each card's first line, reply on the line below).
- Searched the repository (`skill/`, `runner/`, `src/db/pages/`, `seeds/`, `AGENTS.md`, `README.md`, `docs/`, `.claude/skills/verify-lor/`) for any other agent-facing instructions for writing a card. Found none outside `.atelier/`; LoR's own CLI help, spec, verify API reference and `AGENTS.md` token note are left for `lor-scul` as scoped.
- Ran `tsc --noEmit` and `vitest run` sequentially in the review worktree: typecheck passed and all 53 test files (516 tests) passed.

Could not check T3 Code's sidebar rendering or reply delivery end to end, because no T3 instance was connected to the throwaway server. The report states that limit clearly and flags trying one real reply during the cutover.

No findings.
