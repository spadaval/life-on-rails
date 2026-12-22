// These use the same merge and delete commands as the app. A real private
// ref and one-slot PG18 pool make an accidental reconnect or replay visible.
import { rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { syncContacts } from "../../src/server/google/contactsSync.js";
import { discoverTopicEvidence, subjectTextSnapshot, sortTopicMembers, ADMISSION_CONFIRMATION, SUBJECT_CONFIRMATION } from "../../scripts/topic-admission.js";
import { captureNote } from "../../src/server/noteCapture.js";
import { createPage, readPage } from "../../src/server/memory/pages.js";
import { deleteIntent, getIntent } from "../../src/server/intents.js";
import { mergeEntities, updateEntity, upsertEntity } from "../../src/server/memory/entities.js";
import { installPageServing } from "../../src/server/memory/pageServing.js";
import { agent, daySlug, checkedDatabase } from "./fixture.js";
import { subjectFixture, secondContactPage, subjectSettings, subjectIds as ids, subjectSlugs as slugs } from "./subject-fixture.js";

const source = process.env.LOR_TOPIC_SOURCE_URL!;
let db: postgres.Sql, peer: postgres.Sql, f: Awaited<ReturnType<typeof subjectFixture>>;
let server: ReturnType<typeof installPageServing> | undefined;
let thread: string;
beforeAll(async () => { db = await checkedDatabase(source); peer = await checkedDatabase(source); });
beforeEach(async () => { f = await subjectFixture(db, source); thread = randomUUID(); });
afterEach(async () => {
  await server?.close(); server = undefined;
  await db`DELETE FROM observation WHERE payload->>'thread' = ${thread}`;
  await db`DELETE FROM intent_link WHERE from_id = ${thread}`;
  await db`DELETE FROM intent WHERE id = ${thread}`;
  await db`DELETE FROM time_block WHERE id = ${thread}`;
  await db`DELETE FROM commitment WHERE id = ${thread}`;
  await db`DELETE FROM sync_cursor WHERE name = 'google_contacts'`;
  await f.close();
});
afterAll(async () => { await peer.end(); await db.end(); });

const settings = () => subjectSettings(f);
async function admit(rows = f.additions) {
  const a = await f.inspectSubjects("check-links", sortTopicMembers(rows));
  await PageWriter.approveAdmission(f.core, a, SUBJECT_CONFIRMATION);
  return a;
}
const proof = () => db.begin(tx => discoverTopicEvidence(tx));
const merge = () => mergeEntities(db, ids.other, ids.person, thread);
const observations = () => db`SELECT payload FROM observation WHERE payload->>'thread' = ${thread}`;

it("transfers a published note and records the exact successor once", async () => {
  const approval = await admit();
  server = installPageServing(db, settings());
  const result = await merge();
  expect(result.entity).toMatchObject({ id: ids.other, page: slugs.person });
  expect(result.detached_page).toBeNull();
  const e = (await proof()).evidence;
  expect(e).toMatchObject({ transitions: [{ approvalPin: approval.pin, revision: 1,
    kind: "transfer", from: { id: ids.person }, to: { id: ids.other } }] });
  await expect(merge()).rejects.toThrow();
  expect(await observations()).toHaveLength(1);
});

it("deletes a project without history, keeping the detached page", async () => {
  await admit();
  server = installPageServing(db, settings());
  const before = await content(), refs = await revisions();
  expect(await deleteIntent(db, ids.project)).toEqual({ removed: "deleted" });
  expect(await content()).toEqual(before);
  expect(await revisions()).toEqual(refs);
  expect((await proof()).evidence).toMatchObject({
    transitions: [{ kind: "project-delete", from: { id: ids.project }, to: null }],
  });
  expect(await db`SELECT slug, intent_id FROM page WHERE slug = ${slugs.project}`)
    .toMatchObject([{ slug: slugs.project, intent_id: null }]);
  expect(await edit(slugs.project, 4, "Keep in the archive")).toMatchObject({ intent_id: null, body: "Keep in the archive" });
});

const snapshot = () => db.begin(tx => readSnapshot(tx));
const content = async () => (await snapshot()).pages.map(({ entity_id, intent_id, ...page }) => page);
const revisions = () => Promise.all(["topic", "dated"].map(async name =>
  (await git(f.options.repository + "/.git", ["rev-parse", "refs/lor/" + name + "-pages"])).toString().trim()));
const directory = () => db`SELECT id, name, aliases, priority, google_contact_id FROM entity ORDER BY id`;
async function intact() {
  return { directory: [...await directory()], pages: await snapshot(), observations: [...await observations()],
    admission: [...await db`SELECT evidence FROM lor_topic_writer.admission`],
    control: [...await db`SELECT * FROM lor_topic_writer.control`], revisions: await revisions() };
}
async function edit(slug: string, base: number, body: string) {
  const writer = await PageWriter.open(f.core);
  try { await writer.update({ slug, base, body, ...agent }, "after-operation"); }
  finally { await writer.close(); }
  return (await snapshot()).pages.find(p => p.slug === slug);
}

it.each(["uninstalled", "legacy", "neither", "source", "target", "both"])(
  "keeps both pages, the retained contact and the exact original observation (%s)", async mode => {
    const second = await secondContactPage(db);
    const sourceMember = mode === "source" || mode === "both";
    const targetMember = mode === "target" || mode === "both";
    const sourcePage = f.additions.find(p => p.slug === slugs.person)!;
    if (mode === "uninstalled") {
      // Neither publisher is installed. A surviving journal control
      // would still identify the topic checkout on this database.
      await db`DROP SCHEMA lor_topic_writer CASCADE`;
      await db`DROP SCHEMA lor_dated_writer CASCADE`;
    } else {
      if (mode !== "legacy") await admit([
        f.additions.find(p => p.slug === slugs.project)!, ...sourceMember ? [sourcePage] : [], ...targetMember ? [second] : [],
      ]);
      server = installPageServing(db, settings());
    }
    await db`INSERT INTO entity_identifier(entity_id,kind,value) VALUES (${ids.person},'domain','pilot.invalid')`;
    await db`INSERT INTO intent(id,type,title,status,waiting_on_entity_id) VALUES
      (${thread},'task','Wait for the gate','waiting',${ids.person})`;
    await db`INSERT INTO intent_link(id,from_id,to_id,kind) VALUES (gen_random_uuid(),${thread},${ids.project},'measures')`;
    const before = await content(), refs = await revisions();
    const result = await merge();
    expect(result).toMatchObject({ detached_page: slugs.person,
      entity: { id: ids.other, name: second.label, aliases: ["Fictional person"], page: second.slug,
        identifiers: [{ kind: "domain", value: "pilot.invalid" }] } });
    expect(await content()).toEqual(before);
    expect(await revisions()).toEqual(refs);
    expect(await observations()).toMatchObject([{ payload: {
      thread, kept: ids.other, merged: { id: ids.person }, page: slugs.person, detached_page: slugs.person,
    } }]);
    expect(await db`SELECT i.waiting_on_entity_id, l.to_id FROM intent i JOIN intent_link l ON i.id=l.from_id
      WHERE i.id=${thread}`).toMatchObject([{ waiting_on_entity_id: ids.other, to_id: ids.project }]);
    expect(await db`SELECT id, entity_id FROM page WHERE id IN (${sourcePage.id},${second.id}) ORDER BY entity_id NULLS FIRST`)
      .toMatchObject([{ id: sourcePage.id, entity_id: null }, { id: second.id, entity_id: ids.other }]);
    if (mode === "uninstalled" || mode === "legacy") return;
    const current = await proof(), evidence = current.evidence;
    if (evidence?.format !== 2) throw Error("expected subject evidence");
    expect(evidence.transitions).toEqual(sourceMember ? [{
      kind: "merge-detach", installation: evidence.installation, revision: 1, admissionCount: 1, pageId: sourcePage.id,
      approvalPin: evidence.records[0]!.approval.pin, from: sourcePage.subject, to: null,
      keptPage: { id: second.id, slug: second.slug }, keptSubject: second.subject,
    }] : []);
    // Compare just the active publisher's rows. An ordinary page can still have its own link.
    const published = await db.begin(tx => readSnapshot(tx, undefined, current.settled.map(p => p.id)));
    expect(subjectTextSnapshot(published, current.links).pages.every(p => !p.entity_id && !p.intent_id)).toBe(true);
    if (sourceMember) expect(await edit(slugs.person, 4, "My detached note")).toMatchObject({
      entity_id: null, body: "My detached note", slug: slugs.person,
    });
  });

it("does not turn a provider rename, alias or pinned name into a link move", async () => {
  await admit();
  server = installPageServing(db, settings());
  const before = await snapshot(), original = await proof();
  await db`UPDATE entity SET google_contact_id = 'people/test-pilot' WHERE id = ${ids.person}`;
  const rename = (name: string) => syncContacts(db, { connections: async () => ({
    full: false, nextSyncToken: null, people: [{ resourceName: "people/test-pilot", names: [{ displayName: name }] }],
  }) });
  expect(await rename("Morning pilot")).toMatchObject({ updated: 1, created: 0 });
  const added = await upsertEntity(db, { name: "Morning pilot", kind: "person", aliases: ["Skipper"] });
  expect(added).toMatchObject({ id: ids.person, page: slugs.person, created: false });
  const renamed = await updateEntity(db, ids.person, { name: "Captain", addAliases: ["Chief"] });
  expect(renamed).toMatchObject({ name: "Captain", page: slugs.person, name_pinned: true });
  await rename("Night pilot");
  const [row] = await db`SELECT name, aliases FROM entity WHERE id = ${ids.person}`;
  expect(row?.name).toBe("Captain");
  expect(row?.aliases).toEqual(expect.arrayContaining(["Night pilot", "Morning pilot", "Chief", "Skipper"]));
  await expect(mergeEntities(db, ids.org, ids.person, thread)).rejects.toMatchObject({ code: "kinds-differ" });
  expect(await snapshot()).toEqual(before);
  expect((await proof()).evidence).toEqual(original.evidence);
  expect(await observations()).toHaveLength(0);
});

it.each(["time", "commitment", "system"])("retains the existing project rule for %s", async why => {
  await admit();
  server = installPageServing(db, settings());
  if (why === "time") await db`INSERT INTO time_block(id,t_start,t_end,origin,intent_id,committed)
    VALUES (${thread},'2026-01-01 12:00Z','2026-01-01 13:00Z','inferred',${ids.project},false)`;
  if (why === "commitment") await db`INSERT INTO commitment(id,kind,intent_id,t,via)
    VALUES (${thread},'time_spent',${ids.project},now(),'agent')`;
  if (why === "system") await db`UPDATE intent SET system = true WHERE id = ${ids.project}`;
  const before = await intact();
  if (why === "system") await expect(deleteIntent(db, ids.project)).rejects.toMatchObject({ code: "system-intent" });
  else {
    expect(await deleteIntent(db, ids.project)).toEqual({ removed: "archived" });
    expect(await db`SELECT status FROM intent WHERE id = ${ids.project}`).toMatchObject([{ status: "archived" }]);
  }
  expect(await intact()).toEqual(before);
});

const unavailable = { code: "topic-writer-unavailable" };

it.each(["missing-url", "other-db", "origin", "missing-member", "missing-approval", "lost-control", "missing-guard",
  "changed-contact", "changed-project", "changed-binding", "digest", "other-kind"])(
  "refuses the complete operation on %s before any fallback or observation", async fault => {
    await admit();
    const cfg = settings();
    if (fault !== "missing-url") server = installPageServing(db, fault === "other-db"
      ? { ...cfg, DATABASE_URL: process.env.LOR_TOPIC_TARGET_URL! } : cfg);
    if (fault === "origin") await db`UPDATE lor_topic_writer.control SET origin_database = repeat('b',64)`;
    if (fault === "missing-member") await db`DELETE FROM lor_topic_writer.member WHERE slug = ${slugs.person}`;
    if (fault === "missing-approval") await db`DELETE FROM lor_topic_writer.admission`;
    if (fault === "lost-control") await db`DELETE FROM lor_topic_writer.control`;
    if (fault === "missing-guard") await db`ALTER TABLE page DISABLE TRIGGER lor_topic_guard`;
    if (fault === "changed-contact") await db`UPDATE entity SET created_at = created_at + interval '1 microsecond' WHERE id = ${ids.person}`;
    if (fault === "changed-project") await db`UPDATE intent SET type = 'task' WHERE id = ${ids.project}`;
    if (fault === "other-kind") await db`UPDATE entity SET kind = 'org' WHERE id IN (${ids.person},${ids.other})`;
    if (fault === "changed-binding" || fault === "digest") {
      await db.begin(async tx => {
        await tx`SELECT set_config('lor_topic_writer.writing', txid_current()::text,true)`;
        if (fault === "changed-binding") await tx`UPDATE page SET entity_id = ${ids.other} WHERE slug = ${slugs.person}`;
        else await tx`UPDATE page SET in_digest = true WHERE slug = ${slugs.person}`;
      });
    }
    const before = await intact();
    await expect(merge()).rejects.toMatchObject(unavailable);
    await expect(deleteIntent(db, ids.project)).rejects.toMatchObject(unavailable);
    expect(await intact()).toEqual(before);
    expect(await db`SELECT id FROM intent WHERE id=${ids.project}`).toHaveLength(1);
  });

it("refuses to change attachments when only the journal still locates the topic history", async () => {
  await secondContactPage(db);
  await db`DROP SCHEMA lor_topic_writer CASCADE`;
  const before = await snapshot(), refs = await revisions(), people = await directory();
  await expect(merge()).rejects.toMatchObject(unavailable);
  await expect(deleteIntent(db, ids.project)).rejects.toMatchObject(unavailable);
  expect(await snapshot()).toEqual(before);
  expect(await revisions()).toEqual(refs);
  expect(await directory()).toEqual(people);
  expect(await observations()).toHaveLength(0);
  expect(await db`SELECT id FROM intent WHERE id=${ids.project}`).toHaveLength(1);
});

it("merges without storage or a marker and withholds only the unavailable page in the response", async () => {
  const other = await secondContactPage(db);
  await admit([other, ...f.additions]);
  server = installPageServing(db, settings());
  const before = await content(), refs = await revisions();
  await rename(f.options.repository, f.options.repository + ".away");
  try {
    const patched = await updateEntity(db, ids.other, { addAliases: ["Local alias"] });
    expect(patched).toMatchObject({ page: null, id: ids.other, aliases: ["Local alias"] });
    const result = await merge();
    expect(result).toMatchObject({ detached_page: null, entity: { id: ids.other, page: null } });
    expect(await observations()).toMatchObject([{ payload: { page: slugs.person, detached_page: slugs.person } }]);
    expect((await proof()).evidence).toMatchObject({ transitions: [{ kind: "merge-detach" }] });
    expect(await content()).toEqual(before);
  } finally { await rename(f.options.repository + ".away", f.options.repository); }
  expect(await revisions()).toEqual(refs);
  expect((await updateEntity(db, ids.other, { priority: true })).page).toBe(other.slug);
  const marker = f.options.repository + "/.git/lor-topic-writer.json";
  await rename(marker, marker + ".away");
  try { expect(await deleteIntent(db, ids.project)).toEqual({ removed: "deleted" }); }
  finally { await rename(marker + ".away", marker); }
  expect(await revisions()).toEqual(refs);
  expect((await proof()).evidence).toMatchObject({ transitions: [{ revision: 1 }, { revision: 2, kind: "project-delete" }] });
});

it("keeps unrelated, SQL-only notes usable without a publisher or Git", async () => {
  await admit(f.additions.filter(a => a.slug !== slugs.person));
  await rename(f.options.repository, f.options.repository + ".offline");
  try {
    expect((await merge()).entity.page).toBe(slugs.person);
    expect((await proof()).evidence).toMatchObject({ transitions: [] });
  } finally { await rename(f.options.repository + ".offline", f.options.repository); }
});

it.each(["subject", "ordinary"])("withholds a transfer and project deletion throughout a pending %s addition", async type => {
  await admit(f.additions.filter(p => p.slug !== slugs.org));
  const [candidate] = await db`SELECT id,slug FROM page WHERE slug='notes/control'`;
  const subject = type === "subject";
  const approval = subject ? await f.inspectSubjects("next", f.additions.filter(p => p.slug === slugs.org))
    : await PageWriter.inspectAdmission(f.core, [{ id: candidate!.id, slug: candidate!.slug, purpose: "authored-note" }], "next");
  await expect(PageWriter.approveAdmission({ ...f.core, boundary: async stage => {
    if (stage === "after-reservation") throw Error("reserved");
  } }, approval, subject ? SUBJECT_CONFIRMATION : ADMISSION_CONFIRMATION)).rejects.toThrow("reserved");
  server = installPageServing(db, settings());
  const before = await intact();
  await expect(merge()).rejects.toMatchObject(unavailable);
  await expect(deleteIntent(db, ids.project)).rejects.toMatchObject(unavailable);
  expect(await intact()).toEqual(before);
  await PageWriter.resumeAdmission(f.core, approval);
  expect((await merge()).entity.page).toBe(slugs.person);
  expect(await observations()).toHaveLength(1);
});

async function injected(table: string, event: string, run: () => Promise<void>, body = "RAISE EXCEPTION 'stop at write';", row = false) {
  // Each name and trigger body is a test constant in this file.
  await db.unsafe("CREATE OR REPLACE FUNCTION public.reject_link_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN " + body + " END; $$");
  await db.unsafe("CREATE TRIGGER link_test BEFORE " + event + " ON " + table +
    " FOR EACH " + (row ? "ROW" : "STATEMENT") + " EXECUTE FUNCTION public.reject_link_test()");
  try { await run(); }
  finally {
    await db.unsafe("DROP TRIGGER link_test ON " + table);
    await db`DROP FUNCTION public.reject_link_test()`;
  }
}

it("rolls back each SQL step of transfer and deletion, including operational changes after the link", async () => {
  await admit();
  server = installPageServing(db, settings());
  await db`INSERT INTO entity_identifier(entity_id,kind,value) VALUES (${ids.person},'domain','pilot.invalid')`;
  await db`INSERT INTO intent(id,type,title,status,waiting_on_entity_id) VALUES
    (${thread},'task','Waiting for a merge','waiting',${ids.person})`;
  const state = async () => ({ ...await intact(),
    ids: [...await db`SELECT * FROM entity_identifier ORDER BY kind,value`],
    intents: [...await db`SELECT id,status,waiting_on_entity_id FROM intent ORDER BY id`] });
  const before = await state();
  for (const [table, event] of [
    ["page","UPDATE"], ["lor_topic_writer.admission","UPDATE"], ["lor_topic_writer.control","UPDATE"],
    ["entity_identifier","UPDATE"], ["entity_member","INSERT"], ["intent","UPDATE"], ["attribution_rule","UPDATE"],
    ["entity","DELETE"], ["entity","UPDATE"], ["observation","INSERT"], ["intent","DELETE"],
  ] as const) {
    await injected(table, event, async () => {
      if (table !== "intent" || event !== "DELETE") await expect(merge()).rejects.toThrow(/stop at write/);
      if (table === "page" || table.startsWith("lor_topic") || table === "intent" && event === "DELETE") {
        await expect(deleteIntent(db, ids.project)).rejects.toThrow(/stop at write/);
      }
      expect(await state()).toEqual(before);
      expect((await db`SELECT current_setting('lor_topic_writer.writing',true) AS flag`)[0]?.flag || "").toBe("");
    });
  }
  expect((await merge()).entity.page).toBe(slugs.person);
  expect(await observations()).toHaveLength(1);
});

it("rejects a changed body, wrong successor or digest even inside the permitted SQL statement", async () => {
  await admit();
  server = installPageServing(db, settings());
  const before = await intact();
  for (const field of ["NEW.body = 'another edit'", "NEW.in_digest = true", "NEW.entity_id = NULL", "NEW.updated_at = now()"]) {
    await injected("page", "UPDATE", async () => {
      await expect(merge()).rejects.toMatchObject(unavailable);
      expect(await intact()).toEqual(before);
    }, field + "; RETURN NEW;", true);
  }
  await injected("lor_topic_writer.control", "UPDATE", async () => {
    await expect(merge()).rejects.toMatchObject(unavailable);
    expect(await intact()).toEqual(before);
  }, "NEW.projected = repeat('a',40); RETURN NEW;", true);
  // Neither a direct mutation nor ON DELETE SET NULL gets an exemption.
  await expect(db`UPDATE page SET entity_id = ${ids.other} WHERE slug = ${slugs.person}`).rejects.toMatchObject({ code: "55000" });
  await expect(db`DELETE FROM intent WHERE id = ${ids.project}`).rejects.toMatchObject({ code: "55000" });
  await expect(db`DELETE FROM entity WHERE id = ${ids.person}`).rejects.toMatchObject({ code: "55000" });
  expect(await intact()).toEqual(before);
});

it("clears the writing exemption before recording the change, deleting the source or returning to the pool", async () => {
  await admit();
  server = installPageServing(db, settings());
  const check = `IF current_setting('lor_topic_writer.writing', true) = txid_current()::text THEN
    RAISE EXCEPTION 'leaked exemption'; END IF;
    IF EXISTS (SELECT 1 FROM page WHERE entity_id = '${ids.person}') THEN RAISE EXCEPTION 'binding remains'; END IF;
    RETURN NEW;`;
  await injected("lor_topic_writer.admission", "UPDATE", async () => {
    expect((await merge()).entity.id).toBe(ids.other);
  }, check, true);
  const onDelete = `IF current_setting('lor_topic_writer.writing', true) = txid_current()::text OR
    EXISTS (SELECT 1 FROM page WHERE intent_id = OLD.id) THEN RAISE EXCEPTION 'unsafe deletion'; END IF;
    RETURN OLD;`;
  await injected("intent", "DELETE", async () => {
    await deleteIntent(db, ids.project);
  }, onDelete, true);
  const [flag] = await db`SELECT current_setting('lor_topic_writer.writing',true) AS writing`;
  expect(flag?.writing || "").toBe("");
  await expect(db`UPDATE page SET entity_id = NULL WHERE slug = ${slugs.person}`).rejects.toMatchObject({ code: "55000" });
});

it("leaves the history frozen after reversal and permits later ordinary link changes", async () => {
  await admit();
  const publisher = await PageWriter.open(f.core);
  try { await publisher.reverse(); } finally { await publisher.close(); }
  const refs = await revisions(), e = (await proof()).evidence;
  server = installPageServing(db, { ...settings(), LOR_TOPIC_MODE: "off" });
  expect((await merge()).entity.page).toBe(slugs.person);
  expect(await deleteIntent(db, ids.project)).toEqual({ removed: "deleted" });
  expect((await proof()).evidence).toEqual(e);
  expect(await revisions()).toEqual(refs);
});

// Wait for PostgreSQL to show the actual advisory waiter. Taking both rows
// NOWAIT in this transaction proves the other command has not locked them.
async function queued<T>(run: () => Promise<T>, atGate?: (tx: postgres.TransactionSql) => Promise<void>) {
  let work!: Promise<T>;
  const [owner] = await db`SELECT pg_backend_pid() AS pid`;
  await peer.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
    work = run();
    await Promise.race([work.then(() => { throw Error("bypassed the publisher lock"); }), expect.poll(async () =>
      (await tx`SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = ${owner!.pid} AND locktype = 'advisory'
        AND classid = 190027 AND objid = 1 AND NOT granted) AS blocked`)[0]?.blocked,
    { timeout: 5000 }).toBe(true)]);
    await tx`SELECT id FROM entity WHERE id IN (${ids.person},${ids.other}) FOR UPDATE NOWAIT`;
    await tx`SELECT id FROM intent WHERE id = ${ids.project} FOR UPDATE NOWAIT`;
    await tx`SELECT id FROM page WHERE slug IN (${slugs.person},${slugs.project}) FOR UPDATE NOWAIT`;
    await atGate?.(tx);
  });
  return work;
}

