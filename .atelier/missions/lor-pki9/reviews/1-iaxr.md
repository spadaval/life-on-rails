---
schema: atelier.review
schema_version: 3
round: 1
commit: 4038a5fe1ac31f7c2c6d93c33e55c2dfeae39692
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A8f219b4b-f1fc-48cd-9341-2b333df467b6
model: null
verdict: changes
created_at: 2026-12-20T04:39:04.738Z
---

## Summary

Independently reviewed the `lor-pki9` mission plan as committed at `4038a5fe1ac31f7c2c6d93c33e55c2dfeae39692` (`mission.md`, `decisions.md`, and the five items `lor-zxxk`, `lor-jly1`, `lor-uwx6`, `lor-6h1r`, and `lor-b29s`) against the current codebase (`scripts/{page-writer-core,dated-writer,topic-writer,dated-contract,dated-files,dated-pages,dated-backup,backup-postgres,lor-journal,page-archive,mixed-page-trial,serve,ui-dev,ui-server}.*`, `scripts/systemd/lor-{web,backup}.service`, `src/server/{boot,env,review,find,graph}.ts`, `src/server/memory/{client,datedServing,notes,pages,search,changes,context,entities}.ts`, `src/server/api/v1.ts`, `src/routes/notes.tsx`, `.claude/skills/verify-lor/verify.mjs`, `docs/{dated-writer,mixed-page-writer,lor-journal}.md`, and `tests/{dated,mixed-page}-writer/*`). I did not read the other round-1 reviewer's file before recording this verdict. No builds, services, databases, or tests were run (plan-only static review).

The overall architecture—independent `TopicWriter` beside `DatedWriter` with separate ref (`refs/lor/topic-pages`), marker, file state, and `lor_topic_writer` schema/guards, `(190027, 1)` -> `(190027, 2)` -> table lock ordering, single-pool registration, scoped Notes degradation, and matched backup/restore—fits the existing codebase cleanly and maps well to the five-item graph. Five contract gaps across item seams (especially where `lor-jly1`, `lor-uwx6`, and `lor-6h1r` run in parallel after `lor-zxxk`) need resolution before locking the plan.

### Size

- **Complexity:** high — introduces a second production Git-backed page publisher in a shared checkout, new SQL ownership/guard schema, mixed degraded serving, matched dual-group scheduled backup/restore, a standalone `lor-topic` CLI, and a production-bundle integration exercise across five items.
- **Value:** high — directly delivers the owner's goal of editing existing topics in Markdown beside the installed journal with shared versions across Notes, API, CLI, and recoverable backups.
- **Risk of merging it:** high — silent data loss, stale SQL reads, wedged file-conflict recovery, or leaking live vault settings into test launchers are all possible if the cross-item contracts below remain ambiguous.

Value justifies the mission; the five-item breakdown fits the Outcome without needing a shrink, but the five `Important` contract gaps below should be resolved in the plan before implementation starts.

## Finding 1: Important: Post-reversal settings contract is unspecified across serving (`lor-jly1`), scheduled backup (`lor-uwx6`), and the shared env file

Recommendation: fix now

In production, both `scripts/systemd/lor-web.service` (`EnvironmentFile=%h/.config/life-on-rails/env`) and `scripts/systemd/lor-backup.service` (via `scripts/backup-postgres.mjs:10`) read `~/.config/life-on-rails/env` by default. In the existing dated implementation, `scripts/backup-postgres.ts:26-28` requires `LOR_DATED_REPOSITORY` and `LOR_DATED_PREFIX` (with `LOR_DATED_MODE` equal to `off` or `git`) even when `lor_dated_writer.control.active = false`, whereas `src/server/memory/client.ts:63` and `src/server/memory/datedServing.ts:18` treat any non-empty `LOR_DATED_*` variable (including `LOR_DATED_MODE=off` with repo/prefix set) as a misconfiguration that refuses serving; `docs/dated-writer.md:394-400` worked around this by requiring a separate `LOR_ENV_FILE` for `lor-backup.service` after reversal.

