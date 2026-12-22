// One-slot pools, real publishers and fictional operational data. No live settings.
import { createServer } from "node:http";
import { once } from "node:events";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { briefLine } from "../../src/server/trmnl/device.js";
import { devicePeople } from "../../src/server/device.js";
import { personHub } from "../../src/server/memory/personHub.js";
import { intentHistory } from "../../src/server/history.js";
import { weeklyReview } from "../../src/server/review.js";
import { getContext } from "../../src/server/memory/context.js";
import "../../src/server/memory/peopleSection.js";
import { getToday } from "../../src/server/today.js";
import { dayNext } from "../../src/server/nextAction.js";
import { localYmd } from "../../src/shared/localTime.js";
import { randomUUID } from "node:crypto";
import { topicCoreOptions } from "../../scripts/installed-topic-writer.js";
import { topic } from "../../scripts/lor-topic.js";
import { deleteIntent } from "../../src/server/intents.js";
import { readFile, rename, writeFile } from "node:fs/promises";
import type postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { validDatedSlug } from "../../scripts/dated-contract.js";
import { registerPageWriter } from "../../src/server/memory/client.js";
import { sortTopicMembers, SUBJECT_CONFIRMATION } from "../../scripts/topic-admission.js";
import { getGraph, getIntentDetail, getProjectCards, taskContextMarkdown } from "../../src/server/graph.js";
import { listPeople } from "../../src/server/people.js";
import { showEntity, updateEntity, mergeEntities } from "../../src/server/memory/entities.js";
import { briefBody, listOrdinaryPages, updatePageInTransaction, createPage, pageHistory, readPage, searchPages, setInDigest, updatePage } from "../../src/server/memory/pages.js";
import { getNotes, saveNote } from "../../src/server/memory/notes.js";
import { installPageServing, type ServingSettings } from "../../src/server/memory/pageServing.js";
import { agent, checkedDatabase, clean, daySlug, topicSlug } from "../installed-topic-writer/fixture.js";
import { subjectFixture, secondContactPage, subjectSettings, subjectIds as ids, subjectSlugs as slugs } from "../installed-topic-writer/subject-fixture.js";

const source = process.env.LOR_TOPIC_SOURCE_URL!;
const hidden = { code: "topic-writer-unavailable" };
const task = randomUUID(), own = randomUUID(), goal = randomUUID(), ancestor = randomUUID(), other = randomUUID();
const tasks: string[] = [task, own, goal, ancestor, other];
const initial = "Original standing role";
let db: postgres.Sql, peer: postgres.Sql, f: Awaited<ReturnType<typeof subjectFixture>>;
let config: ServingSettings, server: ReturnType<typeof installPageServing> | undefined;
beforeAll(async () => { db = await checkedDatabase(source); peer = await checkedDatabase(source); });
beforeEach(async () => {
  f = await subjectFixture(db, source);
  config = subjectSettings(f);
  await db`UPDATE entity SET google_contact_id='fictional-1' WHERE id=${ids.person}`;
  await db`INSERT INTO intent(id,type,title,status,waiting_on_entity_id) VALUES
    (${task},'task','Crossing','waiting',${ids.person}), (${own},'task','Crossing','active',null),
    (${goal},'goal','Harbor','active',null), (${ancestor},'goal','Fictional project','active',null),
    (${other},'task','Unrelated','active',null)`;
  await db`INSERT INTO intent_link(id,from_id,to_id,kind) VALUES
    (gen_random_uuid(),${task},${ids.project},'measures'), (gen_random_uuid(),${task},${goal},'measures'),
    (gen_random_uuid(),${task},${own},'measures'), (gen_random_uuid(),${ids.project},${ancestor},'measures')`;
  for (const [slug, intentId] of [["tasks/crossing", task], ["tasks/parent", own],
    ["goals/harbor", goal], ["goals/ancestor", ancestor]] as const) {
    await createPage(db, { slug, title: slug, body: "Passage " + slug, intentId, ...agent });
  }
  await createPage(db, { slug: "agent", title: "Agent", body: initial, ...agent });
  await createPage(db, { slug: "extra/digest", title: "Other", body: "Only for general context", ...agent });
  await setInDigest(db, "extra/digest", true);
});
afterEach(async () => {
  await server?.close(); server = undefined;
  await db`DELETE FROM observation WHERE payload->>'thread'=${task}`;
  const links = [...tasks, ids.project];
  await db`DELETE FROM intent_link WHERE from_id IN ${db(links)}`;
  // A deliberately broken topic control makes the page guard refuse
  // ON DELETE SET NULL. Tear down the publisher before its task fixtures.
  await f.close();
  await db`DELETE FROM intent WHERE id IN ${db(tasks)}`;
});
afterAll(async () => { await peer.end(); await db.end(); });
const bind = () => server = installPageServing(db, config);
const marker = () => f.options.repository + "/.git/lor-topic-writer.json";
async function admit(rows = f.additions) {
  const approval = await f.inspectSubjects("linked-readers", sortTopicMembers(rows));
  await PageWriter.approveAdmission(f.core, approval, SUBJECT_CONFIRMATION);
}
const graphCard = async () => (await getProjectCards(db, await getGraph(db)))[ids.project];
const important = () => listPeople(db, { filter: "important" });
const selected = (body: string) => body.split("\n").filter(line => line.startsWith("## Page: ")).sort();
const wanted = ["agent", slugs.person, slugs.project, "tasks/crossing", "tasks/parent", "goals/harbor"]
  .map(slug => "## Page: " + slug).sort();

