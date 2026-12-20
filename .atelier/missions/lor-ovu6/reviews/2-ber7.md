---
schema: atelier.review
schema_version: 3
round: 2
commit: 0ef97e2a8f0b5f8a5ac500365c812ff665e78326
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A5c27b58d-0dbb-4c5c-a98e-73c0d6bfd4c4
model: null
verdict: approve
created_at: 2026-12-20T08:50:34.012Z
---

## Summary

Rechecked the revised plan of `lor-ovu6` at `0ef97e2a8f0b5f8a5ac500365c812ff665e78326` (`.atelier/missions/lor-ovu6/mission.md`, `.atelier/missions/lor-ovu6/decisions.md`, and items `lor-prmg`, `lor-quzl`, `lor-7c95`, `lor-y3j5`, and `lor-ylym`) and all nine round-1 responses from `f383c4a1999d71a63c7fb7fc40360130b958560c` through `0ef97e2a8f0b5f8a5ac500365c812ff665e78326` against the current publisher, serving, CLI, and backup code (`scripts/page-writer-core.ts`, `scripts/installed-topic-writer.ts`, `scripts/topic-contract.ts`, `scripts/dated-files.ts`, `scripts/page-backup-history.ts`, `scripts/page-backup.ts`, `scripts/dated-backup.ts`, `scripts/backup-postgres.ts`, `scripts/lor-topic.ts`, `src/server/memory/pageServing.ts`, `src/server/memory/notes.ts`, `src/server/memory/client.ts`, `src/server/memory/pages.ts`, `src/routes/notes.tsx`).

All nine carried findings are resolved consistently across `decisions.md` and the five item checklists, with clear shared interfaces between `lor-prmg` and the three parallel dependents (`lor-quzl`, `lor-7c95`, `lor-y3j5`). No new critical or important plan gaps remain.

This is a plan review only: no builds, tests, databases, network calls, services, delegated work, pushes, or merges were run. I did not read any other round 2 review before recording this verdict.

