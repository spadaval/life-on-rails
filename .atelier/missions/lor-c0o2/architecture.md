# Integration notes at b95d357b

## First end-to-end check

Use synthetic intervals on one local day. A place fills 09:00 to 10:00, a manual timer occupies 09:25 to 09:35, and the lane after 10:00 is empty. An agent has evidence for 09:10 to 09:20 and 10:10 to 10:20. Exercise the CLI against the verification server and read the day back. The new project has twenty minutes, the timer keeps its ten, and the remaining place fragments earn nothing. An attempt to cover the timer must leave it untouched. Repeat after new phone evidence and after an owner excludes the first ten minutes. Verify undo against both unchanged and intervening writes. Keep this fixture available for Time and goal history.

## Code boundaries

- The nightly systemd runner starts a T3 thread with the live agent page. Editing the seed alone leaves the running instructions unchanged. Document a version-checked merge of live page changes at deployment. Use the test server and test page for the fixture.
- The CLI uses src/server/api/v1.ts. src/server/attribution/blocks.ts owns the transaction, src/server/attribution/fill.ts supplies lockBlocks and syncFill, and intervals.ts supplies normalize and subtractSpans. Broad recategorization can close a timer. Protect historical work inside the transaction even when input was correct at read time.
- The current seven-day headline starts six local calendar days back and ends now. Use hoursByIntent for the union of descendant times within each window. Label any completed calendar week explicitly. A project can contribute to two goals, so adding goal totals can count minutes twice.
- The app and launcher share homecore. Changes to device home also reach the two readers, PanelBuild, fixtures and the launcher lab. Keep readers compatible with absent fields. Verify the same action from both Today and My Day.
- tests/db/globalSetup.ts applies migrations once per database run. tests/db/setup.ts truncates tables. Run one database or screen suite at a time. The base passed 279 pure tests, 183 database tests and pnpm typecheck on December 12. The main checkout had generated routes.