it("acquires the publisher before rows and never inverts that order inside a bare transaction", async () => {
  await admit();
  server = installPageServing(db, settings());
  const update = await queued(() => updateEntity(db, ids.person, { addAliases: ["Pilot"] }));
  expect(update.page).toBe(slugs.person);
  const lookup = await queued(() => upsertEntity(db, { name: "Fictional person", kind: "person" }));
  expect(lookup.page).toBe(slugs.person);
  await peer.begin(async gate => {
    await gate`SELECT pg_advisory_xact_lock(190027, 1)`;
    await db.begin(async tx => {
      await tx`SET LOCAL lock_timeout = '1s'`;
      await tx`SELECT id FROM entity WHERE id = ${ids.person} FOR UPDATE`;
      const bare = await updateEntity(tx, ids.person, { priority: true });
      expect(bare).toMatchObject({ priority: true, page: null });
    });
  });
  const result = await queued(merge);
  expect(result.entity).toMatchObject({ priority: true, page: slugs.person });
  expect(await queued(() => deleteIntent(db, ids.project))).toEqual({ removed: "deleted" });
  expect((await proof()).evidence).toMatchObject({ transitions: [{ revision: 1 }, { revision: 2 }] });
});

it("follows a racing new page claim, keeps both notes and logs exactly one merge", async () => {
  await admit();
  server = installPageServing(db, settings());
  const result = await queued(merge, async tx => {
    await tx`INSERT INTO page(id,slug,title,body,entity_id,head_version)
      VALUES (gen_random_uuid(),'notes/claimed','Kept','Text',${ids.other},1)`;
    await tx`INSERT INTO page_version(page_id,version,title,body,via,source_ref,created_at)
      SELECT id,1,title,body,'agent','fixture',updated_at FROM page WHERE slug = 'notes/claimed'`;
  });
  expect(result).toMatchObject({ detached_page: slugs.person, entity: { page: "notes/claimed" } });
  await expect(merge()).rejects.toThrow();
  expect(await observations()).toHaveLength(1);
  expect((await proof()).evidence).toMatchObject({
    transitions: [{ kind: "merge-detach", keptPage: { slug: "notes/claimed" } }],
  });
});

