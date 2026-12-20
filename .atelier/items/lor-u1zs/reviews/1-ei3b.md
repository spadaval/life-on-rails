---
schema: atelier.review
schema_version: 3
round: 1
commit: 97885009ae8fe190fd4888ea98c9917d9a751627
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A276c58fe-6204-49c7-9be9-bdd9fed9652f
model: null
verdict: approve
created_at: 2026-12-20T04:16:55.359Z
---

## Summary

Reviewed the full diff `main...97885009ae8fe190fd4888ea98c9917d9a751627` (21 files, +895/-81: `src/server/memory/{client,notes}.ts`, `src/server/functions/memory.ts`, `src/routes/notes.tsx`, `src/components/NoteEditor.tsx`, `src/shared/merge.ts`, `scripts/{mixed-page-trial,mixed-vite.config}.ts`, `docs/mixed-page-writer.md`, `tests/mixed-page-writer/*`, `tests/shared/merge.test.ts`, `package.json`, `vitest.mixed-page-recovery.config.ts`, `.atelier/items/lor-u1zs/item.md`) against the `lor-u1zs` brief, `lor-kpru` `decisions.md`, and surrounding server/publisher code (`src/server/memory/{pages,datedServing}.ts`, `scripts/{page-writer-core,dated-backup}.ts`).

