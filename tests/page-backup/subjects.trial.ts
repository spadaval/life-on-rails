import {
  source, recovery, backup, db, target, spare, f, phoneReceipt, options, file, snapshot, inventory, run, output,
  capture, metadata, mutate, refused, admit, sources, inspectedLocale,
} from "./admission-fixture.js";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type postgres from "postgres";
import { it, expect, beforeEach, afterEach } from "vitest";
import { clean, topicSlug, daySlug, agent } from "../installed-topic-writer/fixture.js";
import { seedSubjectNotes, secondContactPage, subjectCore, subjectIds as ids, subjectSlugs as slugs } from "../installed-topic-writer/subject-fixture.js";
import { TOPIC_CONFIRMATION, captureTopicVault } from "../../scripts/installed-topic-writer.js";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { admissionDigest, discoverTopicEvidence, SUBJECT_CONFIRMATION, type SubjectEvidence, type SubjectSelection } from "../../scripts/topic-admission.js";
import { reviewedLinks, subjectTextSnapshot } from "../../scripts/subject-links.js";
import { verifyHistory, type GroupControl } from "../../scripts/page-backup-history.js";
import { dumpSnapshot } from "../../scripts/dated-backup.js";
import { localDatabase } from "../../scripts/page-archive.js";
import { restorePageBackup, verifyPageBackup, validatePageBackup, RESTORE_CONFIRMATION } from "../../scripts/page-backup.js";
import { registerSubjectLocation } from "../../src/server/memory/subjectControl.js";
import { mergeEntities, updateEntity } from "../../src/server/memory/entities.js";
import { deleteIntent } from "../../src/server/intents.js";

const thread = randomUUID();
let additions: SubjectSelection[];
let unregister: (() => void) | undefined;
beforeEach(async () => {
  additions = await seedSubjectNotes(db);
  const settings = {
    DATABASE_URL: source, LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository,
    LOR_TOPIC_PREFIX: "Wiki", LOR_DATED_REPOSITORY: f.options.repository,
  };
  unregister = registerSubjectLocation(db, settings);
});
afterEach(async () => {
  unregister?.();
  await clean(db);
  await db`DELETE FROM observation WHERE payload->>'thread' = ${thread}`;
  await db`DELETE FROM entity WHERE id IN ${db(Object.values(ids))}`;
  await db`DELETE FROM intent WHERE id = ${ids.project}`;
});

async function deny(repository: string, databaseUrl: string) {
  await rename(repository, repository + "-offline");
  sources.names.push(localDatabase(databaseUrl).database);
}

const evidence = (sql: postgres.Sql) => sql.begin(discoverTopicEvidence);
const review = (id: string, rows = additions) => PageWriter.inspectSubjectAdmission(subjectCore(f.options), rows, id);
const approve = async (id: string, rows = additions) => {
  const approval = await review(id, rows);
  const result = await PageWriter.approveAdmission(subjectCore(f.options), approval, SUBJECT_CONFIRMATION);
  return { approval, child: result.revision };
};
async function reserve() {
  const approval = await review("initial-reservation");
  await expect(PageWriter.approveAdmission({ ...subjectCore(f.options), boundary: async p => {
    if (p === "after-reservation") throw Error("Stopped before publication");
  } }, approval, SUBJECT_CONFIRMATION)).rejects.toThrow("Stopped before publication");
  return approval;
}
const merge = () => mergeEntities(db, ids.other, ids.person, thread);

