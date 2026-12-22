import { beforeAll, beforeEach, afterEach, afterAll, it, expect } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { execFile, fork } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { promisify } from "node:util";
import type postgres from "postgres";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { InstalledTopicWriter as Topic, captureTopicVault, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
import { verifyHistory, verifySqlGroup, type GroupControl } from "../../scripts/page-backup-history.js";
import {
  ADMISSION_CONFIRMATION, SUBJECT_CONFIRMATION, discoverTopicEvidence, topicPath, type SubjectAdmission,
} from "../../scripts/topic-admission.js";
import { agent, checkedDatabase, topicSlug } from "./fixture.js";
import { subjectFixture, subjectIds as ids, subjectSlugs as slugs } from "./subject-fixture.js";

const source = process.env.LOR_TOPIC_SOURCE_URL!;
let db: postgres.Sql, peer: postgres.Sql, f: Awaited<ReturnType<typeof subjectFixture>>;
beforeAll(async () => { db = await checkedDatabase(source); peer = await checkedDatabase(source); });
beforeEach(async () => { f = await subjectFixture(db, source); });
afterEach(async () => { await f.close(); });
afterAll(async () => { await db.end(); await peer.end(); });
const record = () => db.begin(tx => readSnapshot(tx));
const evidence = () => db.begin(tx => discoverTopicEvidence(tx));
const status = () => PageWriter.admissionStatus(f.core);
const file = (slug: string) => f.options.repository + "/" + topicPath("Wiki", slug);
const approve = (a: SubjectAdmission) => PageWriter.approveAdmission(f.core, a, SUBJECT_CONFIRMATION);
async function offline() {
  const proof = await evidence();
  const capture = await captureTopicVault({ ...f.options, expanded: true });
  const control = proof.control as GroupControl;
  const history = await verifyHistory(f.options.repository, "Wiki", capture, control, true, proof.evidence, "lor-page-backup-3");
  await db.begin(tx => verifySqlGroup(tx, control, history, true));
  return history;
}

it("publishes the exact linked review and no live binding, preserving the journal and all prior content", async () => {
  const journal = () => Promise.all([".git/lor-dated-files/state.json", ".git/lor-dated-writer.json", "Journal/days/2026-12-01.md"]
    .map(name => readFile(f.options.repository + "/" + name)));
  const prior = await record(), files = await journal(), initial = await status();
  const approval = await f.inspectSubjects(), frozen = structuredClone(approval);
  expect(approval.snapshot.pages.map(p => p.entity_id ?? p.intent_id)).toEqual([ids.person, ids.org, ids.project]);
  const first = await approve(approval);
  expect(first.members).toHaveLength(5);
  expect(approval).toEqual(frozen);
  expect(await record()).toEqual(prior);
  expect(await journal()).toEqual(files);
  expect(await status()).toMatchObject({ ...initial, format: 4, revision: first.revision, projected: first.revision,
    heads: [first.revision], evidence: { format: 2, pending: null, records: [{ approval, child: first.revision }], transitions: [] } });
  const history = await offline();
  expect(history.head.manifest.admission).toEqual(approval);
  expect(history.head.snapshot.pages.every(p => !p.intent_id && !p.entity_id)).toBe(true);
  expect(history.head.snapshot.versions).toHaveLength(10);
  expect((await git(f.options.repository + "/.git", ["rev-parse", first.revision + "^"])).toString().trim()).toBe(approval.parent);
  expect(await readFile(file(slugs.project), "utf8")).toBe("Second");
  await expect(f.legacy.ensureFresh()).rejects.toThrow();
  await expect(Topic.filesStatus(f.options)).rejects.toThrow();
  await db`UPDATE entity SET name = 'Renamed' WHERE id = ${ids.person}`;
  expect(await approve(approval)).toEqual(first);
  expect(await PageWriter.resumeAdmission(f.core, approval)).toEqual(first);
  expect((await evidence()).links.get(f.additions[0]!.id)?.current).toEqual(f.additions[0]!.subject);
});

it("updates, replays and reverses text without replacing the current link or rewriting a receipt", async () => {
  const a = await f.inspectSubjects();
  await approve(a);
  const slug = slugs.person;
  const writer = await PageWriter.open(f.core);
  try {
    const edit = { slug, base: 4, body: "After review", ...agent };
    expect((await writer.update(edit, "edit")).page.entity_id).toBe(ids.person);
    await expect(writer.update(edit, "edit")).rejects.toMatchObject({ code: "already-published" });
    const draft = "Local change 雪\r\n";
    await writeFile(file(slug), draft);
    expect((await writer.importFile(slug, 5, draft, fileDigest(draft), "from-file")).page.entity_id).toBe(ids.person);
    await writer.reverse();
  } finally { await writer.close(); }
  await db`UPDATE page SET entity_id = ${ids.other} WHERE slug = ${slug}`;
  expect((await offline()).head.snapshot.pages.find(p => p.slug === slug)).toMatchObject({ body: "Local change 雪\r\n", entity_id: null });
  expect((await record()).pages.find(p => p.slug === slug)?.entity_id).toBe(ids.other);
});

it.each([2, 3])("upgrades control %i once, including a first cancellation and later unbound admission", async format => {
  const selected = async (slug: string) => {
    const [p] = await db<{ id: string }[]>`SELECT id FROM page WHERE slug = ${slug}`;
    return [{ slug, id: p!.id, purpose: "authored-note" as const }];
  };
  const previous = await Topic.inspectAdmission(f.options, await selected("notes/control"), "earlier");
  let early;
  if (format === 3) {
    early = await Topic.approveAdmission(f.options, previous, ADMISSION_CONFIRMATION);
    await db`INSERT INTO page (id,slug,title,body,head_version)
      VALUES (gen_random_uuid(),'notes/second','Second','Text',1)`;
    await db`INSERT INTO page_version(page_id,version,title,body,via,source_ref,created_at)
      SELECT id,1,title,body,'agent','fiction',updated_at FROM page WHERE slug='notes/second'`;
  }
  const initial = await status(), cancelled = await f.inspectSubjects("cancelled");
  expect(initial.format).toBe(format);
  await expect(PageWriter.approveAdmission({ ...f.core, boundary: async point => {
    if (point === "after-reservation") throw Error("reserved");
  } }, cancelled, SUBJECT_CONFIRMATION)).rejects.toThrow("reserved");
  expect((await status()).evidence?.pending).toEqual(cancelled);
  await expect(db`DELETE FROM intent WHERE id = ${ids.project}`).rejects.toMatchObject({ code: "55000" });
  await expect(db`UPDATE page SET body = 'stale' WHERE slug = ${slugs.person}`).rejects.toMatchObject({ code: "55000" });
  await expect(PageWriter.cancelAdmission(f.core, { ...cancelled, operationId: "wrong" })).rejects.toThrow();
  await PageWriter.cancelAdmission(f.core, cancelled);
  const empty = await evidence();
  expect(empty.format).toBe(4);
  expect(empty.links.size).toBe(0);
  expect(empty.evidence?.records.at(-1)).toEqual({ approval: cancelled, child: null });
  await expect(approve(cancelled)).rejects.toThrow();
  await expect(PageWriter.resumeAdmission(f.core, cancelled)).rejects.toThrow();
  const again = await f.inspectSubjects(), first = await approve(again);
  const later = await PageWriter.inspectAdmission(f.core, await selected(format === 2 ? "notes/control" : "notes/second"), "later");
  const last = await PageWriter.approveAdmission(f.core, later, ADMISSION_CONFIRMATION);
  expect(last.members).toHaveLength(format === 2 ? 6 : 7);
  expect(await approve(again)).toEqual(first);
  if (early) expect(await PageWriter.resumeAdmission(f.core, previous)).toEqual(early);
  const proof = await evidence();
  expect(proof.format).toBe(4);
  expect(proof.evidence?.records.map(r => r.approval.operationId)).toEqual([
    ...(early ? ["earlier"] : []), "cancelled", "admit-subjects", "later",
  ]);
  expect(proof.links.size).toBe(3);
  expect((await offline()).head.manifest.admission).toEqual(later);
});

it("rejects stale review and authority changes without reserving, even if an ID or label matches", async () => {
  const selected = f.additions[0]!, a = await f.inspectSubjects(), statusBefore = await status();
  await expect(PageWriter.approveAdmission(f.core, a, ADMISSION_CONFIRMATION)).rejects.toThrow();
  await expect(PageWriter.approveAdmission({ ...f.core, topic: { ...f.core.topic!, testSubjects: undefined } },
    a, SUBJECT_CONFIRMATION)).rejects.toThrow();
  for (const bad of [
    [{ ...selected, label: "Imposter" }],
    [{ ...selected, subject: { ...selected.subject, kind: "org" as const, table: "entity" as const } }],
    [{ ...selected, subject: { ...selected.subject, table: "intent" as const, kind: "project" as const } }],
    [{ ...selected, slug: "agent" }],
    [{ ...selected, slug: "inbox/note" }],
    [selected, { ...f.additions[1]!, subject: selected.subject }],
  ]) await expect(f.inspectSubjects("bad", bad)).rejects.toThrow();
  await expect(f.inspectSubjects("mixed", [selected, { ...f.additions[1]!, purpose: "working-draft" as never }])).rejects.toThrow();
  await db`UPDATE entity SET name = 'New name' WHERE id = ${ids.person}`;
  await expect(approve(a)).rejects.toThrow();
  await db`UPDATE entity SET name = ${selected.label}, created_at = created_at + interval '1 microsecond' WHERE id = ${ids.person}`;
  await expect(approve(a)).rejects.toThrow();
  await db`UPDATE entity SET created_at = created_at - interval '1 microsecond' WHERE id = ${ids.person}`;
  await db`UPDATE page SET in_digest = true WHERE slug = ${selected.slug}`;
  await expect(approve(a)).rejects.toThrow();
  await db`UPDATE page SET in_digest = false, entity_id = NULL WHERE slug = ${selected.slug}`;
  await expect(approve(a)).rejects.toThrow();
  await db`UPDATE page SET entity_id = ${ids.other} WHERE slug = ${selected.slug}`;
  await expect(approve(a)).rejects.toThrow();
  expect(await status()).toEqual(statusBefore);
  expect(await db`SELECT to_regclass('lor_topic_writer.admission') IS NULL AS absent`).toMatchObject([{ absent: true }]);
});

it("rejects a mismatched current link and a replaced row even when the Git text agrees", async () => {
  const a = await f.inspectSubjects();
  await approve(a);
  await db`UPDATE entity SET created_at = created_at + interval '1 microsecond' WHERE id = ${ids.person}`;
  await expect(status()).rejects.toThrow();
  await db`UPDATE entity SET created_at = created_at - interval '1 microsecond' WHERE id = ${ids.person}`;
  await db`UPDATE entity SET kind = 'org' WHERE id = ${ids.person}`;
  await expect(PageWriter.open(f.core)).rejects.toThrow();
  await db`UPDATE entity SET kind = 'person' WHERE id = ${ids.person}`;
  await db`ALTER TABLE page DISABLE TRIGGER lor_topic_guard`;
  await db`UPDATE page SET entity_id = ${ids.other} WHERE slug = ${slugs.person}`;
  await expect(PageWriter.restoreGuards(f.core, TOPIC_CONFIRMATION)).rejects.toThrow();
  await expect(evidence()).rejects.toThrow();
  await db`UPDATE page SET entity_id = ${ids.person} WHERE slug = ${slugs.person}`;
  await expect(status()).rejects.toThrow();
  await PageWriter.restoreGuards(f.core, TOPIC_CONFIRMATION);
  expect((await status()).format).toEqual(4);
  await db`ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT admission_format_check`;
  await expect(evidence()).rejects.toThrow();
  await expect(PageWriter.restoreGuards(f.core, TOPIC_CONFIRMATION)).rejects.toThrow();
});

it("keeps a session, an earlier edit receipt and both bindings through an interrupted ordinary projection", async () => {
  const [p] = await db`SELECT head_version FROM page WHERE slug = ${topicSlug}`;
  const edit = { slug: topicSlug, body: "Before admission", base: p!.head_version, ...agent };
  await f.legacy.update(edit, "earlier");
  await f.legacy.beginSession(topicSlug, edit.base + 1, "local-session");
  const approval = await f.inspectSubjects(), added = await approve(approval);
  const interrupted = await PageWriter.open({ ...f.core, boundary: async point => {
    if (point === "after-ref") throw Error("interrupted");
  } });
  const change = { slug: slugs.project, body: "New words", base: 4, ...agent };
  try {
    await expect(interrupted.update(edit, "earlier")).rejects.toMatchObject({ code: "already-published" });
    await expect(interrupted.update(change, "second")).rejects.toMatchObject({ code: "publication-pending" });
  } finally { await interrupted.close(); }
  expect(await approve(approval)).toEqual(added);
  expect((await record()).pages.find(p => p.slug === slugs.project)).toMatchObject({ intent_id: ids.project, body: "Second" });
  const writer = await PageWriter.open(f.core);
  try {
    expect((await writer.status()).sessions).toHaveLength(1);
    expect((await record()).pages.find(p => p.slug === slugs.project)).toMatchObject({ intent_id: ids.project, body: "New words" });
    await expect(writer.update(change, "second")).rejects.toMatchObject({ code: "already-published" });
    expect((await offline()).head.manifest.receipts.map(r => r.id)).toEqual(["earlier", "second"]);
    await writer.endSession(topicSlug, "local-session");
  } finally { await writer.close(); }
});

it.each(["before-reservation", "after-reservation", "before-ref", "after-journal", "after-ref",
  "after-prepare", "after-link", "after-file-state", "after-files", "after-projection", "after-commit"])(
  "preserves guarded identity across process death at %s", async point => {
    const a = await f.inspectSubjects(), before = await record(), approvalFile = f.root + "/approval.json";
    await writeFile(approvalFile, JSON.stringify(a), { mode: 0o600 });
    const worker = path.resolve("tests/installed-topic-writer/subject-worker.ts");
    const execArgv = ["--import", import.meta.resolve("tsx")];
    const env = { ...process.env, LOR_ADMISSION_REPOSITORY: f.options.repository, LOR_ADMISSION_APPROVAL: approvalFile };
    const child = fork(worker, [], { execArgv, env: { ...env, LOR_ADMISSION_POINT: point }, stdio: ["ignore", "ignore", "pipe", "ipc"] });
    const exit = once(child, "exit");
    try {
      const response = await Promise.race([once(child, "message"), exit.then(([code]) => { throw Error("worker exited " + code); })]);
      expect(response[0]).toEqual({ point });
    } finally { child.kill("SIGKILL"); await exit; }
    const state = await status();
    if (point === "before-reservation") {
      expect(state.format).toBe(2);
      await approve(a);
    } else {
      expect(state.format).toBe(4);
      await expect(db`UPDATE page SET entity_id = NULL WHERE slug = ${slugs.person}`).rejects.toMatchObject({ code: "55000" });
      if (point !== "after-commit") {
        expect(state.evidence?.pending).toEqual(a);
        const marker = await readFile(f.options.repository + "/.git/lor-topic-writer.json");
        await expect(PageWriter.open(f.core)).rejects.toThrow();
        await expect(Topic.open(f.options)).rejects.toThrow();
        expect(await readFile(f.options.repository + "/.git/lor-topic-writer.json")).toEqual(marker);
        if (!["after-reservation", "before-ref"].includes(point)) {
          await expect(PageWriter.cancelAdmission(f.core, a)).rejects.toThrow();
        }
        await db`UPDATE intent SET title = 'Renamed after review' WHERE id = ${ids.project}`;
      }
      await promisify(execFile)(process.execPath, [...execArgv, worker, "resume"], { cwd: f.root, env });
    }
    const final = await status();
    expect(final.evidence?.pending).toBeNull();
    expect(final.evidence?.records).toEqual([{ approval: a, child: final.revision }]);
    expect(await record()).toEqual(before);
    expect(await readFile(file(slugs.project), "utf8")).toBe("Second");
    expect((await offline()).head.manifest.admission).toEqual(a);
  });

it("serializes with a competing transaction and refuses its stale subject review", async () => {
  const a = await f.inspectSubjects();
  let held!: () => void, release!: () => void;
  const ready = new Promise<void>(resolve => held = resolve), done = new Promise<void>(resolve => release = resolve);
  const older = peer.begin(async tx => {
    await tx`SELECT id FROM entity WHERE id = ${ids.person} FOR UPDATE`;
    held();
    await done;
    await tx`UPDATE entity SET name = 'Competing sync' WHERE id = ${ids.person}`;
  });
  await ready;
  const attempt = expect(approve(a)).rejects.toThrow();
  try {
    // Observe the wait itself, without assuming a particular machine speed.
    await expect.poll(async () => {
      const [row] = await db`SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
        AND application_name = 'lor-topic-trial' AND wait_event_type = 'Lock') AS blocked`;
      return row?.blocked;
    }, { timeout: 10000 }).toBe(true);
  } finally { release(); await older; }
  await attempt;
  expect((await status()).format).toBe(2);
});