it.each(["after-journal", "after-ref", "after-files"])("keeps the exact publication pending across a transfer at %s", async boundary => {
  const approval = await admit(), slug = slugs.person;
  server = installPageServing(db, settings());
  const change = { slug, body: "After the transfer", base: 4, ...agent };
  const publisher = await PageWriter.open({ ...f.core, boundary: async point => {
    if (point === boundary) throw Error("outstanding");
  } });
  try { await expect(publisher.update(change, "parallel")).rejects.toMatchObject({ code: "publication-pending" }); }
  finally { await publisher.close(); }
  const before = await PageWriter.admissionStatus(f.core), refs = await revisions();
  expect((await merge()).entity.page).toBeNull();
  expect(await revisions()).toEqual(refs);
  const pending = await PageWriter.admissionStatus(f.core);
  expect(pending.heads).toEqual(before.heads);
  expect(pending.projected).toEqual(before.projected);
  expect((await snapshot()).pages.find(p => p.slug === slug)).toMatchObject({ entity_id: ids.other, body: "Second" });
  await PageWriter.resumeAdmission(f.core, approval);
  expect(await revisions()).toEqual(refs);
  const replay = await PageWriter.open(f.core);
  try {
    await replay.ensureFresh();
    await expect(replay.update(change, "parallel")).rejects.toMatchObject({ code: "already-published" });
    expect((await snapshot()).pages.find(p => p.slug === slug)).toMatchObject({
      entity_id: ids.other, body: "After the transfer", head_version: 5,
    });
  } finally { await replay.close(); }
  expect(await observations()).toHaveLength(1);
});