it("keeps task selection and the live contact and project across enrollment and renames", async () => {
  bind();
  const before = await taskContextMarkdown(db, task);
  expect(selected(before)).toEqual(wanted);
  expect(before).toContain(initial);
  expect(before).not.toContain("Only for general context");
  expect(before).not.toContain("goals/ancestor");
  await admit();
  expect(await taskContextMarkdown(db, task)).toBe(before);
  expect((await showEntity(db, ids.person)).page).toBe(slugs.person);
  expect((await getIntentDetail(db, ids.project)).page).toBe(slugs.project);
  expect(await graphCard()).toMatchObject({ page: slugs.project, outcome: "Second" });
  const renamed = await updateEntity(db, ids.person, { name: "Fictional keeper" });
  expect(renamed.page).toBe(slugs.person);
  await db`UPDATE intent SET title='Harbor' WHERE id=${ids.project}`;
  expect(selected(await taskContextMarkdown(db, task))).toEqual(wanted);
  expect((await showEntity(db, ids.other)).page).toBeNull();
  const notes = await getNotes(db, { slug: slugs.person, graph: true });
  expect(notes.page).toMatchObject({
    destination: "Wiki/authored/" + slugs.person + ".md", fileCommand: "lor-topic review " + slugs.person,
    view: { slug: slugs.person, entity_id: ids.person, body: "Second" },
  });
  expect(notes.layout).toHaveProperty(slugs.project);
  expect((await pageHistory(db, slugs.project)).map(v => v.version)).toEqual([4, 1]);
  expect((await searchPages(db, "Second")).map(p => p.slug).sort()).toEqual(Object.values(slugs).sort());
  expect((await readPage(db, slugs.project, 1)).intent_id).toBe(ids.project);
  expect((await readPage(db, slugs.person)).entity_id).toBe(ids.person);
  expect((await readPage(db, daySlug)).slug).toBe(daySlug);
  expect((await readPage(db, topicSlug)).slug).toBe(topicSlug);
});

it.each(["marker", "mode", "prefix", "repository", "wrong-path", "missing-path", "member", "binding",
  "identity", "schema", "control", "admission", "guard", "double"] as const)(
  "withholds the right rows and preserves operational facts after loss of %s", async fault => {
    await admit();
    bind();
    const before = await important();
    expect(before.people.find(p => p.id === ids.person)?.page).toBe(slugs.person);
    expect((await readPage(db, slugs.person)).body).toBe("Second");
    const saved = { ...config };
    let moved: string | undefined;
    const incomplete = ["member", "binding", "identity", "schema", "control", "admission", "guard", "double"].includes(fault);
    if (fault === "mode") config.LOR_TOPIC_MODE = "";
    if (fault === "prefix") config.LOR_TOPIC_PREFIX = "";
    if (fault === "repository" || fault === "double") config.LOR_TOPIC_REPOSITORY = "";
    if (fault === "wrong-path") config.LOR_TOPIC_REPOSITORY = f.root + "/different";
    if (fault === "marker" || fault === "double") moved = marker();
    if (fault === "missing-path") moved = f.options.repository;
    if (moved) await rename(moved, moved + ".offline");
    try {
      if (fault === "member" || fault === "double") await db`DELETE FROM lor_topic_writer.member WHERE slug=${slugs.person}`;
      if (fault === "schema") await db`DROP SCHEMA lor_topic_writer CASCADE`;
      if (fault === "control") await db`DROP TABLE lor_topic_writer.control CASCADE`;
      if (fault === "admission") await db`DROP TABLE lor_topic_writer.admission CASCADE`;
      if (fault === "guard") await db`ALTER TABLE page DISABLE TRIGGER lor_topic_guard`;
      if (fault === "identity") await db`UPDATE entity SET created_at = created_at + interval '1 microsecond' WHERE id=${ids.person}`;
      if (fault === "binding") await db.begin(async tx => {
        await tx`SELECT set_config('lor_topic_writer.writing',txid_current()::text,true)`;
        await tx`UPDATE page SET entity_id=${ids.other} WHERE slug=${slugs.person}`;
      });
      for (const cold of [false, true]) {
        if (cold) { await server!.close(); bind(); }
        await expect(readPage(db, slugs.person)).rejects.toMatchObject(hidden);
        await expect(pageHistory(db, slugs.project)).rejects.toMatchObject(hidden);
        await expect(searchPages(db, "Second")).rejects.toMatchObject(hidden);
        expect((await showEntity(db, ids.person)).page).toBeNull();
        expect((await showEntity(db, ids.other)).page).toBeNull();
        const listed = await important();
        if (fault !== "binding") {
          expect(listed.total).toBe(before.total);
          expect(listed.people.find(p => p.id === ids.person)).toMatchObject({ page: null, name: "Fictional person" });
        }
        expect(await graphCard()).toMatchObject({ page: null, outcome: null });
        expect(await getIntentDetail(db, ids.project)).toMatchObject({ page: null, intent: { id: ids.project } });
        await expect(taskContextMarkdown(db, task)).rejects.toMatchObject({ ...hidden, message: expect.stringMatching(/context.*operator/i) });
        const notes = await getNotes(db, { slug: slugs.person, graph: true });
        expect(notes.page).toBeNull();
        for (const slug of Object.values(slugs)) {
          expect(JSON.stringify(notes)).not.toContain(slug);
          await expect(createPage(db, { slug, title: "No", body: "No", ...agent })).rejects.toMatchObject(hidden);
        }
        expect((await readPage(db, "extra/digest")).slug).toBe("extra/digest");
        expect((await readPage(db, "agent")).body).toBe(initial);
        if (fault !== "missing-path") expect((await readPage(db, daySlug)).slug).toBe(daySlug);
        if (incomplete) {
          await expect(readPage(db, "goals/harbor")).rejects.toMatchObject(hidden);
          await expect(createPage(db, { slug: "goals/missing", title: "No", body: "No", ...agent })).rejects.toMatchObject(hidden);
          expect(notes.pages.map(p => p.slug)).not.toContain("goals/harbor");
          await expect(taskContextMarkdown(db, other)).rejects.toMatchObject(hidden);
        } else {
          expect((await readPage(db, "goals/harbor")).body).toBe("Passage goals/harbor");
          expect(notes.pages.map(p => p.slug)).toContain("goals/harbor");
          expect(selected(await taskContextMarkdown(db, other))).toEqual(["## Page: agent"]);
        }
      }
    } finally {
      Object.assign(config, saved);
      if (moved) await rename(moved + ".offline", moved);
    }
    if (!incomplete) expect(selected(await taskContextMarkdown(db, task))).toEqual(wanted);
  });

