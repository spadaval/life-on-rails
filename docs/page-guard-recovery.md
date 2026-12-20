# When a damaged page guard blocks a save

A note can open even though its next save refuses with `page-guard-damaged`.
An installed journal or topic trigger still runs on every page write. If a
damaged restore omitted that trigger's `control` or `member` table, PostgreSQL
cannot check ownership, including for an ordinary note or the other healthy
writer. The transaction rolls back. Neither a new version nor a publication
receipt acknowledges that edit.

Notes says the edit was not saved and retains the latest mounted text,
including typing after the request started. Keep that editor open and copy
the text to a separate private file before reloading, closing the tab or
changing installations. An unsaved browser buffer is **not in a backup**.
Keep the slug, base version and any original uncertain request/operation ID
with the text. Never put private drafts in a public issue or command argument.

This refusal is different from missing writer settings or a disconnected
vault. With intact SQL ownership, those outages can leave ordinary notes and
the other writer editable. Reconnecting a path cannot recreate missing SQL
ownership. The application does not infer membership from files, disable
triggers, repair guards, or install metadata. Unrelated missing tables and
unexpected application errors retain their original error contract; this
message requires PostgreSQL to identify the installed guard and its missing
control/member relation.

## Verify recovery before replacing anything

1. Stop writers and external editors for the affected installation. Preserve
   the damaged database, vault including `.git`, saved draft files and all
   existing backups. A new capture of the damaged installation must refuse;
   it cannot substitute for the last complete matching set. Do not drop,
   disable or change a trigger to get an unrelated save through.
2. Choose a complete matching backup from before the metadata loss. Follow
   [offline page recovery](page-backup.md#offline-commands). With the release's
   Node 22 runtime and installed dependencies, run:

   ```sh
   node scripts/page-backup.mjs verify --source "$SET"
   node scripts/page-backup.mjs restore --source "$SET" \
     --database-url "$COPY_DB" --repository "$COPY_VAULT" \
     --confirmation 'restore page backup into this empty database and new vault'
   node scripts/page-backup.mjs validate --source "$SET" \
     --database-url "$COPY_DB" --repository "$COPY_VAULT"
   ```

   Use a separately provisioned local Unix-socket database with every user
   table empty, including migration metadata, and an absent vault at a new
   canonical path. Both locations must differ from the captured source.
   Never empty an existing installation to satisfy this precondition. The
   commands do not create databases. Keep the backup and recovered files
   private, and preserve failed attempts for inspection.
3. Validate **before** opening a writer or serving the copy. Check both
   groups' active/inactive state, installation identities, membership,
   histories, SQL projections, refs, receipts, sessions, draft/recovery bytes
   and unrelated SQL. Restore rebinds only the verified copy's locations;
   it does not restore or modify the damaged source. A validation refusal
   blocks further use of that copy.
4. Inspect each group's file status. Resolve pending file installation only
   through its explicit operator command and observed fingerprint. Preserve
   every draft. Reconcile active writers and retry an uncertain publication
   with its **identical** request and operation ID. `already-published`
   identifies the accepted version. It does not authorize publishing the
   same edit again with a new ID. Inactive groups remain SQL-owned; do not
   reactivate them. See [topic recovery](installed-topic-writer.md#drafts-sessions-and-recovery)
   and [journal recovery](dated-writer.md#private-backup-and-isolated-restore).
5. Run jobs-off readers against the copy with its explicit restored settings.
   Open an ordinary note and a page in each active group. Compare each
   retained draft's original base and history against the recovered versions.
   A backup can predate other accepted edits. Resolve that difference before
   applying the draft; never substitute a current base number blindly.
   Save the retained ordinary text and a healthy writer's text, then verify
   their exact bodies and one new history entry. For the installed writer,
   retry the same request/ID to confirm its receipt without another version.
   An ordinary SQL note has no publication receipt: retrying its old base
   refuses as stale rather than creating another version.

These steps prove a copy. They neither authorize a live replacement nor start
the service. Keep the damaged source and retained buffers until a separately
authorized replacement and its reads/writes are verified. Restore validation
describes the captured state, so it correctly stops matching after deliberate
new saves on the recovered copy.

## Disposable regression exercise

Use only the three assigned `wiki_catalog_*_test` databases on an exclusive
Unix socket and a private temporary HOME. Set `LOR_ENV_FILE=/dev/null`,
`LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1` and the explicit source, recovery and
backup URLs required by the test configs. Do not load the host env file.
Run these checks serially with installed Node/PostgreSQL binaries:

```sh
node node_modules/vitest/vitest.mjs run --config vitest.installed-page-serving.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.page-backup.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.page-archive.config.ts
node --import tsx tests/page-guard/notes.playwright.ts
```

The serving cases independently drop each installed group's control and
member table with all eight triggers enabled. Raw SQL still gets `42P01`;
Notes, ordinary creates and digest writes return a sanitized refusal and
leave all page/history rows unchanged. The existing missing-setting and
marker-outage cases continue to prove successful healthy saves.

The four backup cases capture both groups with receipts, damage one table,
retain ordinary and healthy-writer drafts, and restore into a different
database and vault with the source vault unavailable and new source SQL
connections forbidden. They validate unchanged history and identities,
recover both receipts, and save each retained text once. The fixture preserves
the pre-existing migration journal, sequence and public/Drizzle schema.

The opt-in Playwright check starts Vite on `127.0.0.1:3997` using a fresh
private HOME, cache and Chrome profile for each case. It refuses off-origin
browser requests and never builds or starts jobs. It holds a real refusal
response, types newer text, releases the response, then verifies the same
mounted CodeMirror survives focus, manual retry and refused navigation.
All page/history rows stay unchanged. It closes its browser/server and
cleans only the checked synthetic fixture. The final production build and
browser acceptance remain separate from this development-server check.
