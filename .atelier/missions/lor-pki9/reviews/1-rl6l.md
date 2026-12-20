---
schema: atelier.review
schema_version: 3
round: 1
commit: eb3543a6a5639d5f585803a4483f4e1878dea909
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aa4662caf-a424-4f8a-90f5-047c8d0e4262
model: grok-4.6
verdict: changes
created_at: 2026-12-20T04:40:33.295Z
---

## Summary

Two independent Git histories beside one journal is the right Outcome. The
item DAG matches the trial: installation first, then serving, backup and
file import in parallel, then the owner exercise. Keep the two publishers,
the lock order, degraded Notes, deliberate import and matched restore.

- **Complexity: high.** A second production publisher, control schema and
  private ref share one checkout with the journal, and mixed reads, backup
  and file drafts all have to keep that contract.
- **Value: high.** The trial only works on a disposable database. Markdown
  editing, drafts and restore are what the owner asked for next.
- **Risk of merging it: high.** A dated-only backup or a mixed read through
  the current dated registration can drop Git history or serve stale SQL
  without an obvious failure.

I read the mission, decisions and five items at eb3543a6a563 (plan files
match 4038a5fe). I traced the publisher, dated serving, Notes fallback,
file adapter and scheduled backup in this checkout. Repository-only plan
review: no builds, database, network or services. I did not read the other
round-one review before this verdict.

## Finding 1: Important: Pin one vault Git directory, two refs and two file prefixes
Recommendation: fix now

The new work is same-checkout installation. `PageWriter.mixedTrial` still
requires distinct repositories (`scripts/page-writer-core.ts` line 346).
Topic enrollment still refuses any `refs/lor/` ref (line 566), which a
journal vault already has as `refs/lor/dated-pages`. Topic `publish()`
stores `{slug}.md` (line 421); dated stores `{prefix}/{slug}.md`. Dated
files live under `.git/lor-dated-files` and `.git/lor-dated-writer.json`.

Decisions ask for a journal in the same regular Linux checkout, disjoint
prefixes and Git exclusion, and they add `LOR_TOPIC_REPOSITORY`. They never
say that path must be the journal vault (`LOR_DATED_REPOSITORY`), must not
be a nested Git directory, or how working-tree `<prefix>/<slug>.md` maps
onto the topic Git tree that today has no prefix. Two git directories leave
the Why's "restore with just one of the repositories" hole. A nested repo
or overlapping prefix can rewrite dated files, HEAD or the index.

In lor-zxxk, activate with `LOR_TOPIC_REPOSITORY` equal to the active
journal path. Keep `refs/lor/dated-pages`, the dated marker, HEAD, index
and unrelated files. Refuse a second Git directory inside that vault, an
overlapping prefix and a trial rehearsal marker. Pin working-tree paths and
Git-tree paths for the production manifest version. Restore must reinstall
the private exclude before serving. Prove a byte-identical nested topic
file is reused and a changed one is refused.

## Finding 2: Important: Refuse the current backup as soon as topic control exists
Recommendation: fix now

The Why is a restore that has SQL or dated Git and not the topic history.
`backupPostgres` inspects only `lor_dated_writer` (`scripts/backup-postgres.ts`
lines 18–33). With a journal installed it writes a dated set and returns
success. `withBackupLock` takes only `(190027, 2)` then the table locks
(`scripts/dated-backup.ts` lines 24–29). It never looks at `lor_topic_writer`
or `lor_topic_trial`.

lor-zxxk's Goal is an operator who can adopt topics, and it asks the
production validator to accept a non-test database name. It leaves the
scheduled command to lor-uwx6. Until that item lands, activate followed by
the existing nightly entry point is a dated-set success: one SQL snapshot
plus dated Git, no topic ref, marker, files or drafts. That is the lost
edit. Scope's "no live installation" does not close it once operator
commands exist.

Give lor-zxxk a Done-when line: the current `scripts/backup-postgres.sh`
entry point refuses, without rotation or a dated-set success, as soon as
`lor_topic_writer` (or a trial topic schema) is present. Keep activate off
any database the timer can see until that refusal exists. lor-uwx6 then
replaces the refusal with the matched capture, taking `(190027, 1)` then
`(190027, 2)` before table locks inside `withBackupLock`.

## Finding 3: Important: The operator confirms the complete eligible set, not a subset
Recommendation: fix now

The Outcome says an operator can adopt "an explicit list" of existing
unbound, non-digest topics. Decisions freeze all eligible members and
refuse to skip unsupported ones. `preflight` already selects every
`topics/` page with no entity, intent or digest flag
(`scripts/page-writer-core.ts` lines 68–74 and 557–560), and `enroll`
requires that inventory to match the caller's list exactly (line 604).

Those two sentences disagree. An operator who names `topics/airship` while
`topics/scratch` is still unbound will see a pin mismatch, not a smaller
Git group. The inspect list is explicit only as the complete eligible set
the operator confirms. Leaving a page on SQL means changing it before
inspect (bind, digest, rename or delete), not omitting it from the
inventory. Nested slugs such as `topics/outer/inner` are eligible by that
predicate.

Say that in the Outcome and in lor-zxxk inspect. Show the full ID/slug
list and pin. Prove a smaller inventory refuses. Document the SQL-owned
pre-step for a page the operator does not want in Git. Keep live pages out
of fixtures; the owner exercise stays on synthetic data.