For `lor-pki9`, reversing only topics leaves `lor_dated_writer.control.active = true` and `lor_topic_writer.control.active = false`, while `lor-jly1` and `lor-uwx6` are planned to execute independently in parallel (`mission.md` Scope). `decisions.md:33,144-145` says to "Retain inactive topic control and matching backup settings; reversed topics serve newer SQL without reconciling frozen Git", without specifying:
1. Whether after topic reversal `lor-web` must clear all three `LOR_TOPIC_*` vars while `lor-backup.service` uses a separate `LOR_ENV_FILE` with `LOR_TOPIC_MODE=off` + repo + prefix (matching `dated-writer.md`), or whether serving accepts `LOR_TOPIC_MODE=off` + matching repo/prefix on an inactive control while refusing `LOR_TOPIC_MODE=git`.
2. Whether `backup-postgres.sh` accepts `LOR_TOPIC_MODE=git` or requires `LOR_TOPIC_MODE=off` when `lor_topic_writer.control.active = false`.
3. How a relocated restore of a post-reversal backup updates `lor_topic_writer.control.repository` so a subsequent scheduled backup on the restored host matches without reconciling frozen Git over newer SQL (`lor-b29s`, `lor-uwx6`).

Specify the exact post-reversal env-var matrix for both serving and scheduled backup in `decisions.md` (and align `lor-jly1`, `lor-uwx6`, and `lor-b29s` to it) so parallel implementers do not ship incompatible settings rules.

## Finding 2: Important: Adoption-time journal verification vs single-group outage isolation and shared-checkout disconnects are underspecified

Recommendation: fix now

`decisions.md:75` targets "a verified active journal in the same regular Linux checkout" and `lor-zxxk` requires "Verify journal identity", while `decisions.md:109`, `mission.md` criterion 2, `lor-jly1`, and `lor-b29s` all require that either group can open and serve during a single-group outage of the other. Two concrete hazards sit across this seam:
1. **Runtime coupling in `lor-zxxk`:** In `scripts/page-writer-core.ts`, identity and guard checks live in `connect()`, `control()`, and `guards()`, which run on every `open()` and `reconcile()`. Because `lor-zxxk` does not restrict journal-identity verification to adoption (`inspect`/`activate`), checking `lor_dated_writer` or `.git/lor-dated-writer.json` inside `connect()`/`control()` would cause a journal outage (damaged dated marker/ref/guards or missing `LOR_DATED_*` settings) to also break `TopicWriter.open()`/`reconcile()`, violating single-group outage isolation in `lor-jly1` and `lor-b29s`.
2. **Shared-checkout disconnect in `lor-b29s`:** In `lor-kpru` (`tests/mixed-page-writer/browser-fixture.ts:24-25`), single-group outages were simulated by renaming separate `topic` and `journal` repository directories. In `lor-pki9`, `lor-b29s` runs against "one synthetic checkout" and asks to "Disconnect each group and then both", where moving the checkout or `.git` takes both groups offline simultaneously.

State explicitly in `decisions.md` and `lor-zxxk` that journal identity and prefix-overlap verification run at adoption (`inspect`/`activate`) only while runtime `open`/`reconcile`/`read`/`update`/`reverse` are independent of the journal's health, and define in `lor-jly1` and `lor-b29s` how single-group storage disconnects are injected and recovered within one shared checkout (for example, displacing only that group's marker/ref/file-state without touching `.git` or the other group).

## Finding 3: Important: Topic file-conflict recovery (`files-status` / `resolve-files`) and guard-repair commands are missing from `lor-zxxk`

Recommendation: fix now

`lor-zxxk` requires exercising "a raced disk save" and preserving recovery copies, `lor-6h1r` requires refusing "an ambiguous recovery", and `mission.md` criterion 4 requires recording "what the operator must do after a refusal". In the existing vault file adapter (`scripts/dated-files.ts:127,131,143-146,162-174`; `scripts/dated-pages.ts:15-22`; `docs/dated-writer.md:317-352`), any raced disk save leaves `state.pending` with unapproved displaced/candidate bytes, causing both `open()` and `reconcile()` to refuse indefinitely until an operator inspects `files-status` and runs `resolve-files --observed <fingerprint> --confirmation ...` before reconciling. Likewise, guard loss after a schema restore relies on explicit `restore-guards` / `remove-guards` / `rebuild` commands rather than startup DDL.