it("restores current links across a pending publication and preserves later SQL after reversal", async () => {
  const core = subjectCore(f.options), cancelled = await reserve();
  await PageWriter.cancelAdmission(core, cancelled);
  const first = await approve("pilot-and-project", additions.filter(a => a.slug !== slugs.org));
  const original = structuredClone(first.approval);
  await updateEntity(db, ids.person, { name: "Renamed pilot" });
  await updateEntity(db, ids.other, { name: "Retained pilot" });
  await f.dated.beginSession(daySlug, 4, "journal-session");
  const journal = "Journal/" + daySlug + ".md", held = "Unpublished session draft\r\n";
  await writeFile(path.join(f.options.repository, journal), held);
  const request = { slug: slugs.person, base: 4, body: "Pending text for the survivor", ...agent };
  let stop = false;
  const paused = await PageWriter.open({ ...core, boundary: async p => {
    if (stop && p === "after-journal") throw Error("Stopped before ref publication");
  } });
  try {
    await paused.beginSession(topicSlug, 4, "topic-session");
    await writeFile(file(topicSlug), held);
    stop = true;
    await expect(paused.update(request, "one-edit")).rejects.toMatchObject({ code: "publication-pending" });
  } finally { await paused.close(); }
  await merge();
  expect(await deleteIntent(db, ids.project)).toEqual({ removed: "deleted" });
  await db`INSERT INTO public.note_receipt(operation_id,inbox_id,request_digest,accepted_version,accepted_at)
    VALUES (${phoneReceipt},${phoneReceipt},${"b".repeat(64)},4,'2026-01-02T04:05:06.654321Z')`;
  const before = await inventory(db), sql = await snapshot(db), status = await PageWriter.admissionStatus(core);
  expect(status.heads).toHaveLength(2);
  const set = await capture(), m = await metadata(set);
  expect(m).toMatchObject({ format: "lor-page-backup-3", topic: { format: 4, origin_database: original.originDatabase },
    admission: { format: 2, originDatabase: original.originDatabase, records: [{ approval: cancelled, child: null }, first],
      transitions: [{ kind: "transfer", revision: 1, admissionCount: 2, from: { id: ids.person }, to: { id: ids.other } },
        { kind: "project-delete", revision: 2, from: { id: ids.project }, to: null }], pending: null } });
  expect(m.admission).toEqual(status.evidence);
  expect(m.topic.admission_digest).toBe(admissionDigest(m.admission));
  expect(await PageWriter.admissionStatus(core)).toEqual(status);
  expect(await inventory(db)).toEqual(before);

  await deny(f.options.repository, source);
  await expect(verifyPageBackup(set)).resolves.toMatchObject({ format: m.format });
  const next = options(), nextCore = subjectCore(next);
  await restorePageBackup(set, next, RESTORE_CONFIRMATION);
  expect(await validatePageBackup(set, next)).toMatchObject({ valid: true, topicActive: true });
  expect(await inventory(target)).toEqual(before);
  expect(await snapshot(target)).toEqual(sql);
  expect(await readFile(file(topicSlug, next.repository), "utf8")).toBe(held);
  expect(await readFile(path.join(next.repository, journal), "utf8")).toBe(held);
  const proof = await evidence(target);
  expect(proof.evidence).toEqual(m.admission);
  expect(proof.control.origin_database).toBe(original.originDatabase);
  expect(proof.control.database_identity).not.toBe(original.originDatabase);
  expect(proof.links.get(first.approval.additions[0]!.id)?.current?.id).toBe(ids.other);
  expect(proof.links.get(first.approval.additions[1]!.id)?.current).toBeNull();
  const files = await captureTopicVault({ ...next, expanded: true });
  const history = await verifyHistory(next.repository, next.prefix, files, proof.control as GroupControl, true, proof.evidence, m.format);
  const published = history.states.get(first.child)!;
  expect(published.manifest.admission).toEqual(original);
  const originalText = subjectTextSnapshot(original.snapshot, reviewedLinks(original));
  const added = new Set(originalText.pages.map(p => p.id));
  expect(published.snapshot.pages.filter(p => added.has(p.id))).toEqual(originalText.pages);
  expect(published.snapshot.versions.filter(v => added.has(v.page_id))).toEqual(originalText.versions);
  expect(first.approval).toEqual(original);
  expect(await target`SELECT id FROM entity WHERE id=${ids.person}`).toHaveLength(0);
  expect(await target`SELECT id FROM intent WHERE id=${ids.project}`).toHaveLength(0);
  const check = () => target`SELECT body, head_version, entity_id FROM page WHERE slug=${slugs.person}`;
  expect(await check()).toMatchObject([{ entity_id: ids.other, head_version: 4, body: "Second" }]);
  const writer = await PageWriter.open(nextCore);
  try {
    await expect(writer.update(request, "one-edit")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
    expect(await check()).toMatchObject([{ entity_id: ids.other, head_version: 5, body: request.body }]);
    await writer.update({ ...request, base: 5, body: "Saved on the copy" }, "copy-edit");
    expect(await check()).toMatchObject([{ entity_id: ids.other, head_version: 6, body: "Saved on the copy" }]);
    expect((await writer.status()).sessions).toMatchObject([{ id: "topic-session" }]);
    const released = file(topicSlug, next.repository);
    await rename(released, path.join(next.repository, "Wiki", "authored", "retained-session.txt"));
    const [head] = await target`SELECT body FROM page WHERE slug=${topicSlug}`;
    await writeFile(released, head!.body);
    await writer.endSession(topicSlug, "topic-session");
    const second = await PageWriter.inspectSubjectAdmission(nextCore, additions.filter(a => a.slug === slugs.org), "one-more");
    expect(second).toMatchObject({ originDatabase: original.originDatabase, subjectRevision: 2 });
    await PageWriter.approveAdmission(nextCore, second, SUBJECT_CONFIRMATION);
    await writer.reverse();
  } finally { await writer.close(); }
  await PageWriter.removeGuards(nextCore, TOPIC_CONFIRMATION);
  const frozen = (await evidence(target)).evidence;
  await target.begin(async tx => {
    await tx`UPDATE page SET entity_id=NULL, body='Later SQL copy', head_version=7, updated_at=now() WHERE slug=${slugs.person}`;
    await tx`INSERT INTO page_version(page_id,version,title,body,via,source_ref,note,created_at)
      SELECT id,7,title,body,'agent','later-sql','',updated_at FROM page WHERE slug=${slugs.person}`;
  });
  const later = await inventory(target), laterSnapshot = await snapshot(target);
  const reversed = await capture(recovery, next.repository, false);
  expect((await metadata(reversed)).admission).toEqual(frozen);
  await deny(next.repository, recovery);
  const last = options("second-restore", backup);
  await restorePageBackup(reversed, last, RESTORE_CONFIRMATION);
  expect(await validatePageBackup(reversed, last)).toMatchObject({ valid: true, topicActive: false });
  expect(await inventory(spare)).toEqual(later);
  expect(await snapshot(spare)).toEqual(laterSnapshot);
  expect(await spare`SELECT entity_id,body,head_version FROM page WHERE slug=${slugs.person}`)
    .toMatchObject([{ entity_id: null, head_version: 7, body: "Later SQL copy" }]);
  expect((await evidence(spare)).evidence).toEqual(frozen);
  expect(await readFile(path.join(last.repository, journal), "utf8")).toBe(held);
  await expect(PageWriter.open(subjectCore(last))).rejects.toThrow();
});

it("restores a cancelled first reservation without attaching a page", async () => {
  const stopped = await reserve();
  await PageWriter.cancelAdmission(subjectCore(f.options), stopped);
  const set = await capture(), m = await metadata(set);
  expect(m).toMatchObject({ format: "lor-page-backup-3", admission: { transitions: [], pending: null,
    records: [{ approval: stopped, child: null }], settled: stopped.priorMembers } });
  await deny(f.options.repository, source);
  const next = options(), core = subjectCore(next);
  await restorePageBackup(set, next, RESTORE_CONFIRMATION);
  expect((await evidence(target)).links.size).toBe(0);
  await expect(PageWriter.resumeAdmission(core, stopped)).rejects.toThrow();
  const fresh = await PageWriter.inspectSubjectAdmission(core, additions, "fresh-on-copy");
  expect(fresh.originDatabase).toBe(stopped.originDatabase);
  await PageWriter.approveAdmission(core, fresh, SUBJECT_CONFIRMATION);
  expect((await evidence(target)).links.size).toBe(additions.length);
});

async function storeEvidence(e: SubjectEvidence) {
  const digest = admissionDigest(e);
  await db.begin(async tx => {
    await tx`UPDATE lor_topic_writer.admission SET evidence=${tx.json(e)}`;
    await tx`UPDATE lor_topic_writer.control SET admission_digest=${digest}`;
  });
  const [stored] = await db`SELECT evidence, admission_digest
    FROM lor_topic_writer.admission CROSS JOIN lor_topic_writer.control`;
  expect(stored).toEqual({ evidence: e, admission_digest: digest });
  return digest;
}

async function priorSet() {
  const set = await capture();
  const complete = await readFile(path.join(set, "COMPLETE.json"));
  for (let n = 0; n < 8; n++) await writeFile(path.join(output(), `lor-20260101T00000${n}.dump`), "prior dump");
  const old = await readdir(output());
  async function unchanged() {
    const before = await inventory(db);
    await expect(run()).rejects.toThrow("backup refused");
    expect(await inventory(db)).toEqual(before);
    expect(await readFile(path.join(set, "COMPLETE.json"))).toEqual(complete);
    const after = await readdir(output());
    expect(after).toEqual(expect.arrayContaining(old));
    for (const name of after.filter(name => !old.includes(name)))
      await expect(stat(path.join(output(), name, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
  }
  return { set, unchanged };
}

it.each(["after-reservation", "after-journal", "after-ref", "after-files", "after-projection"])(
  "refuses the scheduled command at %s without completing the admission or rotating sets", async point => {
    const { unchanged } = await priorSet(), approval = await review("pending");
    const core = subjectCore(f.options);
    await expect(PageWriter.approveAdmission({ ...core, boundary: async p => {
      if (p === point) throw Error("Interrupted admission");
    } }, approval, SUBJECT_CONFIRMATION)).rejects.toThrow();
    const status = await PageWriter.admissionStatus(core);
    expect(status.evidence?.pending).toEqual(approval);
    await unchanged();
    expect(await PageWriter.admissionStatus(core)).toEqual(status);
  });

it.each(["incarnation", "kind", "guard", "missing transition", "missing page constraint", "phone receipt table"])(
  "withholds a new set after damage to the %s", async fault => {
    await approve("installed");
    await merge();
    const { unchanged } = await priorSet();
    if (fault === "incarnation") await db`UPDATE entity SET created_at=created_at+interval '1 microsecond' WHERE id=${ids.other}`;
    if (fault === "kind") await db`UPDATE entity SET kind='org' WHERE id=${ids.other}`;
    if (fault === "guard") await db`ALTER TABLE page DISABLE TRIGGER lor_topic_guard`;
    if (fault === "missing transition") {
      const e = (await evidence(db)).evidence!;
      if (e.format !== 2) throw Error("Expected subject links");
      expect(e.transitions.splice(0)).toHaveLength(1);
      await storeEvidence(e);
    }
    if (fault === "missing page constraint") await db`ALTER TABLE page DROP CONSTRAINT page_one_subject`;
    if (fault === "phone receipt table") await db`ALTER TABLE note_receipt RENAME TO missing_receipt`;
    try { await unchanged(); } finally {
      if (fault === "phone receipt table") await db`ALTER TABLE missing_receipt RENAME TO note_receipt`;
      if (fault === "missing page constraint")
        await db`ALTER TABLE page ADD CONSTRAINT page_one_subject CHECK (num_nonnulls(entity_id, intent_id) <= 1)`;
    }
  });

it("checks the ordered link history even with a recomputed matching digest", async () => {
  await approve("reviewed");
  await merge();
  await deleteIntent(db, ids.project);
  const set = await capture(), original = await metadata(set);
  await deny(f.options.repository, source);
  await verifyPageBackup(set);
  const [transfer, removal] = original.admission.transitions;
  expect([transfer.kind, removal.kind]).toEqual(["transfer", "project-delete"]);
  for (const changes of [
    [removal],
    [transfer, { ...transfer, revision: 2 }], // same original subject cannot move twice
    [{ ...transfer, to: { ...transfer.to, id: ids.org } }, removal], // target already occupied
    [{ ...transfer, to: { ...transfer.to, kind: "org" } }, removal],
    [{ ...transfer, from: { ...transfer.from, table: "intent" } }, removal],
    [{ ...transfer, from: { ...transfer.from, createdAt: "2026-02-01T13:03:02.123457Z" } }, removal],
    [{ ...transfer, approvalPin: "0".repeat(64) }, removal],
  ]) {
    await mutate(set, m => {
      m.admission.transitions = changes;
      m.topic.admission_digest = admissionDigest(m.admission);
    });
    await refused(set);
  }
  await mutate(set, m => {
    m.admission = original.admission;
    m.topic.admission_digest = "0".repeat(64);
  });
  await refused(set);
  for (const format of ["lor-page-backup-1", "lor-page-backup-2"]) {
    await mutate(set, m => { Object.assign(m, original, { format }); });
    await refused(set);
  }
});

it("leaves occupied destinations and mismatched locales untouched", async () => {
  await approve("linked");
  const set = await capture(), next = options();
  await deny(f.options.repository, source);
  await mkdir(next.repository);
  const saved = path.join(next.repository, "draft.md");
  await writeFile(saved, "Existing draft");
  await expect(restorePageBackup(set, next, RESTORE_CONFIRMATION)).rejects.toThrow("fresh absent vault");
  expect(await readFile(saved, "utf8")).toBe("Existing draft");
  const empty = options("empty");
  inspectedLocale.mismatch = true;
  await expect(restorePageBackup(set, empty, RESTORE_CONFIRMATION)).rejects.toThrow("locale");
  inspectedLocale.mismatch = false;
  await target`INSERT INTO entity(id,kind,name) VALUES (${ids.other}, 'person', 'Other')`;
  await expect(restorePageBackup(set, empty, RESTORE_CONFIRMATION)).rejects.toThrow("contains data");
  await expect(stat(empty.repository)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await target`SELECT id, name FROM entity`).toEqual([{ id: ids.other, name: "Other" }]);
});

// Build a consistent dump and every checksum from the damaged fixture.
// Only the restored database can prove the incarnation and enabled guards.
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
async function replaceDump(set: string) {
  const folder = path.join(set, "dated"), file = path.join(folder, "database.dump");
  const inventory = await db.begin("isolation level repeatable read", async tx => {
    await tx`SET LOCAL timezone = 'UTC'`;
    await dumpSnapshot(tx, source, file);
    const rows = await tx`SELECT to_jsonb(e)::text AS row FROM public.entity e ORDER BY to_jsonb(e)::text COLLATE "C"`;
    return sha(JSON.stringify(rows.map(e => e.row)));
  });
  const digest = sha(await readFile(file));
  await mutate(folder, d => { d.artifacts["database.dump"] = digest; });
  const manifest = sha(await readFile(path.join(folder, "COMPLETE.json")));
  await mutate(set, m => {
    m.artifacts["dated/COMPLETE.json"] = manifest;
    m.artifacts["dated/database.dump"] = digest;
    m.inventory["public.entity"] = inventory;
  });
}

it.each(["reused ID", "disabled guard"])("checks the restored %s before changing either location", async fault => {
  await approve("linked");
  await merge();
  const set = await capture(), files = [".git/lor-topic-writer.json", ".git/lor-topic-files/state.json"];
  const authority = (root: string) => Promise.all(files.map(file => readFile(path.join(root, file))));
  const original = await authority(f.options.repository);
  if (fault === "reused ID") await db`UPDATE entity SET created_at=created_at+interval '1 microsecond' WHERE id=${ids.other}`;
  else await db`ALTER TABLE page DISABLE TRIGGER lor_topic_guard`;
  await replaceDump(set);
  const rows = await inventory(db);
  await deny(f.options.repository, source);
  await expect(verifyPageBackup(set)).resolves.toMatchObject({ format: "lor-page-backup-3" });
  const next = options();
  await expect(restorePageBackup(set, next, RESTORE_CONFIRMATION)).rejects.toThrow(
    fault === "reused ID" ? "subject identity or link history differs" : "restored active guards differ");
  expect(await inventory(target)).toEqual(rows);
  expect(await authority(next.repository)).toEqual(original);
  const m = await metadata(set);
  expect(await target`SELECT * FROM lor_topic_writer.control`).toEqual([m.topic]);
  expect(await target`SELECT * FROM lor_dated_writer.control`).toEqual([m.dated]);
});

it("restores earlier text-only approvals alongside subject additions and detachments", async () => {
  const older = await admit();
  const prior = await capture();
  expect((await metadata(prior)).format).toBe("lor-page-backup-2");
  const linked = await approve("next");
  await deleteIntent(db, ids.project);
  const set = await capture(), expected = await inventory(db);
  const proof = (await metadata(set)).admission;
  expect(proof.records).toMatchObject([{ approval: older }, linked]);
  expect(proof.transitions).toHaveLength(1);
  await deny(f.options.repository, source);
  await verifyPageBackup(prior);
  const next = options();
  await restorePageBackup(set, next, RESTORE_CONFIRMATION);
  const current = await evidence(target);
  expect(current.evidence).toEqual(proof);
  expect(await inventory(target)).toEqual(expected);
  expect(current.links.size).toBe(additions.length);
  expect(current.links.has(older.additions[0]!.id)).toBe(false);
});

it.each(["original", "earlier addition", "intervening addition"])("rejects a merge onto an unbound %s page", async kind => {
  await secondContactPage(db);
  if (kind === "intervening addition") await approve("linked");
  const earlier = await admit();
  if (kind !== "intervening addition") await approve("linked");
  await merge();
  const e = (await evidence(db)).evidence!;
  if (e.format !== 2) throw Error("Expected subject links");
  const change = e.transitions[0]!;
  if (change.kind !== "merge-detach") throw Error("Expected both pages");
  expect(change.keptPage.slug).toBe("people/keeper");
  expect(change.admissionCount).toBe(2);
  const { set, unchanged } = await priorSet();
  await verifyPageBackup(set);
  const { id, slug } = (kind === "original" ? e.initial : earlier.additions)[0]!;
  change.keptPage = { id, slug };
  const digest = await storeEvidence(e);
  await unchanged();
  await mutate(set, m => { m.admission = e; m.topic.admission_digest = digest; });
  await refused(set);
});

it("allows the ordinary retained page to join after the merge", async () => {
  const keeper = await secondContactPage(db);
  await approve("source");
  await merge();
  const later = await approve("keeper", [keeper]);
  expect(later.approval.subjectRevision).toBe(1);
  const set = await capture();
  await deny(f.options.repository, source);
  await restorePageBackup(set, options(), RESTORE_CONFIRMATION);
  const restored = await evidence(target);
  expect(restored.links.get(keeper.id)?.current).toEqual(keeper.subject);
  const sourcePage = additions.find(p => p.slug === slugs.person)!;
  expect(restored.links.get(sourcePage.id)?.current).toBeNull();
});