it("retains the editor's claim after a merge and invalidates the previous admission review", async () => {
  await admit(f.additions.filter(p => p.slug !== slugs.org));
  server = installPageServing(db, settings());
  const writer = await PageWriter.open(f.core);
  try {
    await writer.beginSession(slugs.person, 4, "fixture-session");
    const prior = await f.inspectSubjects("org-subject", f.additions.filter(p => p.slug === slugs.org));
    const refs = await revisions();
    await merge();
    expect(await revisions()).toEqual(refs);
    expect((await writer.status()).sessions).toMatchObject([{ id: "fixture-session", slug: slugs.person }]);
    await expect(PageWriter.approveAdmission(f.core, prior, SUBJECT_CONFIRMATION)).rejects.toThrow();
    await writer.endSession(slugs.person, "fixture-session");
  } finally { await writer.close(); }
  const current = await f.inspectSubjects("org-subject", f.additions.filter(p => p.slug === slugs.org));
  expect(current.subjectRevision).toBe(1);
  await PageWriter.approveAdmission(f.core, current, SUBJECT_CONFIRMATION);
  expect((await proof()).links.get(current.additions[0]!.id)?.current?.id).toBe(ids.org);
});

it.each([3, 4])("keeps a task, a dated page and a single-connection phone save independent of an offline SQL %s publisher", async format => {
  await createPage(db, { slug: "inbox", body: "Inbox", title: "Inbox", ...agent });
  await db`INSERT INTO intent(id,type,title,status) VALUES (${thread},'task','Pack a lunch','active')`;
  const [row] = await db`SELECT id, slug FROM page WHERE slug = 'notes/control'`;
  const reviewed = await PageWriter.inspectAdmission(f.core,
    [{ id: row!.id, slug: row!.slug, purpose: "authored-note" }], "ordinary");
  await PageWriter.approveAdmission(f.core, reviewed, ADMISSION_CONFIRMATION);
  if (format === 4) await admit();
  server = installPageServing(db, settings());
  const marker = f.options.repository + "/.git/lor-topic-writer.json";
  await rename(marker, marker + ".unavailable");
  try {
    await expect(readPage(db, "notes/control")).rejects.toMatchObject(unavailable);
    expect((await merge()).entity.page).toBe(format === 4 ? null : slugs.person);
    expect((await getIntent(db, thread)).title).toBe("Pack a lunch");
    expect((await readPage(db, daySlug)).slug).toBe(daySlug);
    const check = await captureNote(db, { protocol: 1, action: "check", operation_id: thread });
    if (!("inbox_id" in check)) throw Error("no inbox");
    const request = { protocol: 1, action: "save", inbox_id: check.inbox_id, instance_id: check.instance_id,
      operation_id: thread, device: "fixture", text: "Captured during an outage" };
    // A topic operation can own the advisory lock throughout capture. Use
    // the app pool's only slot, with a bound on accidental lock acquisition.
    await db`SET lock_timeout = '2s'`;
    try {
      await peer.begin(async tx => {
        await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
        const first = await captureNote(db, request);
        expect(first.receipt?.accepted_version).toBe(2);
        expect(await captureNote(db, request)).toEqual(first);
      });
    } finally { await db`RESET lock_timeout`; }
    expect((await readPage(db, "inbox")).body.match(/Captured during an outage/g)).toHaveLength(1);
  } finally {
    await db`DELETE FROM note_receipt WHERE operation_id = ${thread}`;
    await rename(marker + ".unavailable", marker);
  }
});