Yet `lor-zxxk`'s checklist only names `inspect, explicit pinned activation, status, reconcile, update, sessions, reviewed file import, reversal and reopen` and omits `files-status`, `resolve-files`, and guard/rebuild commands. Without an explicit topic `files-status` + `resolve-files` contract in `lor-zxxk`, a raced topic save wedges the installation with no sanctioned operator recovery path.

Add topic `files-status` and `resolve-files` (and clarify whether `rebuild`, `restore-guards`, and `remove-guards` are included) to `lor-zxxk`'s `Ready for review` checklist and `decisions.md`, and cover completing recovery after a raced topic save in `lor-zxxk` and the operator runbook in `lor-b29s`.

## Finding 4: Important: Git exclusion / local path protection contract is ambiguous at the `lor-zxxk` / `lor-uwx6` seam and missing from `lor-uwx6`'s restore checks

Recommendation: fix now

`decisions.md:78-81` requires "Git exclusion for this private subtree and document how to maintain it locally on restore", `decisions.md:137-138` says to "install local path protection before serving" on restore, and `lor-zxxk` refuses "tracked or unprotected files". However:
1. Neither `decisions.md` nor `lor-zxxk` states whether Git exclusion is enforced only at adoption (`inspect`/`activate`) or also at `open`/`reconcile` (runtime serving).
2. Neither defines the exact protection invariant (for example, local `.git/info/exclude` covering `<prefix>/` or `<prefix>/topics/` with `git ls-files` empty for the subtree and `git check-ignore` matching the subtree and every destination without negation overrides, versus accepting a tracked `.gitignore`).
3. `lor-uwx6`'s `Ready for review` checklist does not mention installing or verifying local path protection on restore at all. If `lor-zxxk` enforces exclusion on `open()`, `lor-uwx6`'s restore will fail to open the restored topic writer; if `lor-zxxk` skips it on `open()`, a restored checkout without `.git/info/exclude` silently leaves private topic files exposed to `git add`.

Define the exact Git-exclusion check and its enforcement boundary (adoption-only vs `open`/`reconcile`) in `decisions.md`, and add installing and verifying local path protection during restore (plus refusing an unprotected restore if enforced at `open`) to `lor-uwx6`.

## Finding 5: Important: Test and dev launchers are not updated in `lor-jly1` to clear `LOR_TOPIC_*`, risking live vault leakage into test runs

Recommendation: fix now

All three existing local test/UI launchers—`scripts/ui-dev.sh:58`, `scripts/ui-server.sh:14`, and `.claude/skills/verify-lor/verify.mjs:212`—explicitly clear `LOR_DATED_MODE`, `LOR_DATED_REPOSITORY`, and `LOR_DATED_PREFIX` (documented in `docs/dated-writer.md:552` and `.env.example:105-109`) so that dev and verification servers targeting `life_on_rails_test` never inherit live vault settings from `~/.config/life-on-rails/env`.

`lor-jly1` adds `LOR_TOPIC_MODE`, `LOR_TOPIC_REPOSITORY`, and `LOR_TOPIC_PREFIX` to `src/server/env.ts` without updating those launchers or `.env.example`. Once live `LOR_TOPIC_*` values are configured in `~/.config/life-on-rails/env`, running `pnpm ui:dev`, `scripts/ui-server.sh`, or `verify-lor` will inherit live topic vault settings against `life_on_rails_test`, breaking local UI verification and probing the live vault path from test processes (contrary to `mission.md` Authority).

Add clearing `LOR_TOPIC_MODE`, `LOR_TOPIC_REPOSITORY`, and `LOR_TOPIC_PREFIX` in `scripts/ui-dev.sh`, `scripts/ui-server.sh`, and `.claude/skills/verify-lor/verify.mjs` (and adding blank entries to `.env.example`) to `lor-jly1`'s scope and checks.