it.each([false, true])("changes task and directory selection after a merge with an existing page = %s", async two => {
  const otherPage = two ? await secondContactPage(db) : undefined;
  await admit(otherPage ? [...f.additions, otherPage] : f.additions);
  bind();
  const name = otherPage?.slug ?? slugs.person;
  expect((await showEntity(db, ids.person)).page).toBe(slugs.person);
  expect(selected(await taskContextMarkdown(db, task))).toEqual(wanted);
  const merged = await mergeEntities(db, ids.other, ids.person, task);
  expect(merged).toMatchObject({ entity: { id: ids.other, page: name }, detached_page: two ? slugs.person : null });
  expect((await showEntity(db, ids.other)).page).toBe(name);
  expect((await getNotes(db, { slug: slugs.person })).page).toMatchObject({
    destination: "Wiki/authored/" + slugs.person + ".md", view: { entity_id: two ? null : ids.other } });
  expect(selected(await taskContextMarkdown(db, task))).toEqual(wanted.map(s => s.replace(slugs.person, name)).sort());
  const save = { slug: slugs.person, base: 4, body: "The ferry is leaving", ...agent };
  await updatePage(db, save, "after-the-merge");
  await expect(updatePage(db, save, "after-the-merge")).rejects.toMatchObject({ code: "already-published" });
  const fresh = await readPage(db, slugs.person);
  expect(fresh).toMatchObject({ head_version: 5, body: save.body, entity_id: two ? null : ids.other });
  expect((await taskContextMarkdown(db, task)).includes(save.body)).toBe(!two);
  expect(await readFile(f.options.repository + "/Wiki/authored/" + slugs.person + ".md", "utf8")).toBe(save.body);
  await rename(marker(), marker() + ".offline");
  try {
    await expect(readPage(db, slugs.person)).rejects.toMatchObject(hidden);
    expect((await showEntity(db, ids.other)).page).toBeNull();
    await expect(taskContextMarkdown(db, task)).rejects.toMatchObject(hidden);
  } finally { await rename(marker() + ".offline", marker()); }
});

it.each(["after-reservation", "after-journal"] as const)(
  "keeps a pending addition unavailable without completing it at %s", async boundary => {
    bind();
    expect((await showEntity(db, ids.person)).page).toBe(slugs.person);
    const approval = await f.inspectSubjects();
    const different = await f.inspectSubjects("another-operation");
    await expect(PageWriter.approveAdmission({ ...f.core, boundary: async point => {
      if (point === boundary) throw Error("reserved");
    } }, approval, SUBJECT_CONFIRMATION)).rejects.toThrow("reserved");
    const before = await PageWriter.admissionStatus(f.core);
    const original = await readFile(marker());
    expect(before.evidence?.pending).toEqual(approval);
    const app = topicCoreOptions(f.options);
    await expect(PageWriter.resumeAdmission(app, different)).rejects.toThrow("exact approval");
    await expect(PageWriter.cancelAdmission(app, different)).rejects.toThrow("no matching pending");
    await expect(topic(["status"], config, ["lor-topic"], true)).rejects.toThrow("pending");
    for (const cold of [false, true]) {
      if (cold) { await server!.close(); bind(); }
      expect((await showEntity(db, ids.person)).page).toBeNull();
      expect(await graphCard()).toMatchObject({ page: null, outcome: null });
      await expect(taskContextMarkdown(db, task)).rejects.toMatchObject(hidden);
      expect(selected(await taskContextMarkdown(db, other))).toEqual(["## Page: agent"]);
      const notes = await getNotes(db, { slug: slugs.person, graph: true });
      expect(notes.page).toBeNull();
      expect(notes.pages.map(p => p.slug)).toContain("goals/harbor");
      expect((await readPage(db, daySlug)).slug).toBe(daySlug);
      await expect(updatePage(db, { slug: slugs.person, base: 4, body: "No", ...agent })).rejects.toMatchObject(hidden);
      await expect(createPage(db, { slug: "generated/report", entityId: ids.person, title: "Do not recreate", body: "", ...agent }))
        .rejects.toMatchObject(hidden);
      expect(await readFile(marker())).toEqual(original);
      expect(await PageWriter.admissionStatus(f.core)).toEqual(before);
    }
    await PageWriter.resumeAdmission(app, approval);
    expect(selected(await taskContextMarkdown(db, task))).toEqual(wanted);
    expect((await readPage(db, slugs.person)).version).toBe(4);
  });