it.each(["source", "project"])("does not delete the subject when a recorded %s page has lost its binding", async side => {
  await admit();
  server = installPageServing(db, settings());
  await db.begin(async tx => {
    await tx`SELECT set_config('lor_topic_writer.writing', txid_current()::text, true)`;
    if (side === "source") await tx`UPDATE page SET entity_id = NULL WHERE slug = ${slugs.person}`;
    else await tx`UPDATE page SET intent_id = NULL WHERE slug = ${slugs.project}`;
  });
  const before = await intact();
  const op = side === "source" ? merge() : deleteIntent(db, ids.project);
  await expect(op).rejects.toMatchObject(unavailable);
  expect(await intact()).toEqual(before);
  expect(await db`SELECT id FROM intent WHERE id = ${ids.project}`).toHaveLength(1);
});

it("checks the stored row after a statement trigger, including changes invisible in RETURNING", async () => {
  await admit();
  server = installPageServing(db, settings());
  const before = await intact();
  await db.unsafe(`CREATE FUNCTION test_following_edit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF pg_trigger_depth()=1 THEN UPDATE page SET updated_at = updated_at + interval '1 microsecond'
      WHERE id = NEW.id; END IF; RETURN NEW; END; $$`);
  await db`CREATE TRIGGER page_after AFTER UPDATE OF entity_id ON page
    FOR EACH ROW EXECUTE FUNCTION test_following_edit()`;
  try {
    await expect(merge()).rejects.toMatchObject(unavailable);
    expect(await intact()).toEqual(before);
  } finally {
    await db`DROP TRIGGER page_after ON page`;
    await db`DROP FUNCTION test_following_edit()`;
  }
});

