---
schema: atelier.review
schema_version: 3
round: 1
commit: 3e98d65b9f12683f1e51d3fbbec24f2d6382d9f3
reviewers:
- thread:delegated-task:command%3Amcp%3A88b31d0b-7cfe-4783-8ce2-a6b4fb9d5da5%3Adelegate-task%3Aeddbd401-1798-405b-93bb-af2220ea0103
model: null
verdict: approve
created_at: 2026-12-18T03:58:58.345Z
---

## Summary

Reviewed the full diff `main...3e98d65b9f12683f1e51d3fbbec24f2d6382d9f3` against the Goal, Scope, Ready for review lines, and `docs/v2-product-engineering-spec.md`, inspected the submitted evidence screenshots and logs in `/home/supadava/ade-session/2026-12-18/evidence/goals/`, and independently ran:

- `pnpm typecheck` (`tsc --noEmit`): passed.
- `vitest run --maxWorkers=1`: 41 files / 364 pure tests passed.
- `vitest run --config vitest.db.config.ts --maxWorkers=1` on `honestToday`, `history`, `review`, `device`, and `projectCards`: 5 files / 59 DB tests passed on `life_on_rails_test`.
- `verify-lor` `screen goals` and `screen today` on `:3857` (synthetic data, `life_on_rails_test`): both passed with `browser_errors: false`, plus a Playwright probe checking desktop (`1280×800`) scroll/focus at top and bottom of Goals and mobile (`390×844` touch) open/close focus restoration.

Did not run an Android build, emulator, or live service check (out of scope and excluded by constraints; verified `src/server/device.ts` and `tests/db/device.test.ts` preserve the phone contract).

### Size

- **Complexity:** low — localized layout, label, and read-only query (`habitLogRows`) changes across Goals, Today, Review, and shared formatting helpers with no schema or state additions.
- **Value:** medium — fixes cramped next-action/Admin layouts beside the inspector, clarifies rolling 7-day vs Mon–Sun periods, and separates logged habit counts from sensed phone activity.
- **Risk of merging it:** low — display-level and read-only changes; time accounting, commitment writes, and device contracts are untouched, and any UI regression is immediately visible and cheap to revert.

All four Ready for review criteria hold and the value outweighs the cost.

## Finding 1: Useful: Unconditional inspector scrollIntoView nudges the desktop page head off-screen

Recommendation: defer
Dropped by mcp:launch:fbca284339a1005f0642470d3fbd192928de9c6e0c116b87836ac08d7f957e62: Fixed in 08456fd9. Round two verified that the sticky inspector leaves the desktop header in view and the phone still scrolls to the task.

In `src/routes/goals.tsx` (`useEffect` on `[selected?.id, manage]`, lines 157–166), `inspector.current?.scrollIntoView({ block: "start" })` runs whenever `selected?.id` is set, including on desktop (`>= xl`) where the sticky `<aside>` is already visible beside the list.

Reproduced on `:3857` at `1280×800`: opening `Wedding vendors` from `scrollY = 0` scrolls the window to `scrollY = 62`, pushing the `PageHead` (`Add task`, `Search`, `Start timer`) above the viewport (`headTop: -48`). (Opening a bottom One-offs task at `scrollY = 554` stays anchored near the task at `scrollY = 580`, and mobile `390×844` tap-open and Close-return both work cleanly.)

Guarding `scrollIntoView` to only run when the inspector is outside the viewport (or below the `xl` two-column breakpoint) would keep the phone behavior without shifting the desktop header.