it("imports only the exact reviewed bytes after a transfer and never rewrites the new owner", async () => {
  await admit();
  bind();
  const slug = slugs.person;
  const file = f.options.repository + "/Wiki/authored/" + slug + ".md";
  const call = (...args: string[]) => topic(args, config, ["lor-topic"], true);
  const review = async () => {
    const text = await call("review", slug);
    expect(text).toContain('File: "Wiki/authored/' + slug + '.md"');
    // This fixture has only ASCII slugs, UUIDs and digests. Never evaluate
    // the command emitted by the helper.
    const command = text.trim().split("\n").at(-1)!;
    expect(command).toMatch(/^'lor-topic' import [a-z0-9/-]+ --base \d+ --digest [a-f0-9]{64} --installation [a-f0-9-]{36} --ack [a-f0-9]{64}$/);
    return command.split(" ").slice(1);
  };
  const base = await review();
  await updatePage(db, { slug, base: 4, body: "Another edit", ...agent }, "before-transfer");
  await writeFile(file, "Second");
  await expect(call(...base)).rejects.toThrow("stale-base");
  const proposed = "The ferry is leaving.\r\n\nNew line 雪\n";
  await writeFile(file, proposed);
  const importArgs = await review();
  await writeFile(file, proposed + "Unsaved change");
  await expect(call(...importArgs)).rejects.toThrow("saved file changed");
  expect(await saveNote(db, { slug, base: 5, body: "Browser draft", operationId: "competing" }))
    .toMatchObject({ status: "refused", code: "file-draft" });
  expect(await readFile(file, "utf8")).toBe(proposed + "Unsaved change");
  await writeFile(file, proposed);
  expect((await mergeEntities(db, ids.other, ids.person, task)).entity.page).toBe(slug);
  expect(await call(...importArgs)).toBe(slug + " version=6 imported.\n");
  expect(await call(...importArgs)).toContain("already-published");
  expect(await readPage(db, slug)).toMatchObject({ entity_id: ids.other, version: 6, body: proposed, via: "file" });
  expect((await personHub(db, ids.other)).page?.body).toBe(proposed);
  expect(await taskContextMarkdown(db, task)).toContain(proposed.trim());
  await rename(file, file + ".offline");
  try {
    expect(await call("review", slug)).toContain("No import command");
    await expect(call(...importArgs)).rejects.toThrow("saved file changed");
    expect(await saveNote(db, { slug, base: 6, body: "Browser draft", operationId: "missing-file" }))
      .toMatchObject({ status: "refused", code: "file-draft" });
    expect((await readPage(db, slug)).body).toBe(proposed);
  } finally { await rename(file + ".offline", file); }
  await rename(marker(), marker() + ".offline");
  try {
    await expect(call("review", slug)).rejects.toThrow();
    await expect(call(...importArgs)).rejects.toThrow();
  } finally { await rename(marker() + ".offline", marker()); }
  expect((await pageHistory(db, slug)).map(v => v.version)).toEqual([6, 5, 4, 1]);
  expect(await readFile(file, "utf8")).toBe(proposed);
});

it("keeps a deleted project's note editable without selecting the detached text for a task", async () => {
  await admit();
  bind();
  expect(selected(await taskContextMarkdown(db, task))).toEqual(wanted);
  expect(await deleteIntent(db, ids.project)).toEqual({ removed: "deleted" });
  const slug = slugs.project;
  const view = await getNotes(db, { slug, graph: true });
  expect(view.page).toMatchObject({ destination: "Wiki/authored/" + slug + ".md", view: { intent_id: null } });
  await updatePage(db, { slug, base: 4, body: "Kept on disk", ...agent }, "after-project");
  expect(await readFile(f.options.repository + "/Wiki/authored/" + slug + ".md", "utf8")).toBe("Kept on disk");
  expect(selected(await taskContextMarkdown(db, task))).toEqual(wanted.filter(p => !p.endsWith(slug)));
  expect(await taskContextMarkdown(db, task)).not.toContain("Kept on disk");
});

