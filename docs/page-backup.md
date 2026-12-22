# Recover a journal and installed topics from one scheduled set

`scripts/backup-postgres.sh` captures the complete database and both private
page histories. It does not start the application, reconcile a publication,
import an editor draft, or change any service. Stop readers and writers,
including external editors, before a guaranteed capture or relocation.
Unsaved editor buffers are outside the backup.

For a [contact or project note](topic-admission-backup.md#restore-a-contact-or-project-note),
use a matched `lor-page-backup-3` set. The current subject links,
the admission record and all retained versions are checked in the same
snapshot used for the dump. A pending admission blocks capture. An
interrupted ordinary edit remains recoverable.

The existing systemd service and timer keep invoking the same shell command.
It reads the selected `LOR_ENV_FILE` (the normal env file by default), with
process values taking precedence, for `DATABASE_URL` and each group's
`LOR_DATED_MODE|REPOSITORY|PREFIX` and `LOR_TOPIC_MODE|REPOSITORY|PREFIX`.
Each group with SQL ownership requires its exact recorded location and mode:
`git` when active, `off` when inactive. Topic ownership requires the journal
in the same canonical checkout with disjoint prefixes. Missing, partial,
wrong, disabled-active or stale Git settings refuse. An inactive topic
control still requires its history and backup settings. Trial ownership
always refuses, including a trial marker in the vault. With no topic control,
all three topic settings must be unset; `LOR_TOPIC_MODE=off` still refuses.
A prepared topic marker without a published ref is harmless preparation.
A published topic ref without its SQL ownership refuses. No schema or group
is inferred from settings.

With no ownership and no location settings, SQL-only runs keep the latest
success and six previous dumps. Failure never rotates successes. Dated-only
sets (`lor-*.dated`), matched sets (`lor-*.pages`), incomplete sets and earlier
SQL dumps are retained without automatic deletion. Check space and retire a
set only after verifying another independent copy.

The command locks topic `(190027,1)` then dated `(190027,2)` before page-table
access. It holds SHARE locks on pages, versions and both ownership tables.
A queued page publication runs after capture. The dump and whole-database
row inventory import the same exported SQL snapshot. The inventory hashes
ordered rows in cursor batches of 128, preserving the original hash format
without loading whole tables into Node memory; unrelated operational
writers may continue. Each Git bundle contains the ref and every journaled
candidate, even a candidate prepared before the ref moved. Verification checks
complete ancestry, baseline, SQL projection, membership, retained history,
receipts, sessions, marker identity and active guards. File capture preserves
working drafts, file state, `.draft` and `.next` recovery copies and extra files
inside the selected private directories. The same relative path rules apply
at capture and restore. Use UTF-8 filenames without backslashes or nested
`.git` entries. If capture refuses an extra draft name, keep its bytes,
choose a supported name and run the backup again. A refusal leaves earlier
sets intact. Before/after comparison refuses moving inputs. File-state JSON, synchronized digests and pending target/base
digests must agree with the recorded publication progress. File state may
name the visible ref or its direct parent while SQL is behind. A prepared
successor whose ref has not moved requires fully synchronized current files.
Stale state after a completed SQL update refuses. Visible edits and missing
working files remain drafts. Constrained recorded empty directories are
retained and recreated, including a nested directory emptied by displacement.
Ordinary editors do not take SQL locks: close them for a
guaranteed capture. A refusal keeps the prior success and private incomplete
set. Only the top-level `COMPLETE.json` qualifies a matched set; the nested
`dated/COMPLETE.json` alone is insufficient.

## Offline commands

Use the release's Node 22 runtime and installed dependencies. The operator
reads no application settings and has no default database or vault:

```sh
node scripts/page-backup.mjs verify --source "$SET"
node scripts/page-backup.mjs restore --source "$SET" \
  --database-url "$RESTORE_DB" --repository "$NEW_VAULT" \
  --confirmation 'restore page backup into this empty database and new vault'
node scripts/page-backup.mjs validate --source "$SET" \
  --database-url "$RESTORE_DB" --repository "$NEW_VAULT"
```

All paths must be absolute and canonical. Keep the backup directory 0700 and
its artifacts 0600. `verify` checks exact artifact hashes and inventory, safe
relative file paths and directory inventory, strict persisted markers and
file state, required dump schemas and inventory metadata, complete bundles
and every recoverable history candidate. It uses a temporary local vault and needs neither a database nor the source
checkout. Hashes detect corruption and mixed artifacts; they do not authenticate
an untrusted backup. Retain a separately approved copy of `COMPLETE.json`.

For a matched set, choose a different database locator (Unix socket, port
and database name together) **and** a different canonical vault path from
the captured source. Both distinctions are required by the installed topic
identity. The vault must be absent, and its existing parent must be canonical,
with no symlink alias or trailing slash. Invalid paths refuse before creating
that vault. Provision the independent local Unix-socket PostgreSQL database
yourself.

Before creating any verification files, vault or SQL objects, `restore` reads
the custom dump's database declaration with `pg_restore --schema-only
--create --file=- --use-list=/dev/null`. The empty TOC selection omits schema
objects; the database declaration is still printed. It never executes this
SQL. It compares the dump's encoding, locale provider, `LC_COLLATE`,
`LC_CTYPE`, provider locale and ICU rules with `pg_catalog.pg_database` for
the connected target. This applies to both matched and original dated sets,
without changing their manifests. A UTF8 encoding alone does not suffice:
libc `C` and `C.UTF-8` can rebuild different page and observation search
vectors. A refusal leaves the target untouched and the new vault absent.
The diagnostic deliberately omits database names, paths and dump contents.

Use PostgreSQL 18's tools. Both PG18's `LOCALE` shorthand and older explicit
`LC_COLLATE`/`LC_CTYPE` declarations are accepted. An older declaration
without `LOCALE_PROVIDER` means libc. Libc, builtin and ICU are supported,
including distinct character-classification/collation settings and ICU rules.
Names must match exactly; locale aliases are not assumed equivalent.
Missing or ambiguous metadata, unknown providers/options, escaped `E'...'`
literals and database-metadata output exceeding the 1 MiB inspection limit
refuse. Do not bypass a refusal by editing the dump or rebuilding its inventory.

The database's default `TABLESPACE` is storage metadata, so the locale check
accepts its unquoted or quoted identifier and ignores it. The restore loads
into the already provisioned database without `--create`; it neither creates
the source tablespace nor copies its location. A source database using a
named default tablespace can therefore restore into ordinary storage without
that source tablespace or directory. This support covers the database default
only. Explicit per-object tablespace placement is not remapped or guaranteed;
the existing dump and restore flags are unchanged.

### Provision a replacement database with the source locale

Inspect only a trusted, verified dump, on a private terminal. The output can
include private database names and settings; do not paste it into a report:

```sh
# Matched set; for an original dated set use "$SET/database.dump".
pg_restore --schema-only --create --file=- --use-list=/dev/null \
  "$SET/dated/database.dump"
```

Read its `CREATE DATABASE` options as data. Do not pipe this output to `psql`.
Have the local database administrator provision a new, empty database owned
by the ordinary restore role, using `TEMPLATE template0` and the same
`ENCODING`, `LOCALE_PROVIDER` and locale options. For example, for a dump
that declares UTF8, libc and `C.UTF-8`:

```sql
CREATE DATABASE recovery OWNER restore_owner TEMPLATE template0
  ENCODING 'UTF8' LOCALE_PROVIDER libc LOCALE 'C.UTF-8';
```

Use `LC_COLLATE` and `LC_CTYPE` separately when the dump does; retain
`BUILTIN_LOCALE`, or `ICU_LOCALE` and any `ICU_RULES`, for those providers.
Install the required locale/provider on the replacement host first. Never
change or clear an existing database to make it pass the restore check.

Check locale versions on the source before relocation, when available,
and on the replacement host using an ordinary connection:

```sql
SELECT pg_encoding_to_char(encoding), datlocprovider, datcollate, datctype,
       datlocale, daticurules, datcollversion AS recorded_version,
       pg_database_collation_actual_version(oid) AS actual_version
FROM pg_catalog.pg_database WHERE datname = current_database();
```

`restore` refuses if the target's recorded and actual versions disagree.
Do not refresh the recorded version just to silence that refusal. A custom
dump does not preserve the source's libc/ICU runtime version, so this check
cannot prove that two hosts implement an identically named locale identically.
Keep the source version evidence and use compatible PostgreSQL, libc/ICU and
text-search dictionaries on the replacement host. C locales can legitimately
have null versions. Matched sets retain their original full-row hashes,
including generated columns, and must pass restore and validation unchanged.
Original dated sets lack that inventory; independently compare their page
and observation search vectors and other SQL against saved source evidence.

`restore` requires no existing ownership and **every user table empty**,
including migration metadata. The check and inventory disable row-security
filtering, so a forced policy hiding rows refuses instead of establishing
false emptiness. A schema-ready disposable target is supported;
it is checked empty before `pg_restore --clean --if-exists --single-transaction`.
The command does not create databases, migrate, elevate roles, or remove an
existing vault. The new vault's parent must already exist. Drain all other
clients of the restore database: the emptiness check does not fence a client
that deliberately writes while the offline restore runs. A failed restore
leaves its new private vault for inspection; use a different fresh name for
another attempt. Never clear a live database to satisfy this check.

Restore verifies captured files, history, required schemas and metadata
before writing either target. It initializes a new regular Git checkout and installs local anchored exclusions for both
private prefixes **before placing working files**. It leaves the index empty.
After loading the dump, it checks original SQL controls, full row inventory,
active guards, marker identity, membership and history inside the locked
transaction before rebinding either group. A failure at this stage leaves
the restored SQL and files with their original identities for inspection;
neither control is rebound. It then rebinds only the restored controls, topic marker and directory identities to the independent
database and vault. Origin-history and installation identities do not change.
Both controls are rebound together, including an inactive topic control.
There is no source connection and no Git projection over restored SQL.
Reversed topics keep subsequent SQL edits. Restoring inactive guards does
not reactivate ownership. Do not rebuild frozen Git over newer SQL.

`validate` is the offline gate immediately after restore and before any
reconciliation or serving. It compares the captured SQL inventory (including
non-writer tables), guards, both refs, files, controls and relocated identity.
After a deliberate new publication the original capture no longer describes
the installation, so this command correctly refuses. It is not a general
health command for later edits.

After validation, keep readers stopped while inspecting each group's
`files-status`. For pending file recovery review all copies, then use that
group's `resolve-files` against the new observed fingerprint and explicit
confirmation. A change after observation invalidates resolution. Open or
reconcile only active writers. Pending publications recover their receipts;
retry the identical request and operation ID after a lost reply. An
`already-published` refusal identifies the accepted version and must not
be retried under a new ID. An external draft remains unpublished until
separately reviewed and imported. Keep open journal sessions and drafts
until the author explicitly finishes them. See the
[topic operator](installed-topic-writer.md#drafts-sessions-and-recovery) and
[journal operator](dated-writer.md#private-backup-and-isolated-restore).
Set both restored repository locations and active/inactive modes explicitly
before starting readers. Serving availability is a separate release check.

## Older dated-only installations

The same three commands accept an original format-1 `COMPLETE.json` with
`database.dump`, `dated.bundle` and `files.json`. No `topic.bundle`, topic
files, topic settings or manifest conversion is required. The restored
journal control is relocated only after its saved baseline, projection,
marker, history and file inventory verify. Active dated guards must verify;
an inactive journal retains its SQL state without replay. Validate before
opening the active writer. The older format has no independent whole-database
row inventory, so compare unrelated SQL against your independent records.
The legacy format does not record the source database locator, so it cannot
enforce a distinct locator. Its format-1 marker also does not bind a vault
path; a fresh absent vault at the lost path is permitted. The empty database
and fresh absent vault checks still apply before either target is written.
Once the database has topic ownership, use the matched top-level set.
The dated backup command refuses a standalone capture even after reversal.
A nested dated set extracted from a matched backup contains topic ownership
in SQL and needs the accompanying topic history and files to restore.

## Test interface

`vitest.page-backup.config.ts` runs `tests/page-backup/*.trial.ts` serially
with one worker. It requires `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1
LOR_TEST_SKIP_BOOT=1`, an explicit `PGHOST`, and `DATABASE_URL`,
`LOR_TEST_DATABASE_URL`, `LOR_TOPIC_SOURCE_URL` set to
`wiki_catalog_source_test` on that socket. `LOR_TOPIC_TARGET_URL` must name
`wiki_catalog_recovery_test`. Set `LOR_BACKUP_TARGET_URL` to
`wiki_catalog_backup_test` on that socket as well. Set `LOR_ARCHIVE_SOURCE_URL`
and `LOR_ARCHIVE_TARGET_URL` to the same source and recovery URLs before the
archive regression. Fixtures use private synthetic
homes and reset only those checked databases. The restore fixture preserves
the target migration journal and sequence, verifies unchanged public/Drizzle
schema at cleanup, and restores the original journal whether populated or
empty. PostgreSQL 18 reparses migration 0005's first `BETWEEN` as two
comparisons when restoring a dump. The fixture accepts exactly those two
renderings of the birthday constraint and rejects other schema differences
before putting back the migration journal. It does not infer migration
evidence from existing tables. These tests
do not run a build or contact a network service. `locale.trial.ts` additionally
creates its own disposable PG18 cluster in a fresh owner-only temporary
directory, with Unix sockets and no TCP listener. It provisions ordinary
owners, proves different generated search vectors in libc C and C.UTF-8,
checks both restore formats before writes, round-trips full rows and original
matched fingerprints after removing the source's named default tablespace
and directory, exercises builtin/ICU and split libc metadata, and
stops and removes its cluster afterward. It never provisions or elevates a
role on the supplied fixture cluster. Tablespace trials cover unquoted and
quoted names, including an embedded quote. Malformed declarations and locale
mismatches are also injected into the read-only inspection output to verify
refusal before either restore target changes; actual dumps and target catalog
versions are checked separately in the same disposable cluster.

The typed interfaces in `scripts/page-backup.ts` are `verifyPageBackup(source)`,
`restorePageBackup(source, {databaseUrl, repository}, RESTORE_CONFIRMATION)`
and `validatePageBackup(source, {databaseUrl, repository})`.
