---
schema: atelier.review
schema_version: 3
round: 2
commit: 9612de5e0eba9bf61e524dbf335cafcf13b7ae1c
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A7d21cc60-cfff-4853-8b7a-8abad788f487
model: null
verdict: approve
created_at: 2026-12-20T10:46:08.635Z
---

## Summary

Independently reviewed `main...9612de5e0eba9bf61e524dbf335cafcf13b7ae1c` (including all post-round-1 commits `12e5bef3`, `1b9a725e`, `d8e7d602`, `db72461c`, and `ee8f059c`) against `.atelier/items/lor-prmg/item.md`, `.atelier/missions/lor-ovu6/decisions.md`, and `.atelier/items/lor-prmg/reviews/1-hgb6.md`. Inspected all changed scripts, serving gates, docs, and tests, verified diff whitespace cleanliness (`git diff --check`) and absence of private host paths, and executed local TypeScript checking plus all 10 affected Vitest suites serially with a private temporary `$HOME`, restricted `$PATH`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, and the three disposable synthetic PG18 databases on `$PGHOST`:

- Local TypeScript check (`tsc --noEmit`): passed.
- `vitest.config.ts`: 52 files, 472 tests passed.
- `vitest.installed-topic-writer.config.ts`: 4 files, 140 tests passed (including 59 admission tests and the new enrollment directory identity tests in `tests/installed-topic-writer/writer.test.ts`).
- `vitest.installed-page-serving.config.ts`: 2 files, 38 tests passed.
- `vitest.page-backup.config.ts`: 2 files, 64 tests passed.
- `vitest.page-archive.config.ts` (immediately after backup): 2 files, 34 tests passed.
- `vitest.dated-writer.config.ts`: 6 files, 110 tests passed.
- `vitest.topic-writer.config.ts`: 2 files, 27 tests passed.
- `vitest.mixed-page-writer.config.ts`: 3 files, 37 tests passed.
- `vitest.mixed-page-recovery.config.ts`: 1 file, 1 test passed.
- `vitest.topic-memory.config.ts`: 1 file, 21 tests passed.
- Independent synthetic probes against the disposable source PG18 database verified: outside-checkout `scripts/topic-pages.ts` admission CLI commands (`inspect-admission`, `approve-admission`, `admission-status`) as documented in `docs/topic-admission.md`; installed-symlink `scripts/lor-topic.mjs` runtime refusal diagnostic on format 3; and `captureNote` (`src/server/noteCapture.ts`) on a saturated `max: 1` pool against a pending format 3 installation while the topic advisory lock is held by another transaction.

Did not run `tests/note-capture/run.sh` (which provisions its own temporary cluster) or any production build, live service, or phone rehearsal.

Both round 1 fix-now findings (`1-hgb6.1` and `1-hgb6.2`) are fixed cleanly, and the deferred round 1 note (`1-hgb6.3`) plus additional interrupted-admission and initial-enrollment hardening (`enrollmentState`, SQL-only restore refusal, moved private/working directory preservation, prior-approval replay during a pending follow-up admission, and rewound-ref refusal) hold under inspection and testing. No new blocking or non-blocking findings were identified.

## Finding 1: Important: Interim lor-topic refusal test fails at CLI argument parsing before reaching the format 3 gate
Recommendation: fix now
Was: 1-hgb6.1
Response: fixed in 12e5bef3942c503bcb16070ac7498f74e777f5f7
Now: fixed
Verified in `tests/installed-topic-writer/admission.test.ts`: both `scripts/lor-topic.mjs --test-config <config> status` and `scripts/backup-postgres.sh` now succeed against the format 2 baseline with valid synthetic configuration before admission, then fail with their runtime refusal diagnostics (`file or writer check refused` and `backup refused`) across pending, settled, and cancelled format 3 traces while leaving existing backups and `COMPLETE.json` intact without creation or rotation. Independent installed-symlink probing also confirmed the runtime refusal diagnostic.

## Finding 2: Important: validateTopicEvidence accepts falsy invalid recoveryFormat values and bypasses pending-admission backup refusal
Recommendation: fix now
Was: 1-hgb6.2
Response: fixed in 12e5bef3942c503bcb16070ac7498f74e777f5f7
Now: fixed
Verified in `scripts/topic-admission.ts` (lines 96, 102, and 119): all three checks now compare `recoveryFormat === undefined`, and `tests/topic-admission.test.ts` covers invalid falsy values (`""` and `0`) on format 2, format 3, and pending format 3 as well as pending admission with `"lor-page-backup-2"`.
