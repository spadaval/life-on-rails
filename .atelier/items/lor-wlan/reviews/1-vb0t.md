---
schema: atelier.review
schema_version: 3
round: 1
commit: 8b6472074fa2aad2b30c0d604f2ef9e8e3506449
reviewers:
- thread:delegated-task:command%3Amcp%3Abf516642-6de2-4f4e-b8d3-061ad857dbd9%3Adelegate-task%3Ac6258b31-570a-4579-9634-80d34b008219
model: gemini-4-neon
verdict: changes
created_at: 2026-12-25T08:33:13.370Z
---

## Summary

Reviewed the full diff `main...8b6472074fa2` across `runner/weekly.sh`, `runner/model.sh`, `scripts/install-units.sh`, `scripts/systemd/assistant-weekly.{service,timer}`, `src/db/pages/agent.md`, `tests/runner.test.ts`, `AGENTS.md`, `README.md`, and `docs/v2-product-engineering-spec.md`.

Verified against the real tools and workspace (read-only outside this worktree):
- Ran `npx vitest run tests/runner.test.ts` (33/33 passed) and `npx tsc --noEmit` (clean).
- Verified `scripts/systemd/assistant-weekly.{service,timer}` with `systemd-analyze calendar` (next elapse `Sat 2026-12-26 04:00:00 EST`) and `systemd-analyze --user verify` (only complaint is `runner/weekly.sh` not yet on `main`).
- Checked `src/db/pages/agent.md` against `src/server/work.ts`, `cli/lor.mjs`, `runner/work.sh`, `src/components/AssistantWorkCard.tsx`, `src/components/assistantClient.ts`, `t3_thread_*` tool schemas, Sumeet's decision thread (`132a4f1a-a489-4887-a311-ce4eb0a30cc1`), live `lor work list --all`, `lor page read topics/projects-overview --md`, `lor page read topics/weekly-review --md` (404, does not exist yet), and `diff` against live `lor page read agent --md`.
- Checked `atelier 0.13.0` (`atelier --help` and source in `~/projects/atelier/ts/packages/{core,delivery,cli}`) and inspected all Atelier repositories under `~/projects` (`astromech`, `atelier`, `buildbook`, `cosplay-studio`, `demiurge`, `Holocron`, `life-on-rails`, plus duplicate clone `life-on-rails-program`), their `.atelier/config.toml`, hooks, branches, and `AGENTS.md`.
- Not tested: a live weekly run, linking/starting the systemd timer, or editing the live vault page.

- **Complexity:** medium — no new backend state, but a new scheduled unattended T3 run whose prompt contract spans `atelier` across six repositories, LoR's work queue, `runner/work.sh`, and nightly step 11.
- **Value:** high — directly replaces three siloed per-repo sweeps with one cross-project review and bounded autonomous progress, matching Sumeet's decision in thread `132a4f1a`.
- **Risk of merging it:** high — an unattended full-access Saturday agent acting on inaccurate `atelier` merge/push sequencing, incomplete queue/worker rules, or broken nightly exclusion can push/merge unapproved work, diverge local base branches, or settle "For Sumeet to look at" threads before he sees them.

## Finding 1: Critical: Nightly step 11 cannot detect "For Sumeet to look at" `Work:` threads from T3 and can settle them before Sumeet answers

Recommendation: fix now

This breaks the Ready for review line: *"The nightly leaves the weekly report and "For Sumeet to look at" threads open until they answer."*

In `src/db/pages/agent.md` (Weekly step 5), the marker `"For Sumeet to look at."` is placed only in `--why`, not in `--title`. In `runner/work.sh`, each worker thread is started with `--title "Work: $title"` and initial user message `First call \`lor work begin $id --version $version\`. Stop immediately if refused. The returned record is the entire assignment.` Neither `t3_thread_list` nor `t3_thread_read` (whose default `view: "messages"` omits tool calls and tool outputs) contains `why`.

Nightly step 11 puts the skip rule in bullet 1 (`t3_thread_list` filtering, before `lor work list --all` is consulted): *"Leave the newest `Weekly` thread open, and any `Work:` thread whose assignment starts "For Sumeet to look at", until he has answered it."* When such a worker finishes and records its outcome with `lor work finish` (so `runner/work.sh` does not mark it `interrupted`), its queue row becomes `state: "done"`, its T3 title is `Work: <title>`, and its messages never start with `"For Sumeet to look at"`. A nightly run reading `t3_thread_list` and `t3_thread_read` will not recognize it as a `"For Sumeet to look at"` thread and can settle it before Sumeet sees it.

Relatedly, in **Queued work, unattended** (`src/db/pages/agent.md`), *"When the assignment starts 'For Sumeet to look at'"* is ambiguous between `title` and `why`, and should state explicitly to check the record's `why` and still call `lor work finish` (otherwise `runner/work.sh` fires `lor work interrupted`, moving the item to `needs_you` with a failure notice).

