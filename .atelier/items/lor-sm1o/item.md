---
schema: atelier.item
schema_version: 3
id: lor-sm1o
title: Never remove another directory after a failed page export
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T18:22:51.455Z
---

## Goal

Acceptance of lor-v6f3 exposed a data loss window. Exclusive creation
does not prove ownership later. If a directory moves and a replacement
appears before a failed Git command returns, cleanup deletes the replacement.

## Ready for review

- [x] Replace the claimed directory during a real CLI export and fail Git.
      The replacement, its marker and the moved archive survive. No partial
      ref appears and retry cannot reuse the replacement.
- [x] Keep writes in the claimed directory on the Linux host. Moving it
      before publication must not update refs or add files in a replacement.
      Keep competing exports, existing destinations and interruptions safe.
- [x] Run the two-database archive suite under conflicting parent color
      settings without hiding CLI diagnostics. Run typecheck.
- [x] Document retained unpublished objects and the changes-feed consumer
      identified in lor-tcsv review 1-gsz8.1.

## Scope

The offline archive command, its disposable tests and operating guide.
Use a trusted private parent directory. No automatic deletion, permission
change on a replacement, new writer or live export.

## Report

Before this change the two replacement tests reproduced deletion after
Git failure and a successful export into the wrong directory after a
rename. The command now leaves the directory in place on failure and
checks its identity before and after publishing. On Linux each Git write
uses the pinned directory. The test also moves it before commit creation.

All 27 archive checks passed against two disposable socket databases with
`FORCE_COLOR=1 NO_COLOR=1`, plus `pnpm typecheck`. Child CLI stderr is
still checked. The suite removes inherited forced color for CLI calls.
The guide now covers failed objects and the changes feed. A trusted
private parent is required throughout. Other platforms lack the Linux
descriptor path and require stable directories.
