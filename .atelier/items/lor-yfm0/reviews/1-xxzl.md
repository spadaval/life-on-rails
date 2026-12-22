---
schema: atelier.review
schema_version: 3
round: 1
commit: 1b659d61f03da5324d2bf6a34e452eb0ddf174fb
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A36418aba-cdb9-4754-8d9f-7a9774b5ccd6
model: null
verdict: approve
created_at: 2026-12-22T13:59:05.048Z
---

## Summary

Reviewed `main...1b659d61f03d` across `src/routes/index.tsx` and `scripts/ui-check.mjs` against the goal and both Done when criteria.

- **Complexity:** low — localized state and callback updates in `src/routes/index.tsx` plus targeted browser assertions in `scripts/ui-check.mjs`, with no new moving parts.
- **Value:** medium — fixes missing send/error feedback on Today's Ask box (and the same notice-clearing bug on Reset visibility), a path in current use.
- **Risk of merging it:** low — UI-only feedback change with no schema, server-contract, or persistence impact; any defect would be immediately visible and cheap to revert.

The value outweighs the small size and low risk. Both Done when items hold: `act` now owns the Ask notice (`where: "ask"`) for both success and error paths, renders it beside the Ask form, clears it on typing (`clearAsk`), dismissal, navigation, or another page action (`endOffer`), preserves unrelated page Undo offers while typing in Ask, keeps the draft editable on failure, and uses object identity on `draft` so a late completion does not erase a newly typed message even with identical text.

### Checks run

- Source parity: confirmed `2c4ecb82..1b659d61` changes only `scripts/ui-check.mjs` and `.atelier/items/lor-yfm0/item.md` (`src/` unchanged), `6759868e..1b659d61` changes only `item.md`, and the compiled bundle matches `src/routes/index.tsx`.
- `pnpm typecheck` (`tsc --noEmit`) and `pnpm test` (55 files, 483 tests): passed.
- Isolated compiled-screen verification (sandboxed loopback server, disposable PG18 with 22 migrations, fictional assistant receiver):
  - `verify.mjs screen /` and `verify.mjs screen today` passed (113 `ok:` checks, no browser or asset errors).
  - Real-handler browser checks passed at 1280px and 390px viewports (10 sends, 8 observations, 2 refusals, 2 delayed identical-retype checks, 2 visibility resets, 0 app errors, 0 external requests).
  - Inspected desktop and mobile screenshots confirming both success and error notices appear directly above the Ask box with no overflow.

No findings.