Fix by either (a) instructing Nightly step 11 to look up every unsettled `Work:` thread in `lor work list --all` (by `worker_thread` or the work ID in its first message) and check whether `why` starts with `"For Sumeet to look at."` before settling it—even when `state` is `done`—or (b) also putting `"For Sumeet to look at"` in `--title` (or both), and naming `why` plus `lor work finish` explicitly in **Queued work, unattended**.

## Finding 2: Important: Step 3 merges before fetching and checking `origin/<base>`, pushing before inspection on forge repos and risking diverged local bases on non-forge repos

Recommendation: fix now

In normal Saturday use across the six Atelier repositories under `~/projects`, Step 3 bullet 4 (*"Make one project's record changes together on one backlog branch in a worktree of its own, never in a checkout someone is using, and merge once, because every merge runs that project's checks. Before pushing, fetch and look at what would go out. Push only if it is nothing but these record commits."*) mismatches `atelier 0.13.0`:

1. **Forge repository (`~/projects/atelier`):** `.atelier/config.toml` sets `[forge] provider = "github"`. In `~/projects/atelier/ts/packages/delivery/src/merge.ts` (`beforeLock`, `throughForge`), `atelier merge` itself pushes the backlog branch to `origin`, opens a GitHub pull request, merges it on GitHub (and closes PRs of dropped items), and deletes the remote branch. Inspecting "before pushing" *after* `atelier merge` happens too late, and a subsequent `git push origin master` is refused by Atelier's pre-push hook (`ts/packages/cli/src/hooks.ts`).
2. **Non-forge repositories (`astromech`, `buildbook`, `cosplay-studio`, `demiurge`, `life-on-rails`):** `atelier merge` does not fetch `origin/<base>` (`merge.ts` skips fetch when `forgeRemote === null`) and merges directly into local `main`/`master`.
   - If local `<base>` is behind `origin/<base>` (Step 2 only fetches repos listed in `topics/projects-overview` and does not fast-forward `<base>`), merging first creates a merge commit on stale local `<base>`. `git push` is then rejected as non-fast-forward, and pulling/merging `origin/<base>` creates a commit not recorded in `landedMerges`, which Atelier's pre-push hook (`hooks.ts`) refuses to push.
   - If local `<base>` already holds unpushed non-record commits, `atelier merge` mutates local `<base>` on top of them before the post-merge check decides not to push.
3. Also note two minor inaccuracies in the same bullet: `merge.ts` skips `[[merge_check]]` for backlog branches (`const runs = changes.kind === "item"`—only record/descriptor validation runs), and `atelier merge` detaches rather than removes manually created worktrees, so the weekly run should remove its temporary worktree once merged.

Fix Step 3 bullet 4 to: fetch and inspect `<base>` vs `origin/<base>` *before* branching/merging (on non-forge repos, leave the backlog branch unmerged if `<base>` has unpushed work or cannot cleanly match `origin/<base>`); verify the backlog branch diff is records-only *before* `atelier merge`; distinguish forge repos (where `atelier merge` pushes and lands via PR, with no follow-up `git push`) from non-forge repos (where `git push origin <base>` follows after verifying `origin/<base>..<base>` holds only that merge); and remove the temporary worktree after a successful merge.

## Finding 3: Important: Step 4 and Step 5 can re-queue work Sumeet dismissed/deferred under another source and let stalled features merge to `main`/`master`

Recommendation: fix now

Two gaps in `src/db/pages/agent.md` Steps 4–5 allow the unattended run to start or ship work Sumeet did not agree to:

1. **Cross-source dedupe against owner decisions:** `src/server/work.ts` deduplicates on `origin_key = [source_thread, key]`. Existing queue entries captured by the nightly use a thread ID as `source_thread` (e.g., `["fa9d64b4-...", "finish-worldcrafter-jhik"]` is currently `proposed` in `lor work list --all`), whereas weekly captures use `--source weekly`. Because the source differs, Postgres `ON CONFLICT (origin_key) DO NOTHING` will not block a weekly capture of an item Sumeet already `dismissed`, deferred (`later`), or has an open `needs_you` entry for under a thread-ID source. Step 4 says *"First check `lor work list --all` for the same work under another name"* and *"Everything else follows the queue rules in the nightly's step 11, apart from the substantial work below"*, which does not explicitly prohibit capturing a `--source weekly` `ready` entry (small fix or substantial) when the same work already exists under any source as `dismissed`, `later`, `needs_you`, `ready`, or `running`.
2. **Stalled work merging unapproved features or direction changes:** Step 5 bullet 1 (*"Stalled work he already asked for: get it moving again, and finish it under its project's rules (`--basis requested`)"*) is excluded from *"All but the first use `--basis investigation`, and their `--why` starts with 'For Sumeet to look at.' They stay on a branch, unmerged, until he picks one."* Under **The one rule**, finishing under a project's rules means merging and pushing to `main`/`master`. However, both `docs/v2-product-engineering-spec.md` (this diff) and Sumeet's decision in thread `132a4f1a` draw the line that new features and changes of direction stay on a branch until he picks one. Step 5 bullet 1 neither defines what proves Sumeet asked for the work (vs. an agent-filed tracker item or an unapproved `proposed` queue entry) nor requires checking that no live thread holds the branch or that new features/migrations/direction changes still stay unmerged on a branch.

