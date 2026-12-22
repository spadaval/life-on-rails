import { topic } from "../../scripts/lor-topic.js";
import { backupDatedVault } from "../../scripts/dated-backup.js";
import { backupPostgres } from "../../scripts/backup-postgres.js";
import { deleteIntent } from "../../src/server/intents.js";
import { getIntentDetail, getProjectCards, taskContextMarkdown } from "../../src/server/graph.js";
import { listPeople } from "../../src/server/people.js";
import { beginWork, reserveWork } from "../../src/server/work.js";
import { getNotes } from "../../src/server/memory/notes.js";
import { installPageServing } from "../../src/server/memory/pageServing.js";
import { verifySubjectControl } from "../../src/server/memory/subjectControl.js";
import { mergeEntities, showEntity, updateEntity, upsertEntity } from "../../src/server/memory/entities.js";
import { createPage, createPageInTransaction, listOrdinaryPages, pageHistory, readPage, setInDigest, updatePage, updatePageInTransaction } from "../../src/server/memory/pages.js";
import { beforeAll, beforeEach, afterEach, afterAll, it, expect } from "vitest";
import { lookupSubjects } from "../../scripts/subject-links.js";
import { DatedWriter, DATED_CONFIRMATION } from "../../scripts/dated-writer.js";
import { createDatedFiles, datedFileStatus, FILE_RESOLUTION } from "../../scripts/dated-files.js";
import { cp, readFile, writeFile } from "node:fs/promises";
import { execFile, fork } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { promisify } from "node:util";
import type postgres from "postgres";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { InstalledTopicWriter as Topic, createTopicFiles, captureTopicVault, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
import { verifyHistory, verifySqlGroup, type GroupControl } from "../../scripts/page-backup-history.js";
import {
  ADMISSION_CONFIRMATION, SUBJECT_CONFIRMATION, discoverTopicEvidence, saveAdmission, topicPath, type SubjectAdmission,
} from "../../scripts/topic-admission.js";
import { agent, clean, checkedDatabase, daySlug, topicSlug } from "./fixture.js";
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

it.each(["ordinary", "subject"])("requires a matched backup when a dated command sees %s topics", async kind => {
  if (kind === "subject") await approve(await f.inspectSubjects());
  const before = await status(), destination = path.join(f.root, "incomplete");
  await expect(backupDatedVault({ ...f.options, prefix: "Journal" }, destination))
    .rejects.toThrow(/matched backup/);
  await expect(readFile(path.join(destination, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await status()).toEqual(before);
});

it.each(["after-journal", "after-ref"])("keeps a session, an earlier edit receipt and both bindings at %s", async stop => {
  const [p] = await db`SELECT head_version FROM page WHERE slug = ${topicSlug}`;
  const edit = { slug: topicSlug, body: "Before admission", base: p!.head_version, ...agent };
  await f.legacy.update(edit, "earlier");
  await f.legacy.beginSession(topicSlug, edit.base + 1, "local-session");
  const approval = await f.inspectSubjects(), added = await approve(approval);
  const interrupted = await PageWriter.open({ ...f.core, boundary: async point => {
    if (point === stop) throw Error("interrupted");
  } });
  const change = { slug: slugs.project, body: "New words", base: 4, ...agent };
  try {
    await expect(interrupted.update(edit, "earlier")).rejects.toMatchObject({ code: "already-published" });
    await expect(interrupted.update(change, "second")).rejects.toMatchObject({ code: "publication-pending" });
  } finally { await interrupted.close(); }
  const pending = await status();
  expect(pending.heads).toHaveLength(stop === "after-journal" ? 2 : 1);
  expect(pending.projected).toBe(added.revision);
  expect(await approve(approval)).toEqual(added);
  expect(await status()).toEqual(pending);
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
  "after-prepare", "before-displace", "after-displace", "before-link", "after-link", "after-unlink", "after-file-state", "after-files", "after-projection", "after-commit"])(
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
        if (point === "before-displace" || point === "after-displace") {
          const view = () => datedFileStatus({ ...f.options, expanded: true, group: "topic" });
          await expect(PageWriter.resumeAdmission(f.core, a)).rejects.toThrow();
          await expect(PageWriter.admissionFiles(f.core, { ...a, operationId: "other" }, view)).rejects.toThrow();
          const observed = await PageWriter.admissionFiles(f.core, a, view);
          await PageWriter.admissionFiles(f.core, a, () =>
            createTopicFiles({ ...f.options, expanded: true }).resolve(observed.observed, FILE_RESOLUTION));
          expect((await view()).recovery.some(item => item.body === "Keep the pilot's local draft\r\n")).toBe(true);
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
  await Promise.race([ready, older]);
  const attempt = expect(approve(a)).rejects.toThrow();
  try {
    // Observe the wait itself, without assuming a particular machine speed.
    await waitForPublisher();
  } finally { release(); await older; }
  await attempt;
  expect((await status()).format).toBe(2);
});

const settings = () => ({
  DATABASE_URL: source, LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository,
  LOR_TOPIC_PREFIX: f.options.prefix, LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository,
  LOR_DATED_PREFIX: "Journal",
});
const unsupported = { code: "installed-topic-serving-unavailable" };

it("refuses ordinary, partial, helper and operational access before a stale binding or editor can escape", async () => {
  const config = settings();
  const warm = installPageServing(db, config);
  const slug = slugs.person;
  try {
    expect((await readPage(db, topicSlug)).slug).toBe(topicSlug);
    expect((await readPage(db, daySlug)).slug).toBe(daySlug);
    expect((await readPage(db, slug)).entity_id).toBe(ids.person);
    const before = await record();
    await approve(await f.inspectSubjects());
    await expect(warm.writer.read(async () => null, slug)).rejects.toMatchObject(unsupported);
    for (const target of [topicSlug, daySlug]) {
      await expect(warm.writer.update({ slug: target, base: 4, body: "Old handle", ...agent }, "old-handle"))
        .rejects.toMatchObject(unsupported);
    }
    await expect(getNotes(db, { slug })).rejects.toMatchObject(unsupported);
    await expect(readPage(db, slug)).rejects.toMatchObject(unsupported);
    await expect(getNotes(peer, { slug })).rejects.toMatchObject(unsupported);
    await expect(readPage(peer, "inbox")).rejects.toMatchObject(unsupported);
    const change = { slug, body: "stale", base: 1, ...agent };
    const outside = { slug: "generated/duplicate", title: "New", body: "", entityId: ids.person, ...agent };
    for (const request of [
      () => listPeople(db), () => getProjectCards(db, { nodes: [], links: [] }),
      () => getIntentDetail(db, ids.project), () => taskContextMarkdown(db, ids.project),
      () => showEntity(db, ids.person), () => updateEntity(db, ids.person, { name: "Hidden" }),
      () => upsertEntity(db, { name: "Fictional person", kind: "person" }),
      () => deleteIntent(db, ids.project), () => mergeEntities(db, ids.other, ids.person, "test"),
      () => createPage(db, outside), () => db.begin(tx => createPageInTransaction(tx, outside)),
      () => updatePage(db, change), () => setInDigest(db, slug, true), () => pageHistory(db, slug),
      () => reserveWork(db), () => beginWork(db, {}), () => backupPostgres(config),
      () => db.begin(tx => updatePageInTransaction(tx, change)), () => listOrdinaryPages(db),
    ]) await expect(request()).rejects.toMatchObject(unsupported);
    await expect(topic(["status"], config, ["lor-topic"], true)).rejects.toThrow();
    expect(await record()).toEqual(before);
    expect((await status()).format).toBe(4);
  } finally { await warm.close(); }
});

it("uses the caller's only pool slot and independent probe, never a control row as the locator", async () => {
  await approve(await f.inspectSubjects());
  async function probe() {
    return db.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(190027,1)`;
      return verifySubjectControl(db, tx);
    });
  }
  await expect(probe()).rejects.toThrow();
  const wrong = installPageServing(db, { ...settings(), DATABASE_URL: process.env.LOR_TOPIC_TARGET_URL! });
  try { await expect(probe()).rejects.toThrow(); } finally { await wrong.close(); }
  const right = installPageServing(db, settings());
  try {
    const verified = await probe();
    expect(verified.links.size).toBe(3);
    expect(verified.evidence.transitions).toEqual([]);
    await db`ALTER TABLE public.page DISABLE TRIGGER lor_topic_guard`;
    await expect(probe()).rejects.toThrow();
    await PageWriter.restoreGuards(f.core, TOPIC_CONFIRMATION);
    expect((await probe()).links.size).toBe(3);
  } finally { await right.close(); }
  await expect(probe()).rejects.toThrow();
});

it("requires enforceable keys and strict checks even if the stored links still agree", async () => {
  await approve(await f.inspectSubjects());
  const tests = [
    "ALTER TABLE lor_topic_writer.control ALTER COLUMN origin_database DROP NOT NULL",
    "ALTER TABLE lor_topic_writer.control ALTER COLUMN format DROP NOT NULL",
    "ALTER TABLE lor_topic_writer.admission ALTER COLUMN evidence DROP NOT NULL",
    "ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT admission_format_check",
    "ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT admission_pkey",
    "ALTER TABLE lor_topic_writer.member DROP CONSTRAINT member_slug_key",
    "ALTER TABLE public.page DROP CONSTRAINT page_entity_id_unique",
    "ALTER TABLE public.page DROP CONSTRAINT page_intent_id_unique",
    "ALTER TABLE public.page DROP CONSTRAINT page_slug_unique",
    "ALTER TABLE public.page DROP CONSTRAINT page_one_subject",
    "ALTER TABLE public.page DROP CONSTRAINT page_entity_id_entity_id_fk",
    "ALTER TABLE public.page DROP CONSTRAINT page_intent_id_intent_id_fk",
    "ALTER TABLE public.page DROP CONSTRAINT page_entity_id_entity_id_fk, " +
      "ADD FOREIGN KEY (entity_id) REFERENCES public.entity(id) ON DELETE CASCADE",
    "ALTER TABLE public.page DROP CONSTRAINT page_one_subject, " +
      "ADD CHECK (num_nonnulls(entity_id, intent_id) <= 1) NOT VALID",
  ];
  for (const ddl of tests) {
    await db.begin(async tx => {
      await tx.unsafe(ddl);
      await expect(discoverTopicEvidence(tx), ddl).rejects.toThrow();
      throw new Error("undo fixture damage");
    }).catch(err => { if (err.message !== "undo fixture damage") throw err; });
  }
  expect((await evidence()).links.size).toBe(3);
});
async function waitForPublisher() {
  await expect.poll(async () => {
    const [row] = await db`SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
      AND application_name = 'lor-topic-trial' AND wait_event_type = 'Lock') AS blocked`;
    return row?.blocked;
  }, { timeout: 10_000 }).toBe(true);
}

// Stand in for a later committed SQL-only operation. Only tests may construct
// these rows directly. No production merge/delete is enabled by this release.
it("replays a pending text save onto a transferred link without borrowing the original approval", async () => {
  const a = await f.inspectSubjects(), first = await approve(a), slug = slugs.person;
  const change = { slug, body: "Published before transfer", base: 4, ...agent };
  const writer = await PageWriter.open({ ...f.core, boundary: async point => {
    if (point === "after-ref") throw Error("stopped after Git");
  } });
  try {
    await expect(writer.update(change, "move")).rejects.toMatchObject({ code: "publication-pending" });
  } finally { await writer.close(); }
  const pendingHead = (await status()).revision;
  expect(pendingHead).not.toBe(first.revision);
  await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(190027,1)`;
    const proof = await discoverTopicEvidence(tx);
    const e = proof.evidence;
    if (!e || e.format !== 2) throw Error("missing subject evidence");
    const page = a.additions.find(p => p.slug === slug)!;
    const from = page.subject;
    const to = (await lookupSubjects(tx, [{ table: "entity", id: ids.other }], true)).get("entity/" + ids.other)!.subject;
    if (from.table !== "entity" || to.table !== "entity") throw Error("expected people");
    e.transitions.push({ installation: e.installation, approvalPin: a.pin, pageId: page.id, from, to,
      kind: "transfer", revision: 1 });
    await tx`SELECT set_config('lor_topic_writer.writing', txid_current()::text, true)`;
    await tx`UPDATE page SET entity_id = ${ids.other} WHERE id = ${page.id}`;
    await tx`SELECT set_config('lor_topic_writer.writing', '', true)`;
    await saveAdmission(tx, e, 4);
    await tx`DELETE FROM entity WHERE id = ${ids.person}`;
  });
  expect((await status()).revision).toBe(pendingHead);
  expect((await record()).pages.find(p => p.slug === slug)).toMatchObject({ entity_id: ids.other, body: "Second" });
  expect(await approve(a)).toEqual(first);
  const resumed = await PageWriter.open(f.core);
  try {
    await resumed.ensureFresh();
    await expect(resumed.update(change, "move")).rejects.toMatchObject({ code: "already-published" });
    expect((await record()).pages.find(p => p.slug === slug)).toMatchObject({ entity_id: ids.other, body: change.body });
    expect((await status()).evidence?.records[0]?.approval).toEqual(a);
    const proof = await offline();
    expect(proof.head.snapshot.pages.find(p => p.slug === slug)).toMatchObject({ entity_id: null, body: change.body });
    await resumed.reverse();
    expect((await record()).pages.find(p => p.slug === slug)?.entity_id).toBe(ids.other);
  } finally { await resumed.close(); }
});

it("requires an offline matched set before any rebuild writes, even on a fresh journal clone", async () => {
  const targetUrl = process.env.LOR_TOPIC_TARGET_URL!;
  expect(targetUrl).not.toBe(source);
  const target = await checkedDatabase(targetUrl);
  const repository = path.join(f.root, "restored");
  try {
    await clean(target);
    const before = await status(), datedBaseline = (await f.dated.status()).baseline!;
    await approve(await f.inspectSubjects());
    await cp(f.options.repository, repository, { recursive: true });
    const dates = { databaseUrl: targetUrl, repository, prefix: "Journal", files: createDatedFiles({ repository, prefix: "Journal" }) };
    const dated = await DatedWriter.rebuild(dates, datedBaseline, DATED_CONFIRMATION);
    await dated.close();
    const sql = await target.begin(tx => readSnapshot(tx));
    const files = () => Promise.all([".git/lor-topic-writer.json", ".git/lor-topic-files/state.json",
      "Wiki/authored/" + slugs.person + ".md"].map(name => readFile(path.join(repository, name))));
    const initial = await files();
    await expect(Topic.rebuild({ ...f.options, databaseUrl: targetUrl, repository }, before.baseline!,
      TOPIC_CONFIRMATION, { databaseUrl: source, repository: f.options.repository })).rejects.toThrow(/matched backup/);
    expect(await files()).toEqual(initial);
    expect(await target.begin(tx => readSnapshot(tx))).toEqual(sql);
    expect((await target`SELECT to_regnamespace('lor_topic_writer') IS NULL AS absent`)[0]!.absent).toBe(true);
  } finally { await clean(target); await target.end(); }
});

it.each(["text save", "physical delete", "older reader"])("requires a drain before reservation with a competing %s", async operation => {
  const a = await f.inspectSubjects();
  let hold!: () => void, finish!: () => void;
  const ready = new Promise<void>(resolve => hold = resolve), released = new Promise<void>(resolve => finish = resolve);
  const older = peer.begin(async tx => {
    if (operation === "text save") {
      await updatePageInTransaction(tx, { slug: slugs.person, body: "Written by another client", base: 4, ...agent });
    } else if (operation === "physical delete") {
      await tx`DELETE FROM intent WHERE id = ${ids.project}`;
    } else await tx`SELECT 1`;
    hold();
    await released;
  });
  await Promise.race([ready, older]);
  const attempt = approve(a);
  const denied = expect(attempt).rejects.toThrow();
  try {
    if (operation === "older reader") await denied;
    else await waitForPublisher();
  } finally { finish(); await older; await denied; }
  expect((await status()).format).toBe(2);
  expect((await db`SELECT to_regclass('lor_topic_writer.admission') IS NULL AS absent`)[0]!.absent).toBe(true);
  const result = (await record()).pages;
  if (operation === "text save") expect(result.find(p => p.slug === slugs.person)?.body).toBe("Written by another client");
  if (operation === "physical delete") expect(result.find(p => p.slug === slugs.project)?.intent_id).toBeNull();
});
