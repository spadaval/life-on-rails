---
schema: atelier.review
schema_version: 3
round: 1
commit: c0e6f4820104a1c06e81325223f63ba1d38ee8d6
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A3932aa1d-fe08-4f4e-8fd7-ea94340f7599
model: null
verdict: changes
created_at: 2026-12-20T09:39:21.241Z
---

## Summary

Independently reviewed `main...c0e6f4820104a1c06e81325223f63ba1d38ee8d6` against `.atelier/items/lor-prmg/item.md` and `.atelier/missions/lor-ovu6/decisions.md`, inspecting every changed script, serving gate, test and doc file, checking whitespace/diff cleanliness, and running local typecheck plus serial synthetic PG18 verification using private temporary `$HOME`, restricted `$PATH`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, and the three dedicated synthetic databases on `$PGHOST`:

- Local TypeScript check (`tsc --noEmit`): passed.
- Pure unit suite (`vitest.config.ts`, including `tests/topic-admission.test.ts`): 51 files, 467 tests passed.
- Installed topic writer suite (`vitest.installed-topic-writer.config.ts`: `admission.test.ts`, `writer.test.ts`, `helper.test.ts`, `interruptions.test.ts`): 4 files, 121 tests passed.
- Installed page serving (`vitest.installed-page-serving.config.ts`): 2 files, 38 tests passed.
- Scheduled backup and recovery (`vitest.page-backup.config.ts`): 2 files, 57 tests passed.
- Offline page archive immediately after backup (`vitest.page-archive.config.ts`): 2 files, 34 tests passed.
- Independent synthetic probes against the source PG18 database covering: pre- vs post-admission `scripts/lor-topic.mjs` (both the test's invocation and valid `--test-config` / installed-symlink invocations) and `scripts/backup-postgres.sh`, previously opened `installPageServing` and `PageWriter` handles, journal and root-guidance independence, unselected neighbor SQL writes, pending journal refusal without repair, multi-page admission file-race recovery, `resolveFiles` on a nested addition, lost-reply replay after a second admission, and `validateTopicEvidence` boundary inputs.

Did not run `vitest.dated-writer.config.ts`, `vitest.topic-writer.config.ts`, or `vitest.mixed-page-writer.config.ts` directly.

### Size

- **Complexity:** high — introduces SQL format 3 admission state, a durable reservation/resume/cancellation/file-recovery protocol, shared wire contracts (`validateTopicEvidence`, `discoverTopicEvidence`, `validateTopicTransition`, `topicPath`), dual protected subtrees, and interim fail-closed gates across serving, CLI and backup.
- **Value:** high — directly implements the mission's core requirement to admit reviewed existing notes into the installed topic history without losing SQL versions, racing competing writers, or disturbing the journal.
- **Risk of merging it:** high — flaws in reservation locking, crash recovery, shared format/history validators, or interim refusal gates risk silent data loss, stale serving, or broken downstream integrations (though this intermediate revision is explicitly gated and documented as non-deployable until the three dependents land).

The scope is well matched to the outcome: the core protocol, ordered locks, SQL format 3 upgrade, crash-recovery boundaries, and shared contracts are sound, and no part should be shrunk or rejected. Two targeted issues need fixing before merge: a broken proof for the `lor-topic` interim refusal gate and a falsy-input bypass in `validateTopicEvidence`.

## Finding 1: Important: Interim lor-topic refusal test fails at CLI argument parsing before reaching the format 3 gate

Recommendation: fix now

The Done when line requires: *"Show interim refusal in pageServing, client, getNotes including fallback, lor-topic and backup-postgres.sh with valid settings and real calls."*

In `tests/installed-topic-writer/admission.test.ts` (line 189), the test runs:

```ts
await expect(exec(process.execPath,[path.resolve("scripts/lor-topic.mjs"),"status"],{cwd:f.root,env:{...process.env,...settings}})).rejects.toThrow();
```

Because `scripts/lor-topic.mjs` is invoked directly (not through a symlink) and without `--test-config <file>`, `scripts/lor-topic.mjs` (lines 25-30) immediately throws `"explicit synthetic configuration required"` and exits 1 with `"lor-topic: configuration or invocation refused; use --help. Source commands require --test-config and disabled jobs/env/boot."` before importing `scripts/lor-topic.ts` or executing `refuseTopicExtension`. Reproducing that exact command before admission (on a healthy format 2 installation) already fails with exit code 1 for the same reason, so the assertion would pass even if the temporary gate in `scripts/lor-topic.ts` were removed.

Similarly, the `scripts/backup-postgres.sh` check in the same test (`tests/installed-topic-writer/admission.test.ts`, lines 190-191) does not verify a pre-admission success baseline or that existing backups are preserved without creation or rotation on refusal (unlike `tests/installed-topic-writer/writer.test.ts`).

Independent probing confirmed that both product gates work when called with valid settings (valid `--test-config` or installed symlink for `scripts/lor-topic.mjs`, and `scripts/backup-postgres.sh` both succeed on format 2 and refuse through `refuseTopicExtension` on format 3 pending, settled and cancelled traces without writing another backup). Update the test to use valid settings that pass on format 2 first, assert `lor-topic`'s runtime refusal diagnostic (not the CLI configuration error) across pending/settled/cancelled traces, and verify `backup-postgres.sh` creates no new backup set or rotation when refused.

## Finding 2: Important: validateTopicEvidence accepts falsy invalid recoveryFormat values and bypasses pending-admission backup refusal

Recommendation: fix now

The Done when line requires: *"Supply `validateTopicEvidence` and replace the SQL constraint on the first reservation. Test all supported versions and invalid pairs in the accepted formats."*

In `scripts/topic-admission.ts`, the `group: "dated"` branch checks `recoveryFormat === undefined` (line 91), so invalid falsy values like `""` and `0` are rejected. However, the topic format 2 and format 3 branches use truthiness checks instead:

- `scripts/topic-admission.ts` line 96: `(!recoveryFormat || recoveryFormat === "lor-page-backup-1")`
- `scripts/topic-admission.ts` line 102: `(!recoveryFormat || recoveryFormat === "lor-page-backup-2")`
- `scripts/topic-admission.ts` line 119: `need(!recoveryFormat || !e.pending, "pending admission cannot be backed up")`

Because `TopicEvidenceInput.recoveryFormat` is typed `string | number | undefined`, passing `recoveryFormat: ""` or `recoveryFormat: 0` (for example, from missing or malformed recovery metadata in an offline validator using this shared contract) is silently accepted for format 2, format 3, and even a pending format 3 reservation—bypassing both the recovery-set format check and the pending-admission backup refusal. In addition, `tests/topic-admission.test.ts` does not test a pending reservation with `recoveryFormat: "lor-page-backup-2"` (the fourth row of the accepted storage formats table in `.atelier/missions/lor-ovu6/decisions.md`).

Replace `!recoveryFormat` with `recoveryFormat === undefined` on lines 96, 102 and 119 of `scripts/topic-admission.ts`, and add assertions in `tests/topic-admission.test.ts` covering pending admission with `"lor-page-backup-2"` as well as invalid falsy `recoveryFormat` values (`""`, `0`).

## Finding 3: Useful: Replaying a completed admission after a later admission returns current settled members instead of the prior result

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in 12e5bef3 and d8e7d602. The regression replays the original revision and membership even during a later pending publication. Separate checks cover the unselected neighbor, interrupted journal and a nested file conflict.

In `scripts/page-writer-core.ts` (lines 629-632), when `resumeAdmission` matches an already-completed approval record `prior`, it returns `{ operationId: approval.operationId, revision: prior.child, members: e.settled }`. If a second disjoint admission has subsequently completed, replaying the first approval returns `prior.child` paired with the newer `e.settled` (including the second admission's pages) rather than the prior result's membership (`members(chain.get(prior.child)!.snapshot)`).

Separately, while independent probes confirmed the underlying code handles all three cases properly, `tests/installed-topic-writer/admission.test.ts` does not directly exercise an SQL edit on the unselected `projects/neighbor` page after admission, a pending journal publication during `inspectAdmission`/`approveAdmission`, or `resolveFiles` on a nested addition (`drafts/walks/coast`, as distinct from `topics/airship` after cancellation).