Fix Step 4 to state explicitly that any work already present in `lor work list --all` under another source as `dismissed`, `later`, `needs_you`, `ready`, or `running` must not be re-captured under `weekly` (and if a stale `proposed` duplicate exists under a thread ID, record it in `topics/weekly-review`). Fix Step 5 bullet 1 to require verified owner authorization (and no active thread holding the work) and keep stalled new features, migrations, or direction changes on a branch (`"For Sumeet to look at."`) rather than merging automatically.

## Finding 4: Important: Step 1 contradicts the intro's "leave T3 threads alone" and risks double-acting on Sumeet's replies or miscounting open "For Sumeet to look at" threads

Recommendation: fix now

In `src/db/pages/agent.md`:
1. The Weekly review intro states: *"T3 threads belong to the nightly, so leave them alone, except last week's `Weekly` thread."* Yet Step 5 and **Queued work, unattended** have substantial jobs leave their **`Work:` threads** open for Sumeet, and Step 1 instructs: *"Collect what the queued jobs produced. Count the things you gave him that he has neither answered nor settled: each one still worth his time takes one of this week's five places."* Because the intro forbids reading other T3 threads, the weekly run cannot check the `worker_thread`s of last week's `"For Sumeet to look at"` jobs (from `lor work list --all`) to see whether Sumeet answered or settled them, so unanswered `"For Sumeet to look at"` threads will not count against the five-item cap and will accumulate.
2. Step 1 says *"Act on what Sumeet answered"* in last week's `Weekly` thread. Because `Weekly` is a live T3 thread, replying to it during the week runs a turn in that thread immediately, which may already have acted on his answer. Without saying to act only on answers not yet handled there—and only via record updates or queueing, never fixing or building directly—Step 1 risks repeating actions and conflicts with the intro's *"fixes or builds nothing itself"*.
3. Minor first-run note: `topics/weekly-review` does not exist yet (`lor page read topics/weekly-review --md` exits 5), so Step 6's *"Rewrite `topics/weekly-review`"* needs `lor page create` on the first run and `lor page update` thereafter (and Step 1 should query `t3_thread_list` without `settled: false` to find last week's `Weekly` thread if Sumeet already settled it).

Fix the intro and Step 1 to permit reading (not settling) the `worker_thread`s of last week's `"For Sumeet to look at"` jobs to check whether Sumeet answered or settled them, clarify that *"Act on what Sumeet answered"* skips replies already handled in that thread and only changes records or queues work, and note create-if-missing for `topics/weekly-review`.

## Finding 5: Useful: Step 3 conflates `atelier close` with `atelier drop`, omits label-replacement semantics, and `--source weekly` renders a broken thread link in the UI

Recommendation: defer

Three smaller rough edges verified against `atelier 0.13.0` and the LoR UI that are worth tightening alongside or after the fixes above:
- **Close vs. drop:** Step 3 bullet 1 says *"Close what is done or no longer true, and merge duplicates into the clearest one. Give the proof you checked yourself in the reason"*. In `atelier 0.13.0`, `atelier close <ID> "<result>"` marks an open item `status: done` (for work already done), whereas `atelier drop <ID> --reason "<why>"` marks it `status: dropped` (for items no longer true or duplicates). Naming both avoids recording obsolete/duplicate items as `done`.
- **Removing `needs-human` without wiping other labels:** Many `needs-human` items across the six repos carry additional labels (e.g., `astromech-t8hg`, `lor-dinh`, `worldcrafter-76it`). `atelier set <ID> --labels` replaces the entire label list (`""` clears all labels), so keeping non-`needs-human` labels is worth a brief note.
- **UI rendering of `--source weekly`:** In `src/components/assistantClient.ts:229` and `src/components/AssistantWorkCard.tsx:58-63`, `threadHref("weekly")` turns `"weekly"` into a clickable `t3-thread://v1/weekly` link (`Source thread weekly`) next to the real `Origin` link (`source_link`), because `source_link` does not contain `"weekly"`. Worth filtering non-thread sources in the card or accepting that link as cosmetic for now.