it.each(["entity", "intent"] as const)("checks even reserved slugs against a competing %s claim", async kind => {
  await admit();
  bind();
  const subject = kind === "entity" ? { entityId: ids.person } : { intentId: ids.project };
  const slug = kind === "entity" ? slugs.person : slugs.project;
  const proposed = { slug: "generated/second", title: "New attachment", body: "New", ...agent, ...subject };
  await expect(createPage(db, proposed)).rejects.toMatchObject({ code: "page-exists", detail: { existing: slug } });
  // The proposed slug and subject identify two different existing pages.
  for (const taken of ["goals/harbor", kind === "entity" ? slugs.project : slugs.person]) {
    const ambiguous = createPage(db, { ...proposed, slug: taken });
    await expect(ambiguous).rejects.toMatchObject(hidden);
    await expect(ambiguous).rejects.toHaveProperty("detail", {});
  }
  await expect(createPage(db, { ...proposed, slug })).rejects.toMatchObject({
    code: "page-exists", detail: { existing: slug },
  });
  await rename(marker(), marker() + ".offline");
  try {
    for (const address of ["generated/second", "nested/sibling", "plain"]) {
      const denied = createPage(db, { ...proposed, slug: address });
      await expect(denied).rejects.toMatchObject(hidden);
      await expect(denied).rejects.toHaveProperty("detail", {});
    }
    const fresh = randomUUID();
    if (kind === "entity") await db`INSERT INTO entity (id,kind,name) VALUES (${fresh},'person','Fictional second')`;
    else await db`INSERT INTO intent (id,type,title) VALUES (${fresh},'project','Fictional second')`;
    const second = installPageServing(peer, config);
    try {
      const competing = (db: postgres.Sql, slug: string) => createPage(db, {
        slug, title: "Racing additions", body: "First", ...agent, ...kind === "entity" ? { entityId: fresh } : { intentId: fresh },
      });
      const results = await Promise.allSettled([competing(db, "generated/second"), competing(peer, "racing/other")]);
      expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find(r => r.status === "rejected")?.reason).toMatchObject({ code: "page-exists" });
      const rows = await db`SELECT id, slug FROM page WHERE entity_id=${fresh} OR intent_id=${fresh}`;
      expect(rows).toHaveLength(1);
      const winner = rows[0]!.slug;
      expect(await db`SELECT 1 FROM lor_topic_writer.member WHERE id=${rows[0]!.id}`).toHaveLength(0);
      await updatePage(db, { slug: winner, base: 1, body: "SQL only", ...agent });
      expect((await readPage(db, winner)).body).toBe("SQL only");
    } finally {
      await second.close();
      if (kind === "entity") await db`DELETE FROM entity WHERE id=${fresh}`;
      else await db`DELETE FROM intent WHERE id=${fresh}`;
    }
  } finally { await rename(marker() + ".offline", marker()); }
});

it("reads one person, their waiting task and their note in one transaction before a queued transfer", async () => {
  await admit();
  bind();
  const move = installPageServing(peer, config);
  const barrier = await checkedDatabase(source);
  const [reader] = await db`SELECT pg_backend_pid() AS pid`;
  const [writer] = await peer`SELECT pg_backend_pid() AS pid`;
  let reading!: ReturnType<typeof personHub>;
  let merging!: ReturnType<typeof mergeEntities>;
  try {
    await barrier.begin(async tx => {
      // Stop the hub between looking up this contact and returning their note.
      await tx`LOCK TABLE entity_identifier IN ACCESS EXCLUSIVE MODE`;
      reading = personHub(db, ids.person);
      const waitsFor = (pid: number, owner: number) => tx`SELECT ${owner}::int = ANY(pg_blocking_pids(${pid})) AS waiting`
        .then(([row]) => row?.waiting);
      const [gate] = await tx`SELECT pg_backend_pid() AS pid`;
      await expect.poll(() => waitsFor(reader!.pid, gate!.pid), { timeout: 5000 }).toBe(true);
      merging = mergeEntities(peer, ids.other, ids.person, task);
      await expect.poll(() => waitsFor(writer!.pid, reader!.pid), { timeout: 5000 }).toBe(true);
    });
    const [first, moved] = await Promise.all([reading, merging]);
    expect(first).toMatchObject({ entity: { id: ids.person }, person: { id: ids.person },
      page: { slug: slugs.person, body: "Second" }, waiting: [{ id: task }] });
    expect(moved.entity).toMatchObject({ id: ids.other, page: slugs.person });
    expect(await personHub(db, ids.other)).toMatchObject({ entity: { id: ids.other }, person: { id: ids.other },
      page: { slug: slugs.person, body: "Second" }, waiting: [{ id: task }] });
    await rename(marker(), marker() + ".offline");
    try {
      expect(await personHub(db, ids.other)).toMatchObject({ entity: { id: ids.other, page: null },
        person: { id: ids.other, page: null }, page: null, waiting: [{ id: task }] });
    } finally { await rename(marker() + ".offline", marker()); }
  } finally {
    await Promise.allSettled([reading, merging]);
    await move.close();
    await barrier.end();
  }
});

// Model a SQL copy taken before the subject addition. Its old topic
// directory disappeared but the local journal still locates the new one.
async function earlierTopicControl() {
  const [prior] = await db`SELECT projected FROM lor_topic_writer.control`;
  await admit();
  await db.begin(async tx => {
    await tx`DELETE FROM lor_topic_writer.member WHERE slug IN ${tx(Object.values(slugs))}`;
    await tx`DROP TABLE lor_topic_writer.admission`;
    await tx`ALTER TABLE lor_topic_writer.control DROP COLUMN admission_digest, DROP COLUMN origin_database,
      DROP CONSTRAINT control_format_check`;
    await tx`UPDATE lor_topic_writer.control SET format=2, projected=${prior!.projected}, repository=${f.root + "/former"}`;
    await tx`ALTER TABLE lor_topic_writer.control ADD CONSTRAINT control_format_check CHECK(format=2)`;
  });
  config.LOR_TOPIC_MODE = config.LOR_TOPIC_PREFIX = config.LOR_TOPIC_REPOSITORY = "";
  config.LOR_DATED_MODE = config.LOR_DATED_PREFIX = config.LOR_DATED_REPOSITORY = "";
}