it("waits behind a save that owns the topic lock and preserves the committed body on retry", async () => {
  await admit();
  server = installPageServing(db, settings());
  const [backend] = await db`SELECT pg_backend_pid() AS pid`;
  let enter!: () => void, resume!: () => void;
  const writing = new Promise<void>(resolve => enter = resolve);
  const proceed = new Promise<void>(resolve => resume = resolve);
  const slug = slugs.person, edit = { slug, base: 4, body: "Concurrent log", ...agent };
  const publisher = await PageWriter.open({ ...f.core, boundary: async point => {
    if (point === "after-ref") { enter(); await proceed; }
  } });
  try {
    const saving = publisher.update(edit, "race");
    await Promise.race([writing, saving.then(() => { throw Error("missed the publication boundary"); })]);
    const transferring = merge();
    try {
      await Promise.race([transferring.then(() => { throw Error("did not wait for the save"); }),
        expect.poll(async () => (await peer`SELECT EXISTS(SELECT 1 FROM pg_locks
          WHERE pid=${backend!.pid} AND locktype='advisory' AND classid=190027 AND objid=1 AND NOT granted) AS blocked`)[0]?.blocked,
        { timeout: 5000 }).toBe(true)]);
    } finally { resume(); await saving; }
    expect((await transferring).entity.page).toBe(slug);
    await expect(publisher.update(edit, "race")).rejects.toMatchObject({ code: "already-published" });
    expect((await snapshot()).pages.find(p => p.slug === slug)).toMatchObject({
      body: "Concurrent log", head_version: 5, entity_id: ids.other,
    });
    expect(await observations()).toHaveLength(1);
  } finally { resume(); await publisher.close(); }
});