## Finding 1: Important: Name the Git admission transition so frozen membership stays the default
Recommendation: fix now
Was: 1-7m8d.1
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` ("Contracts shared by the four implementations" -> **History**) now defines the strict optional `admission` field (`kind: "lor-note-admission-1"`) on installed topic manifests only, specifies all pin-recomputation fields while keeping machine-specific paths/inodes out of Git, forbids `admission` on baselines and ordinary commits, requires byte-identical preservation of prior pages/versions/receipts/sessions with zero new receipts/sessions on marked direct children, keeps ordinary commits frozen, and points both `PageWriter.chain` (`lor-prmg`) and `verifyHistory` (`lor-7c95`) at one exported transition validator cross-checked against SQL/captured inventory.

## Finding 2: Important: Specify serving scope, `owns()`, and the fail-closed set for non-`topics/` members
Recommendation: fix now
Was: 1-7m8d.2
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Dispatch** and **Rollout between items**) and `.atelier/items/lor-quzl/item.md` now define the `possibleMember` cold-fallback predicate, require `scopeFor` to take the topic lock for every candidate and mixed read, require `select` and `owns` to match settled and reserved rows by ID or slug (refusing ID mismatches), keep unselected siblings on SQL only when SQL evidence is verified, refuse creation and digest changes in uncertain scope, and specify locked Notes fallback and first-read destination/command output.

## Finding 3: Important: Publish one path function for authored working files and Git blobs
Recommendation: fix now
Was: 1-7m8d.3
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Mapping**) and items `lor-prmg`, `lor-7c95`, and `lor-y3j5` now require one exported relative path function used identically for working tree and Git blobs (`<prefix>/topics/...` for topics and `<prefix>/authored/<slug>.md` for eligible nested additions), reused across commit, load, sessions, directory checks, `checkBackupPath`, restore, serving, and `lor-topic review`, with both anchored exclusions (`/<prefix>/topics/` and `/<prefix>/authored/`) checked via `git check-ignore` and empty-index verification at admission, open, and restore.

## Finding 4: Important: Name the durable reservation record and stop `open()` from finishing it
Recommendation: fix now
Was: 1-7m8d.4
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Reservation** and **Proof, cancellation and recovery**) and `.atelier/items/lor-prmg/item.md` now specify the versioned `lor_topic_writer.admission` singleton bound to format-3 `control.admission_digest`, distinguish settled vs. pending records (`member` = settled union reserved while pending), forbid `open`, `reconcile`, `observe`, `inspectForCapture`, `reverse`, and backup from advancing a pending admission, and require only the matching operator resume under the topic lock (independent of journal outages).

## Finding 5: Critical: Interim refusal after lor-prmg misses non-topics/ reads and Notes fallback in existing serving
Recommendation: fix now
Was: 1-qy27.1
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Rollout between items**) and `.atelier/items/lor-prmg/item.md` now assign `lor-prmg` explicit temporary fail-closed gates in `src/server/memory/pageServing.ts`, `src/server/memory/client.ts`, `src/server/memory/notes.ts`, `scripts/lor-topic.ts`, and `scripts/backup-postgres.sh` on any extension trace (including first reservation and cancellation), covering direct/mixed reads and writes, Notes fallback, old registrations, jobs-off processes, and real command calls, with each dependent (`lor-quzl`, `lor-7c95`, `lor-y3j5`) replacing its own gate.

## Finding 6: Critical: Cold-start single-fault proof conflicts with "independently checkable membership evidence" and leaves the damaged-inventory boundary undefined
Recommendation: fix now
Was: 1-qy27.2
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Proof, cancellation and recovery** and **Rollout between items**) and `.atelier/items/lor-quzl/item.md` now define format-3 `control.admission_digest` over canonical `admission` + installation UUID + baseline + enrollment pin, state the exact single-fault cold-start trust boundary (intact locked SQL evidence proves unselected siblings under a single missing marker or setting, cross-checked against Git when online, while jointly replaced old SQL + unavailable Git requires a matched backup), and specify damaged-inventory withholding (allowing positively excluded families, journal, and confirmed bound/digest rows unless conflicted by evidence; withholding all other possible members and missing targets; refusing create/digest in uncertain scope; computing Notes fallback under both ordered locks without leaking hidden names/links).

## Finding 7: Important: Existing operator recovery commands (rebuild, restoreGuards, removeGuards) break on extended installations and are omitted from lor-prmg
Recommendation: fix now
Was: 1-qy27.3
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Proof, cancellation and recovery**) and `.atelier/items/lor-prmg/item.md` now require extended `rebuild` (reconstructing format-3 evidence, mapping, membership, and local exclusions from completed Git admissions while refusing over an existing control or reservation, and noting matched backups are needed for SQL cancellation records), `restoreGuards` (refusing during pending operations or on invalid evidence), and `removeGuards` (requiring an inactive verified control after reversal).

## Finding 8: Important: Safe exit before publication lacks its cutoff boundary, post-exit format state, and replay rules
Recommendation: fix now
Was: 1-qy27.4
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Proof, cancellation and recovery** and **Capture the whole installation or refuse**) and items `lor-prmg`, `lor-7c95`, and `lor-y3j5` now define the exact cancellation cutoff (`ref === projected === reviewed_parent`, `marker.heads === [parent]`, synchronized parent file state, no pending file install, refusing once `allowPublication` writes a candidate), prohibit `resumePublication` for pending admissions from `observe`/`open`/`reconcile`/`inspectForCapture`, keep format 3 and both exclusions after cancelling a first addition (with `lor-page-backup-2` and normal serving), record cancellation so stale resume refuses, and require a fresh reviewed operation ID and pin for a new attempt.

## Finding 9: Important: lor-prmg does not verify InstalledTopicWriter file-session and file-import hooks on admitted notes before lor-y3j5 runs in parallel
Recommendation: fix now
Was: 1-qy27.5
Response: fixed in f383c4a1999d71a63c7fb7fc40360130b958560c
Now: fixed

`decisions.md` (**Rollout between items**) and `.atelier/items/lor-prmg/item.md` now require `lor-prmg` to exercise `filesStatus`, `beginSession`, `endSession`, `reviewFile`, `importReviewed`, and `resolveFiles` on a nested addition and preserve an open original-topic session with an unrelated disk draft before parallel downstream work starts, keeping `lor-y3j5` scoped to `scripts/lor-topic.ts`, its examples, and tests.