it("withholds an older topic control when the journal still has the addition", async () => {
  await earlierTopicControl();
  bind();
  await expect(readPage(db, slugs.person)).rejects.toMatchObject(hidden);
  await expect(taskContextMarkdown(db, task)).rejects.toMatchObject(hidden);
  expect((await personHub(db, ids.person)).page).toBeNull();
  expect((await updateEntity(db, ids.person, { name: "New pilot" })).page).toBeNull();
  expect((await getNotes(db, { slug: slugs.person })).page).toBeNull();
  const day = "2026-03-21";
  await db`UPDATE page SET slug=${"briefs/" + day} WHERE slug=${slugs.org}`;
  expect(await briefLine(db, day)).toBeNull();
});

it("checks the local topic control before an unscoped write even without a journal locator", async () => {
  await earlierTopicControl();
  await db`UPDATE lor_topic_writer.control SET repository = ${f.options.repository}`;
  await db`DROP SCHEMA lor_dated_writer CASCADE`;
  await expect(db.begin(tx => listOrdinaryPages(tx))).rejects.toMatchObject(hidden);
  await expect(db.begin(tx => updatePageInTransaction(tx, {
    slug: slugs.person, base: 1, body: "Never sent", via: "ui",
  }))).rejects.toMatchObject(hidden);
  await expect(taskContextMarkdown(peer, task)).rejects.toMatchObject(hidden);
});

it.each(["topic", "dated"])("limits configured %s claims to the matching database", async publisher => {
  const separate = await checkedDatabase(process.env.LOR_TOPIC_TARGET_URL!);
  try {
    await clean(separate);
    await createPage(separate, { slug: slugs.person, title: "Harbor", body: "Different database", ...agent });
    await admit();
    await db`DROP SCHEMA lor_topic_writer CASCADE`;
    await db`DROP SCHEMA lor_dated_writer CASCADE`;
    vi.stubEnv("DATABASE_URL", source + "&application_name=local-probe");
    vi.stubEnv(publisher === "topic" ? "LOR_TOPIC_REPOSITORY" : "LOR_DATED_REPOSITORY", f.options.repository);
    await expect(readPage(peer, slugs.person)).rejects.toMatchObject(hidden);
    await expect(db.begin(tx => listOrdinaryPages(tx))).rejects.toMatchObject(hidden);
    expect((await readPage(separate, slugs.person)).body).toBe("Different database");
    expect(await separate.begin(tx => listOrdinaryPages(tx))).toMatchObject([{ slug: slugs.person }]);
    await updatePage(separate, { slug: slugs.person, base: 1, body: "Saved here", ...agent });
    expect((await readPage(separate, slugs.person)).body).toBe("Saved here");
  } finally {
    vi.unstubAllEnvs();
    try { await clean(separate); } finally { await separate.end(); }
  }
});

it.each(["bare", "dated", "peer"])("respects surviving journal evidence in a %s caller", async caller => {
  await admit();
  await db`DROP SCHEMA lor_topic_writer CASCADE`;
  if (caller === "bare") {
    await expect(db.begin(tx => updatePageInTransaction(tx, {
      slug: slugs.person, base: 1, body: "Never sent", via: "ui",
    }))).rejects.toMatchObject(hidden);
    await expect(db.begin(tx => listOrdinaryPages(tx))).rejects.toMatchObject(hidden);
    await expect(db.begin(tx => setInDigest(tx, slugs.person, true))).rejects.toMatchObject(hidden);
    return;
  }
  const unregister = caller === "dated" ? registerPageWriter(peer, f.dated, validDatedSlug) : undefined;
  try {
    await expect(taskContextMarkdown(peer, task)).rejects.toMatchObject(hidden);
    await expect(personHub(peer, ids.person)).rejects.toMatchObject(hidden);
    await expect(readPage(peer, slugs.project)).rejects.toMatchObject(hidden);
    await expect(updatePage(peer, { slug: slugs.person, base: 4, body: "Never sent", ...agent })).rejects.toMatchObject(hidden);
    expect((await db`SELECT body FROM page WHERE slug=${slugs.person}`)[0]?.body).toBe("Second");
  } finally { unregister?.(); }
});

it.each(["settings", "control"])("uses the journal vault (%s) only to withhold conflicting notes when topic SQL and settings are absent", async locator => {
  await admit();
  bind();
  await mergeEntities(db, ids.other, ids.person, task);
  expect((await personHub(db, ids.other)).page?.slug).toBe(slugs.person);
  const day = "2026-03-21";
  await db`DROP SCHEMA lor_topic_writer CASCADE`;
  config.LOR_TOPIC_MODE = config.LOR_TOPIC_PREFIX = config.LOR_TOPIC_REPOSITORY = "";
  if (locator === "control") config.LOR_DATED_MODE = config.LOR_DATED_PREFIX = config.LOR_DATED_REPOSITORY = "";
  // Keep one displaced ID under an independent root as well as two
  // intact slugs. Only the journal configuration still locates the ref.
  await db`UPDATE page SET slug=${"briefs/" + day} WHERE slug=${slugs.org}`;
  for (const cold of [false, true]) {
    if (cold) { await server!.close(); bind(); }
    expect((await personHub(db, ids.other)).page).toBeNull();
    expect(await graphCard()).toMatchObject({ page: null, outcome: null });
    await expect(taskContextMarkdown(db, task)).rejects.toMatchObject(hidden);
    await expect(readPage(db, slugs.person)).rejects.toMatchObject(hidden);
    expect((await getNotes(db, { slug: slugs.person })).page).toBeNull();
    expect(await briefLine(db, day)).toBeNull();
    const renamed = await updateEntity(db, ids.other, { name: cold ? "Keeper" : "New keeper" });
    expect(renamed.page).toBeNull();
    await expect(updatePage(db, { slug: slugs.person, base: 4, body: "Stale", ...agent }))
      .rejects.toMatchObject(hidden);
    if (locator === "settings") expect((await readPage(db, daySlug)).slug).toBe(daySlug);
    else await expect(readPage(db, daySlug)).rejects.toMatchObject(hidden);
    expect((await readPage(db, "agent")).body).toBe(initial);
  }
});