Verified serially on the three disposable pre-migrated local PostgreSQL databases (`wiki_coord_source_test`, `wiki_coord_recovery_test`, `wiki_coord_backup_test`) with `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, and the documented environment block:
- `pnpm test:mixed-page-writer`: 3 test files, 37/37 passed (27 writer, 9 client/API/CLI, 1 unsafe-import guard)
- `pnpm test:mixed-page-recovery`: 1 test file, 1/1 passed (matched capture, checksum/missing/tamper refusal, source removal, clean isolated restore, receipt replay, topic-only reversal, stale handles, dated-only re-registration, ordinary SQL v7 edit and new date create)
- `pnpm test tests/shared/merge.test.ts --no-file-parallelism`: 1 test file, 12/12 passed (including 3 `mergeDraft` cases covering undo/later typing after lost reply, conflict on deliberate undo against another writer's newer head, and clean refresh/merge)
- `pnpm typecheck` and `git diff --check main...97885009ae8fe190fd4888ea98c9917d9a751627`: passed
- Confirmed no trial or mixed Vite modules are imported by `src/`, `vite.config.ts`, or normal serving boot.

Reviewed the supplied synthetic browser and separate production-build evidence (`browser/release.json` and `production/web-results.txt`):
- `browser/release.json`: `result: "PASS"`, 31/31 evidence entries passing, 0 problems, 0 badAssets, 0 external requests — covering mounted topic/journal editor retention across focus (`getNotesFn` + `pageHeadFn`) and refusal, all outage combinations, navigation blocking, no stale remount via Graph/other slug/version/fresh visit, exact retry bytes and single version advance (outside and inside the amend window), draft replacement after refusal (`superseded: false`), and undo after lost reply (`undoAfterLost: true`, 2 saves) across topic, journal, and ordinary SQL editors.
- `production/web-results.txt`: dated-only serving, settings-lost/restarted, production-real (12 checks, 0 errors), conflict merge (2 checks, 0 errors), partial/bad-root/unconfigured scoped fallback (6 checks, 0 errors), scheduled backup (34 tables, 14 file/control entries) and sourceless restore all passed.

Checked each required area in code and tests:
1. **First read after two pending saves:** `tests/mixed-page-writer/clients.test.ts` leaves both groups at pending v5 in Git (both publication orders), verifies SQL lag via raw observer SQL (v4), and makes `getNotes` the first gated call, asserting both heads at v5 in the same response without preflight repair.
2. **Views during an outage:** `src/server/memory/notes.ts` degrades mixed reads only through `notesReadScope(db)` on `Refused("topic-writer-unavailable")`, trying `(topics=true, dated=false)`, `(topics=false, dated=true)`, then `(topics=false, dated=false)` in fresh transactions; filters list, selected view, history, diff, backlinks, graph layout, and missing links; propagates unknown errors; and preserves standalone topic refusal and dated-only fallback. `src/routes/notes.tsx` and `src/components/NoteEditor.tsx` render distinct topic/dated banners, exclude unavailable slugs from "not written yet" link states/autocomplete/follow, and filter cached search snippets against `data.pages`.
3. **Editor retention:** `PagesView` retains only a currently mounted head editor for the same unavailable slug while clearing `history`, `backlinks`, `missing`, `authors`, and `diff` (and `NoteEditor` clears author decorations via `hideAuthors`). Navigating to Graph (unmounts `PagesView`), a numbered version, another slug, or a fresh visit clears `editor.current` and prevents stale remounts.
4. **Lost replies & undo while saving:** `saveNote` passes `operationId` only when `selectedPageWriter` is active, maps only an exact `already-published` receipt (with numeric `detail.version`) to `{ status: "saved" }`, and returns structured `"pending"` / `"refused"` outcomes. `LiveBody` releases `attempt.current` on a fresh refusal (so replacing the draft publishes only the replacement), preserves `attempt.current` on network failure or `"pending"` (and across retries refused during an outage), and uses `mergeDraft` so an undo or later typing after a lost reply whose bytes landed rebases cleanly on the new head while an undo against a different writer's newer head raises a conflict instead of silently overwriting.
5. **Matched restore & reversal:** `recovery-fixture.ts` and `recovery.trial.ts` verify >128 KiB heads and historical bodies, title changes, sparse versions `[1,4,5,6]` / `[1,4,5]`, CRLF, Unicode, and microsecond provenance; capture under `(190027, 1)`, `(190027, 2)`, and `SHARE` table locks; verify 6 artifacts against a separately retained `MATCHED.json` pin, reject all 7 missing files and an altered marker, delete both source repos before restoring cleanly to the third DB; replay both v5 receipts without adding versions; reverse topics only, refuse both stale topic handles, detach coordinator, re-register dated-only serving, advance the ordinary topic to v7 without touching `refs/lor/topic-pages`, preserve the dated file session/draft and SQL/draft guards, and create a new date.

### Size

- **Complexity:** medium — coordinates scoped Notes degradation, structured save-outcome / lost-reply / undo-while-saving state in `LiveBody` and `mergeDraft`, and adds client/guard/matched-recovery rehearsal suites.
- **Value:** high — completes `lor-u1zs` and `lor-kpru`'s operator verification across ordinary readers, every outage mode, browser editor retention, matched restore, and topic-only reversal.
- **Risk of merging it:** low — trial bootstrap remains isolated from serving boot and production backup scope; editor changes are covered by unit, integration, and isolated browser checks, and the one minor edge case noted below is non-destructive and self-recovering.

Value justifies the change; ready to approve.

## Finding 1: Useful: `pageHeadFn` failure after a `stale-base` refusal latches the refused request into `attempt.current`

Recommendation: defer
Taken: lor-rrlc by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2

In `src/routes/notes.tsx:640-676`, `LiveBody.write` awaits `pageHeadFn` inside the same `try` block as `savePageFn`:

```tsx
if (r.code === "stale-base") {
  // A stale retry found no receipt. Compare against the current head.
  const head = await pageHeadFn({ data: { slug: view.slug } });
  if (head.version > base.current) {
    attempt.current = null;
    mergeWith(head, input.body);
    return;
  }
}
```

If a fresh save receives a definite `{ status: "refused", code: "stale-base" }` from `savePageFn` (`attempt.current === null`) and the immediate follow-up `pageHeadFn` throws (for instance, a network blip or store outage in that window), control falls into `catch (err)` at line 670 and executes `attempt.current = input`. That latches a known-refused draft as if its save reply had been lost, temporarily blocking autosave on subsequent edits and preventing `reread()` from merging a different head until the user clicks "Try saving again" (which then receives `stale-base` again and recovers once `pageHeadFn` succeeds). No data is lost and the stale draft cannot publish, so this is safe to defer; isolating the `pageHeadFn` call from the `attempt.current = input` catch path would keep definite refusals cleanly separated from uncertain replies.
