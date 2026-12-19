---
schema: atelier.mission
schema_version: 3
id: lor-v6f3
title: Preserve page history and links through a reversible move to Git
status: open
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-19T17:44:43.829Z
---

## Why

The owner asked on 19 December 2026 to keep authored knowledge in ordinary
Markdown under Git while LoR continues to own the day and operational
records. Copying only the current body loses history, references and the
ability to return to the old writer after edits.

## Outcome

An operator can export a consistent local snapshot to Git, read each
current page as Markdown, compare the archive against a database copy
and recover every retained version into a separate test copy. A rehearsal
carries a later edit back without overwriting a competing edit. Existing
readers, writers and personal data remain in place.

## Success criteria

- Use disposable Git repositories and PostgreSQL to round-trip fictional
  pages through the real commands. Include all page groups, even generated
  and unknown ones. Compare all stored fields, titles, labelled wiki links,
  subject references, digest flags, history and version gaps. Check that
  operational records and the source pages do not change. Separately
  commit an edit between page and history reads. The export must contain
  one complete read-only snapshot.
- In the same test change a current Markdown page after export and return
  that edit as a new version to a copy that still matches the original
  snapshot. Preserve the previous head even inside the UI amend window. A conflicting edit, a
  damaged archive and a missing subject must each fail without partial
  writes. Verify no unrelated working tree or index changes, even during
  a concurrent edit. The CLI must never inherit a serving target from
  defaults, an env file or ordinary app environment variables.
- Run the focused suites and `pnpm typecheck`. Document the consumer
  inventory, verification and rollback commands. This tests a recovery
  path. It does not move the live writer, retire the database, or prove
  client parity after a switch.

## Scope

A synthetic fixture is the enabler. One offline tool exports, verifies
and rehearses recovery. Include authored pages, daily and weekly records,
generated summaries, instructions and capture inbox pages in the accounting.
Keep the existing database API, assistant launch contract, operational
state, independent file Notebook and ordinary editor behavior.

## Authority

Use local disposable destinations. Only a read-only connection can
supply an export. Recovery targets an explicitly selected isolated copy,
never the serving database. The owner retains choices about activation,
publishing, access, deletion, credentials and spend. No remote delivery,
live schema change, evaluation of page content or activation of a role
from an imported file.

## Result

A local Git snapshot recovered all 12 fictional pages and all 24 retained
versions on the merged base at ef801b4e. Independent acceptance repeated
all 24 page archive checks against two disposable databases. A concurrent
source write did not split the snapshot. The checks covered references,
microseconds, sparse history, body bytes and operational rows.

A later committed edit became version 5 with its own provenance. Version 4
survived the UI amend window. Competing edits, damaged history and unsafe
destinations were refused. No writer, role, route or schema changed.
[Recovery instructions](../../../docs/page-archive.md) describe the limits.

Review took one round on lor-tcsv, 5 minutes 9 seconds from submission to
approval. Acceptance confirmed the deferred changes-feed inventory gap
and found two follow-ups. A failed export could delete a replacement
directory during cleanup. Conflicting color settings could also break
the test harness's stderr check. Resolve those before a live export.
Consumer parity and a live cutover remain separate work.

## Plan responses

- 1-50sl.1: fixed in 107204f985deac36416d289040e8e13ace7db0f8
- 1-50sl.2: fixed in 107204f985deac36416d289040e8e13ace7db0f8
- 1-50sl.3: fixed in 107204f985deac36416d289040e8e13ace7db0f8
- 1-sd2e.1: fixed in 107204f985deac36416d289040e8e13ace7db0f8
- 1-sd2e.2: fixed in 107204f985deac36416d289040e8e13ace7db0f8
- 1-sd2e.3: fixed in 107204f985deac36416d289040e8e13ace7db0f8

## Authorization

- Go-ahead from human for the plan at be055ff4608b3a291ed3d7bbcbe472646fb5f344, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-19T17:56:23.321Z: just implement the thing.