it("does not mistake an unscoped SQL transaction for a verified reader when topic SQL is gone", async () => {
  await admit();
  bind();
  await db`DROP SCHEMA lor_topic_writer CASCADE`;
  await expect(taskContextMarkdown(db, task)).rejects.toMatchObject(hidden);
  await expect(db.begin(tx => taskContextMarkdown(tx, task))).rejects.toMatchObject(hidden);
  await expect(db.begin(tx => personHub(tx, ids.person))).rejects.toMatchObject(hidden);
  await expect(db.begin(tx => readPage(tx, slugs.person))).rejects.toMatchObject(hidden);
  await expect(db.begin(tx => pageHistory(tx, slugs.project))).rejects.toMatchObject(hidden);
  // A standalone journal reader verifies the day, not all the other
  // SQL rows in that transaction.
  await f.dated.read(async tx => {
    expect((await readPage(tx, daySlug)).slug).toBe(daySlug);
    await expect(readPage(tx, slugs.person)).rejects.toMatchObject(hidden);
    await expect(pageHistory(tx, slugs.project)).rejects.toMatchObject(hidden);
    await expect(taskContextMarkdown(tx, task)).rejects.toMatchObject(hidden);
  });
});

it("refuses a task context without the standing role even when the topic is readable", async () => {
  await admit();
  bind();
  await db`UPDATE page SET body='  ' WHERE slug='agent'`;
  await expect(taskContextMarkdown(db, task)).rejects.toMatchObject(hidden);
  await db`DELETE FROM page WHERE slug='agent'`;
  await expect(taskContextMarkdown(db, other)).rejects.toMatchObject(hidden);
  expect((await personHub(db, ids.person)).page?.slug).toBe(slugs.person);
});

it("keeps the real morning brief and hides a displaced note from Today, phone and wall", async () => {
  const date = "2026-03-18", changed = "2026-03-19";
  const body = "Meet at the harbor.\nBring a radio.\n";
  await createPage(db, { slug: "briefs/" + date, title: "Morning", body, ...agent });
  await admit();
  bind();
  expect(await briefLine(db, date)).toBe("Meet at the harbor.");
  await rename(marker(), marker() + ".offline");
  try {
    expect(await briefLine(db, date)).toBe("Meet at the harbor.");
    await db`ALTER TABLE public.page DISABLE TRIGGER lor_topic_guard`;
    await db`UPDATE public.page SET slug=${"briefs/" + changed} WHERE slug=${slugs.person}`;
    await expect(readPage(db, "briefs/" + changed)).rejects.toMatchObject(hidden);
    expect(await briefLine(db, changed)).toBeNull();
    expect(await briefBody(db, changed)).toBeNull();
    expect(await briefBody(db, date)).toBe(body);
    expect(await briefLine(db, date)).toBe("Meet at the harbor.");
  } finally { await rename(marker() + ".offline", marker()); }
});

it("keeps the project and people on Next, History, Review and the device through a topic outage", async () => {
  const now = new Date("2026-03-18T16:42:00Z");
  await db`UPDATE entity SET keep_in_touch_days=7 WHERE id=${ids.person}`;
  await db`UPDATE intent SET next_step_summary='Book a passage', status='active' WHERE id=${ids.project}`;
  await db`INSERT INTO time_block(id,t_start,origin,intent_id,committed)
    VALUES (${task},'2026-03-18T16:30:00Z','manual',${ids.project},false)`;
  await admit();
  bind();
  const app = installPageServing(sql, config);
  try {
    const check = async (online: boolean) => {
      const today = await getToday(db, localYmd(env.LOR_TZ, now), now);
      const graph = await getGraph(db, now);
      expect((await dayNext(db, today, graph, now)).running).toMatchObject({
        project: { id: ids.project }, notes: { page: online ? slugs.project : null, outcome: online ? "Second" : null },
      });
      const history = await intentHistory(db, ids.project, now);
      const review = await weeklyReview(db, undefined, now);
      expect(JSON.stringify(history)).toContain("Book a passage");
      expect(JSON.stringify(review)).toContain("Book a passage");
      for (const result of [history, review]) expect(JSON.stringify(result)).not.toContain(slugs.project);
      expect((await devicePeople(now)).overdue).toContainEqual(expect.objectContaining({ id: ids.person }));
    };
    await check(true);
    expect((await getContext(db)).sections.map(s => s.title)).toContain("People");
    await rename(marker(), marker() + ".offline");
    try {
      await check(false);
      await expect(getContext(db)).rejects.toMatchObject(hidden);
    } finally { await rename(marker() + ".offline", marker()); }
  } finally {
    await app.close();
    await db`DELETE FROM time_block WHERE id=${task}`;
  }
});

it("answers the worker CLI and withholds duplicate subject references across the API and CLI", async () => {
  await admit();
  const { handleApi } = await import("../../src/server/api/v1.js");
  const token = "synthetic-subject-test";
  const saved = { ...env };
  Object.assign(env, config, { LOR_AGENT_TOKEN: token });
  const app = installPageServing(sql, config);
  const http = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const response = await handleApi(new Request("http://127.0.0.1" + req.url, { method: req.method,
      headers: req.headers as Record<string, string>, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const port = (http.address() as { port: number }).port;
  const cli = (...args: string[]) => promisify(execFile)(process.execPath, ["cli/lor.mjs", ...args], {
    env: { PATH: process.env.PATH, HOME: f.root, LOR_ENV_FILE: "/dev/null", LOR_AGENT_TOKEN: token,
      LOR_PORT: String(port), LOR_THREAD: "subject-trial" },
  });
  const request = async (path: string, data?: object, method = data ? "POST" : "GET") => {
    const response = await fetch("http://127.0.0.1:" + port + "/api/v1" + path, {
      method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      ...data ? { body: JSON.stringify({ thread: "subject-trial", ...data }) } : {},
    });
    return { status: response.status, body: await response.json() };
  };
  const worker = (id: string) => cli("context", "--task", id, "--md");
  try {
    expect((await cli("page", "read", "agent", "--md")).stdout).toContain(initial);
    expect(selected((await worker(task)).stdout)).toEqual(wanted);
    expect(JSON.stringify((await request("/entities/" + ids.person)).body)).toContain(slugs.person);
    expect((await request("/graph")).body.cards[ids.project]).toMatchObject({ page: slugs.project, outcome: "Second" });
    const edit = { body: "New phrase for a project", operation_id: "cli-healthy", base: 4 };
    const path = "/pages/" + slugs.project;
    expect(await request(path, edit, "PUT")).toMatchObject({ status: 200 });
    expect(await request(path, edit, "PUT")).toMatchObject({ status: 409, body: { error: { code: "already-published" } } });
    expect((await worker(task)).stdout).toContain(edit.body);
    expect(JSON.stringify((await request("/search?in=page&q=phrase")).body)).toContain(slugs.project);
    expect(JSON.stringify((await request("/changes?since=2025-01-01T00:00:00Z")).body)).toContain(slugs.project);
    expect(JSON.stringify((await request("/context")).body)).toContain(slugs.project);
    await rename(marker(), marker() + ".offline");
    try {
      for (const endpoint of [path, "/search?in=page&q=phrase", "/changes?since=2025-01-01T00:00:00Z",
        "/context", "/context?task=" + task]) {
        const failed = await request(endpoint);
        expect(failed).toMatchObject({ status: 409, body: { error: hidden } });
        expect(JSON.stringify(failed)).not.toContain(edit.body);
      }
      expect(await request("/graph")).toMatchObject({ status: 200, body: { cards: { [ids.project]: { page: null, outcome: null } } } });
      for (const endpoint of ["/entities/" + ids.person, "/people", "/intents/" + ids.project, "/intents/" + task,
        "/intents/" + ids.project + "/history"]) {
        const result = await request(endpoint);
        expect(result.status).toBe(200);
        for (const privateValue of [slugs.person, slugs.project, edit.body]) expect(JSON.stringify(result)).not.toContain(privateValue);
      }
      await expect(worker(task)).rejects.toMatchObject({ code: 6, stdout: "", stderr: expect.stringMatching(/context.*operator/i) });
      expect(selected((await worker(other)).stdout)).toEqual(["## Page: agent"]);
      expect((await cli("page", "read", "agent", "--md")).stdout).toContain(initial);
      for (const [kind, id] of [["entity", ids.person], ["intent", ids.project]] as const) {
        const slug = "generated/alternative", title = "Alternate";
        const result = await request("/pages", { slug, title, body: "Proposed", [kind + "_id"]: id });
        expect(result).toMatchObject({ status: 409, body: { error: hidden } });
        expect(result.body.error.detail).toEqual({});
        const failure = await cli("page", "create", slug, "--title", title, "--" + kind, id,
          "--file", "/dev/null").then(() => { throw Error("created a duplicate"); }, (e: { code: number; stdout: string; stderr: string }) => e);
        expect(failure).toMatchObject({ code: 6, stdout: "" });
        expect(failure.stderr).toContain(hidden.code);
        for (const text of [JSON.stringify(result), failure.stderr]) {
          for (const omitted of ["existing", slugs.person, slugs.project, f.root, "SELECT "]) expect(text).not.toContain(omitted);
        }
      }
    } finally { await rename(marker() + ".offline", marker()); }
    expect(selected((await worker(task)).stdout)).toEqual(wanted);
    await db`DELETE FROM page WHERE slug='agent'`;
    await expect(worker(other)).rejects.toMatchObject({
      code: 6, stdout: "", stderr: expect.stringMatching(/agent.*operator/i),
    });
  } finally {
    http.closeAllConnections();
    await new Promise<void>(resolve => http.close(() => resolve()));
    await app.close();
    Object.assign(env, saved);
  }
});
