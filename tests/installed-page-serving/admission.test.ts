// Expanded application serving, independent of the publisher/backup/helper suites.
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { appendFile, rename, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { checkedDatabase, clean, fixture, agent, topicSlug, daySlug } from "../installed-topic-writer/fixture.js";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, ADMISSION_CONFIRMATION, topicPath } from "../../scripts/installed-topic-writer.js";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { closePageServing, installPageServing, type ServingSettings } from "../../src/server/memory/pageServing.js";
import { pageWriter, selectedPageWriter } from "../../src/server/memory/client.js";
import * as pages from "../../src/server/memory/pages.js";
import { getNotes, saveNote } from "../../src/server/memory/notes.js";
import { getContext } from "../../src/server/memory/context.js";
const url = process.env.LOR_TOPIC_SOURCE_URL!;
const member = "projects/observatory", neighbor = "projects/neighbor", bound = "projects/bound", digest = "drafts/digest";
let db: Awaited<ReturnType<typeof checkedDatabase>>, peer: typeof db;
let f: Awaited<ReturnType<typeof fixture>>, topic: Awaited<ReturnType<typeof Topic.open>>;
let serving: ReturnType<typeof installPageServing> | undefined, settings: ServingSettings;
let approval: Awaited<ReturnType<typeof Topic.inspectAdmission>>;
async function bind(overrides: Partial<ServingSettings> = {}, pool = db) {
  await serving?.close(); serving = installPageServing(pool, { ...settings, ...overrides }); return serving;
}
async function expand(pending = false) {
  if (pending) await expect(Topic.approveAdmission({ ...f.options, boundary: async point => {
    if (point === "after-reservation") throw Error("fictional stop");
  } }, approval, ADMISSION_CONFIRMATION)).rejects.toThrow("fictional stop");
  else await Topic.approveAdmission(f.options, approval, ADMISSION_CONFIRMATION);
}
beforeAll(async () => { db = await checkedDatabase(url); peer = await checkedDatabase(url); });
beforeEach(async () => {
  await clean(db); f = await fixture(db, url);
  const plan = await Topic.inspect(f.options); topic = await Topic.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
  for (const slug of [member, neighbor, bound, digest, "agent", "inbox", "generated/report", "drafts/unselected"]) {
    await pages.createPage(db, { slug, title: slug, body: `Fictional ${slug} 雪\r\n`, ...agent });
  }
  await db`INSERT INTO entity(id,kind,name) VALUES ('00000000-0000-4000-8000-000000008888','person','Fictional bound person')`;
  await db`UPDATE page SET entity_id='00000000-0000-4000-8000-000000008888' WHERE slug=${bound}`;
  await pages.setInDigest(db, digest, true);
  await pages.updatePage(db, { slug: neighbor, base: 1, body: `Visible [[${member}]] [[${topicSlug}]] [[${daySlug}]] [[projects/not-written]] [[agent]]`, ...agent });
  const [row] = await db`SELECT id,slug FROM page WHERE slug=${member}`;
  await appendFile(path.join(f.options.repository, ".git/info/exclude"), "/Wiki/authored/\n");
  approval = await Topic.inspectAdmission(f.options, [{ id: row!.id, slug: member, purpose: "authored-note" }], "serving-addition");
  settings = { DATABASE_URL: url, LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki",
    LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" };
});
afterEach(async () => {
  vi.restoreAllMocks();
  await serving?.close(); serving = undefined; await topic?.close(); await f?.close(); await clean(db);
  await db`DELETE FROM entity WHERE id IN ('00000000-0000-4000-8000-000000008888','00000000-0000-4000-8000-000000008889')`;
});
afterAll(async () => { await db?.end(); await peer?.end(); await sql.end(); });

it("serves SQL format 3 with disk format 2 and dispatches the first read and every exact operation", async () => {
  await expand(); const app = await bind();
  expect(await selectedPageWriter(db, member)).toBe(app.writer);
  expect(pageWriter(db, member)).toBe(app.writer);
  expect(await selectedPageWriter(db, neighbor)).toBeUndefined();
  expect((await getNotes(db, { slug: member })).page).toMatchObject({ destination: "Wiki/authored/projects/observatory.md", fileCommand: "lor-topic review projects/observatory" });
  expect((await pages.pageHistory(db, member)).map(p => p.version)).toEqual([1]);
  expect((await pages.searchPages(db, "observatory")).some(p => p.slug === member)).toBe(true);
  expect((await getContext(db)).recent_pages.some(p => p.slug === member)).toBe(true);
  const first = await pages.updatePage(db, { slug: member, base: 1, body: "Reviewed save 雪\r\n", ...agent }, "reviewed-save");
  expect(first.page.version).toBe(2);
  await expect(pages.updatePage(db, { slug: member, base: 1, body: "Reviewed save 雪\r\n", ...agent }, "reviewed-save")).rejects.toMatchObject({ code: "already-published" });
  await expect(pages.createPage(db, { slug: member, title: "Duplicate", body: "Never", ...agent })).rejects.toMatchObject({ code: "page-exists" });
  expect(await saveNote(db,{slug:member,base:2,body:"Browser UI save 雪\n",operationId:"ui-save"})).toMatchObject({status:"saved",version:3});
  await expect(pages.setInDigest(db, member, true)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  await pages.setInDigest(db, neighbor, true);
  expect((await pages.readPage(db, neighbor)).in_digest).toBe(true);
  expect((await pages.createPage(db, { slug: "projects/new", title: "New SQL", body: "New", ...agent })).version).toBe(1);
});

it.each(["marker", "settings", "pending"])("proves cold and warm SQL siblings during %s unavailability", async fault => {
  await expand(fault === "pending");
  if (fault === "marker") await rename(path.join(f.options.repository, ".git/lor-topic-writer.json"), path.join(f.options.repository, ".git/lor-topic-writer.offline"));
  for (const cold of [true, false]) {
    if (cold) await bind(fault === "settings" ? { LOR_TOPIC_MODE: "", LOR_TOPIC_PREFIX: "", LOR_TOPIC_REPOSITORY: "" } : {});
    await expect(pages.readPage(db, member)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    expect(pageWriter(db, member)).toBe(serving!.writer);
    expect(pageWriter(db, neighbor)).toBeUndefined();
    const prior = await pages.readPage(db, neighbor);
    await pages.updatePage(db, { slug: neighbor, base: prior.version, append: "Available sibling\n", ...agent });
    const day = await pages.readPage(db, daySlug);
    await pages.updatePage(db, { slug: daySlug, base: day.version, append: "Independent journal\n", ...agent }, "journal-" + cold);
    await pages.setInDigest(db, neighbor, !cold);
    const newSlug = "projects/new-" + cold;
    expect((await pages.createPage(db, { slug: newSlug, title: "SQL sibling", body: "Available", ...agent })).version).toBe(1);
    const notes = await getNotes(db, { slug: neighbor, graph: true });
    expect(notes.page?.view.slug).toBe(neighbor);
    expect(notes.pages.map(p => p.slug)).not.toContain(member);
    expect(notes.pages.flatMap(p => p.links)).not.toContain(member);
    expect(Object.keys(notes.layout ?? {})).not.toContain(member);
    expect(notes.page?.missing).not.toContain(member);
    expect(notes.page?.missing).toContain("projects/not-written");
    expect(JSON.stringify(notes.unavailableGroups)).not.toContain(member);
    expect((await getNotes(db, { slug: member, version: 1 })).page).toBeNull();
    await expect(pages.pageHistory(db, member)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    expect(await saveNote(db, { slug: member, base: 1, body: "Mounted retained draft", operationId: "held" })).toMatchObject({ status: "refused" });
    await expect(pages.createPage(db, { slug: member, title: "Never recreate", body: "No", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(pages.searchPages(db, "Fictional")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(getContext(db)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  }
});

it.each(["member-row", "admission", "digest", "guard", "renamed-id", "renamed-outside", "renamed-root", "replaced-id"])("withholds uncertain candidates and protects confirmed exclusions after %s damage", async fault => {
  await expand(); await bind(); await pages.readPage(db, member);
  if (fault === "member-row") await db`DELETE FROM lor_topic_writer.member WHERE slug=${member}`;
  if (fault === "admission") await db`DELETE FROM lor_topic_writer.admission`;
  if (fault === "digest") await db`UPDATE lor_topic_writer.control SET admission_digest=repeat('a',64)`;
  const displaced = fault === "renamed-id" ? "projects/renamed" : fault === "renamed-root" ? "summary" : fault === "renamed-outside" ? "generated/displaced" : null;
  if (["guard", "renamed-id", "renamed-outside", "renamed-root", "replaced-id"].includes(fault)) {
    await db`ALTER TABLE page DISABLE TRIGGER lor_topic_guard`;
    if (displaced) await db`UPDATE page SET slug=${displaced} WHERE slug=${member}`;
    if (fault === "replaced-id") {
      await db`UPDATE page SET slug='projects/displaced' WHERE slug=${member}`;
      await db`INSERT INTO page(id,slug,title,body,head_version) VALUES ('00000000-0000-4000-8000-000000007777',${member},'Wrong identity','Stale replacement',1)`;
      await db`INSERT INTO page_version(page_id,version,title,body,via) VALUES ('00000000-0000-4000-8000-000000007777',1,'Wrong identity','Stale replacement','seed')`;
    }
  }
  await bind(); // cold evidence, no cached membership
  for (const slug of [member, neighbor, "drafts/unselected", "projects/absent", ...(displaced ? [displaced] : [])]) {
    await expect(pages.readPage(db, slug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(pages.setInDigest(db, slug, true)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(pages.createPage(db, { slug, title: "No recreation", body: "No", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  }
  if (displaced) {
    expect((await getNotes(db, { slug: displaced })).page).toBeNull();
    await expect(pages.updatePage(db, { slug: displaced, base: 1, body: "Never", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  }
  for (const slug of [member, neighbor, "projects/absent"]) expect(pageWriter(db, slug)).toBe(serving!.writer);
  for (const slug of [bound, digest, "agent", "inbox", "generated/report", daySlug]) expect((await pages.readPage(db, slug)).slug).toBe(slug);
  const notes = await getNotes(db, { slug: bound, graph: true });
  expect(notes.page?.view.slug).toBe(bound);
  expect(notes.pages.some(p => [member, neighbor].includes(p.slug))).toBe(false);
  expect(JSON.stringify(notes.unavailableGroups)).not.toContain(member);
});

it("refuses a claimed row even after it becomes bound or enters the digest", async () => {
  await expand();
  await db`ALTER TABLE page DISABLE TRIGGER lor_topic_guard`;
  await db`INSERT INTO entity(id,kind,name) VALUES ('00000000-0000-4000-8000-000000008889','person','Fictional conflicting person')`;
  await db`UPDATE page SET entity_id='00000000-0000-4000-8000-000000008889',in_digest=true WHERE slug=${member}`;
  await bind();
  await expect(pages.readPage(db, member)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect((await getNotes(db, { slug: member })).page).toBeNull();
  expect((await pages.readPage(db, bound)).slug).toBe(bound);
});

it("does not revive a stale handle after reversal and preserves newer SQL edits", async () => {
  await expand(); const app = await bind(); await pages.readPage(db, member);
  const reader = installPageServing(peer, { ...settings, LOR_TOPIC_MODE: "off" });
  try {
    const current = await Topic.open(f.options); try { await current.reverse(); } finally { await current.close(); }
    await expect(app.writer.update({ slug: member, base: 1, body: "Stale handle", ...agent }, "stale")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await pages.updatePage(peer, { slug: member, base: 1, body: "Newer SQL text", ...agent });
    expect((await getNotes(peer, { slug: member })).page).toMatchObject({ destination: null, fileCommand: null, view: { body: "Newer SQL text" } });
    expect(pageWriter(peer, member)).toBeUndefined();
    await pages.setInDigest(peer, member, true);
    expect((await pages.readPage(peer, member)).in_digest).toBe(true);
  } finally { await reader.close(); }
});

it("rechecks a second pool after reservation, without a cached SQL selection bypass", async () => {
  const app = await bind({}, peer);
  expect(await app.writer.select!(member)).toBe(false);
  await expand(true);
  await expect(pages.updatePage(peer, { slug: member, base: 1, body: "Racing ordinary edit", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect((await pages.readPage(peer, neighbor)).slug).toBe(neighbor);
});


it("routes expanded API and loopback CLI receipts through the same writer", async () => {
  await expand();
  const { handleApi } = await import("../../src/server/api/v1.js");
  const app = installPageServing(sql, settings), token = "fictional-expanded-token";
  const priorToken = env.LOR_AGENT_TOKEN; env.LOR_AGENT_TOKEN = token;
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const response = await handleApi(new Request(`http://127.0.0.1${req.url}`, { method: req.method,
      headers: req.headers as Record<string,string>, ...(body.length ? {body} : {}) }));
    res.writeHead(response.status,Object.fromEntries(response.headers)); res.end(await response.text());
  });
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  const port = (server.address() as {port:number}).port;
  const cli = async (args: string[]) => promisify(execFile)(process.execPath,["cli/lor.mjs",...args],{
    env: { PATH:process.env.PATH,HOME:f.root,LOR_ENV_FILE:"/dev/null",LOR_PORT:String(port),LOR_AGENT_TOKEN:token,LOR_THREAD:"fictional-expanded-cli" },
  });
  try {
    expect((await cli(["page","read",member])).stdout).toContain(member);
    const request = async (method:string, suffix:string, data?:object) => {
      const response=await fetch(`http://127.0.0.1:${port}/api/v1${suffix}`,{method,headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
        ...(data ? {body:JSON.stringify({thread:"fictional-expanded-api",...data})} : {})});
      return {status:response.status,body:await response.json()};
    };
    const update={base:1,body:"API expanded bytes 雪\r\n",operation_id:"expanded-api"};
    expect(await request("PUT","/pages/"+member,update)).toMatchObject({status:200});
    expect(await request("PUT","/pages/"+member,update)).toMatchObject({status:409,body:{error:{code:"already-published"}}});
    expect((await cli(["page","history",member])).stdout).toContain('"version": 2');
    await rename(path.join(f.options.repository,".git/lor-topic-writer.json"),path.join(f.options.repository,".git/lor-topic-writer.offline"));
    expect(await request("GET","/pages/"+member)).toMatchObject({status:409,body:{error:{code:"topic-writer-unavailable"}}});
    expect((await cli(["page","read",neighbor])).stdout).toContain(neighbor);
    expect(await request("PUT","/pages/"+neighbor,{base:2,body:"SQL sibling API save"})).toMatchObject({status:200});
  } finally {
    server.closeAllConnections(); await new Promise<void>(resolve=>server.close(()=>resolve()));
    env.LOR_AGENT_TOKEN=priorToken; await app.close();
  }
});

it("distinguishes structural guard damage from unavailable expanded storage", async () => {
  await expand(); await db`DROP TABLE lor_topic_writer.member`; await bind();
  const before=await pages.readPage(db,bound), history=await pages.pageHistory(db,bound);
  expect(await saveNote(db,{slug:bound,base:before.version,body:"Retain this bound draft",operationId:"structural"}))
    .toMatchObject({status:"refused",code:"page-guard-damaged"});
  expect(await pages.readPage(db,bound)).toEqual(before);
  expect(await pages.pageHistory(db,bound)).toEqual(history);
  expect((await getNotes(db,{slug:bound})).page?.view.slug).toBe(bound);
});

it("selects once per Notes save and keeps one verification in each selected transaction", async () => {
  await expand(); const app=await bind();
  const select=vi.spyOn(app.writer,"select"), prepare=vi.spyOn(PageWriter.prototype,"prepareRead"), inspect=vi.spyOn(PageWriter.prototype,"checkInventoryForServing");
  expect(await saveNote(db,{slug:member,base:1,body:"Single selected UI save",operationId:"single-selection"})).toMatchObject({status:"saved",version:2});
  expect(select).toHaveBeenCalledTimes(1);expect(prepare).toHaveBeenCalledTimes(1);expect(inspect).not.toHaveBeenCalled();
  select.mockClear();prepare.mockClear();inspect.mockClear();
  expect(await saveNote(db,{slug:neighbor,base:2,body:"Ordinary SQL save",operationId:"ordinary-not-receipted"})).toMatchObject({status:"saved",version:3});
  expect(select).toHaveBeenCalledTimes(1);expect(prepare).not.toHaveBeenCalled();expect(inspect).toHaveBeenCalledTimes(1);
});

it("supports a cold direct coordinator update and refuses unselected or closed direct calls", async () => {
  await expand(); const app=await bind();
  expect((await app.writer.update({slug:member,base:1,body:"Direct coordinator save",...agent},"direct-coordinator")).page.version).toBe(2);
  const before=await pages.readPage(db,neighbor);
  await expect(app.writer.update({slug:neighbor,base:2,body:"Never an enrolled write",...agent},"not-selected")).rejects.toMatchObject({code:"topic-writer-unavailable"});
  expect(await pages.readPage(db,neighbor)).toEqual(before);
  await app.close();
  await expect(app.writer.update({slug:member,base:2,body:"Closed direct call",...agent},"closed")).rejects.toMatchObject({code:"topic-writer-unavailable"});
});

it("withholds an inactive group on conflicting disk evidence without replaying SQL", async () => {
  await expand(); const current=await Topic.open(f.options);
  try {await current.reverse();} finally {await current.close();}
  await bind({LOR_TOPIC_MODE:"off"});
  await pages.updatePage(db,{slug:member,base:1,body:"Newest SQL after reversal",...agent});
  const marker=path.join(f.options.repository,".git/lor-topic-writer.json");
  const disk=JSON.parse(await readFile(marker,"utf8"));disk.id="00000000-0000-4000-8000-000000007777";
  await writeFile(marker,JSON.stringify(disk));
  await expect(pages.readPage(db,member)).rejects.toMatchObject({code:"topic-writer-unavailable"});
  const notes=await getNotes(db,{slug:member,graph:true});
  expect(notes.page).toBeNull();expect(notes.unavailableGroups.topicCandidates).toBe(true);
  expect(notes.pages.map(p=>p.slug)).not.toContain(member);
  expect((await db`SELECT body FROM page WHERE slug=${member}`)[0]?.body).toBe("Newest SQL after reversal");
  expect((await pages.readPage(db,daySlug)).slug).toBe(daySlug);
});

it("holds the topic lock from SQL Notes selection through the actual update", async () => {
  await expand();
  const app = await bind();
  const select = app.writer.select!.bind(app.writer);
  let writes = 0;
  vi.spyOn(app.writer, "select").mockImplementationOnce((slug, operation, probe, ordinary) =>
    select(slug, operation, probe, async tx => {
      expect(ordinary).toBeDefined();
      const current = async () => (await tx`SELECT head_version FROM page WHERE slug=${neighbor}`)[0]!.head_version;
      const canReserve = () => peer.begin(async q =>
        (await q`SELECT pg_try_advisory_xact_lock(190027,1) AS free`)[0]!.free);
      expect(await current()).toBe(2);
      expect(await canReserve()).toBe(false);
      await ordinary!(tx);
      writes++;
      expect(await current()).toBe(3);
      expect(await canReserve()).toBe(false);
    }));
  expect(await saveNote(db, { slug: neighbor, base: 2, body: "One SQL write", operationId: "sql" }))
    .toMatchObject({ status: "saved", version: 3 });
  expect(writes).toBe(1);
  expect((await pages.readPage(db, neighbor)).body).toBe("One SQL write");
});

it("refuses an interrupted SQL selection with no change callback after another pool reserves the page", async () => {
  const app=await bind({},peer), select=app.writer.select!.bind(app.writer);
  expect((await pages.readPage(peer,topicSlug)).version).toBe(4);
  let classified!:()=>void, release!:()=>void;
  const ready=new Promise<void>(resolve=>classified=resolve), held=new Promise<void>(resolve=>release=resolve);
  vi.spyOn(app.writer,"select").mockImplementationOnce(async(slug,operation)=>{
    // Simulate an earlier coordinator that only classified the slug.
    // A false result cannot authorize a second, unlocked SQL write.
    const chosen=await select(slug,operation);expect(chosen).toBe(false);classified();await held;return chosen;
  });
  const saving=saveNote(peer,{slug:member,base:1,body:"Racing pre-reservation SQL draft",operationId:"classified-before-reservation"});
  await ready;
  try {await expand(true);} finally {release();}
  expect(await saving).toMatchObject({status:"refused",code:"topic-writer-unavailable"});
  expect((await db`SELECT head_version,body FROM page WHERE slug=${member}`)[0]).toMatchObject({head_version:1,body:`Fictional ${member} 雪\r\n`});
  expect((await db`SELECT count(*)::int AS n FROM page_version WHERE page_id=${approval.additions[0]!.id}`)[0]?.n).toBe(1);
  const sibling=await saveNote(peer,{slug:neighbor,base:2,body:"Unselected sibling remains available",operationId:"sql-sibling"});
  expect(sibling,JSON.stringify(sibling)).toMatchObject({status:"saved",version:3});
  await Topic.resumeAdmission(f.options,approval);
  expect((await pages.readPage(peer,member)).version).toBe(1);
  expect((await getNotes(peer,{slug:member})).page).toMatchObject({destination:"Wiki/authored/projects/observatory.md"});
  expect(await saveNote(peer,{slug:member,base:1,body:"Healthy member after format crossing",operationId:"after-format-crossing"})).toMatchObject({status:"saved",version:2});
});

it.each(["missing-schema", "old-sql", "old-sql-missing-table", "old-sql-digest", "missing-schema-digest", "missing-schema-no-prefix-digest", "old-sql-unconfigured-digest", "old-sql-option-digest", "old-sql-offline-digest", "old-sql-invalid-marker-digest"])("withholds nested candidates after %s, even on cold start", async fault => {
  const [original] = await db`SELECT body, updated_at::text FROM public.page WHERE slug=${member}`;
  await expand();
  const current = await Topic.open(f.options);
  try {
    await current.update({ slug: member, base: 1, body: "Newer Git history", ...agent }, "before-sql-loss");
  } finally { await current.close(); }
  const marker = path.join(f.options.repository, ".git/lor-topic-writer.json");
  if (fault === "old-sql-invalid-marker-digest") await writeFile(marker, "{}");
  const publication = await readFile(marker, "utf8");
  if (fault.startsWith("missing-schema")) {
    await db`DROP SCHEMA lor_topic_writer CASCADE`;
  } else {
    // Put the SQL installation and the page back at their reviewed parent.
    // The configured vault still contains both the approval and a newer edit.
    await db.begin(async tx => {
      await tx`DELETE FROM lor_topic_writer.member WHERE slug=${member}`;
      await tx`DROP TABLE lor_topic_writer.admission`;
      await tx`ALTER TABLE lor_topic_writer.control DROP COLUMN admission_digest, DROP CONSTRAINT control_format_check`;
      await tx`UPDATE lor_topic_writer.control SET format=2, projected=${approval.parent}`;
      await tx`ALTER TABLE lor_topic_writer.control ADD CONSTRAINT control_format_check CHECK(format=2)`;
      await tx`DELETE FROM public.page_version WHERE page_id=${approval.additions[0]!.id} AND version=2`;
      await tx`UPDATE public.page SET head_version=1, body=${original!.body}, updated_at=${original!.updated_at} WHERE slug=${member}`;
      if (fault === "old-sql-missing-table") await tx`DROP TABLE lor_topic_writer.control`;
    });
  }
  // An older snapshot may include a digest flag cleared before admission.
  // A surviving claim in Git still takes precedence over this SQL exception.
  if (fault.endsWith("-digest")) await db`UPDATE public.page SET in_digest=true WHERE slug=${member}`;
  if (fault === "old-sql-offline-digest") await rename(marker, marker + ".offline");
  await bind(fault === "old-sql-option-digest" ?
    { DATABASE_URL: url + "&application_name=lor", LOR_TOPIC_MODE:"", LOR_TOPIC_PREFIX:"", LOR_TOPIC_REPOSITORY:"" } :
    fault === "missing-schema-no-prefix-digest" ? { LOR_TOPIC_PREFIX: "" } : fault === "old-sql-unconfigured-digest" ? { LOR_TOPIC_MODE: "", LOR_TOPIC_REPOSITORY: "", LOR_TOPIC_PREFIX: "" } : {});
  const rows = await db`SELECT * FROM public.page ORDER BY id`, versions = await db`SELECT * FROM public.page_version ORDER BY page_id, version`;
  await expect(pages.readPage(db, member)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  await expect(pages.pageHistory(db, member)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  const notes = await getNotes(db, { slug: member, graph: true });
  expect(notes.page).toBeNull();
  expect(notes.unavailableGroups.topicCandidates).toBe(true);
  expect(notes.pages.map(p => p.slug)).not.toContain(member);
  expect(notes.pages.flatMap(p => p.links)).not.toContain(member);
  expect(Object.keys(notes.layout ?? {})).not.toContain(member);
  expect(await saveNote(db, { slug: member, base: 1, body: "Refuse SQL fallback", operationId: "must-refuse" }))
    .toMatchObject({ status: "refused", code: "topic-writer-unavailable" });
  await expect(pages.setInDigest(db, member, true)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  await expect(pages.createPage(db, { slug: "projects/absent", title: "No", body: "No", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  // Neither an absent schema nor SQL behind a newer Git history proves
  // the old bound-row exception. An unclaimed digest page is independent.
  await expect(pages.readPage(db, bound)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(notes.pages.some(p => p.slug === bound)).toBe(false);
  for (const slug of [digest, "agent", "inbox"]) expect((await pages.readPage(db, slug)).slug).toBe(slug);
  if (fault === "old-sql-option-digest") await expect(pages.readPage(db, daySlug)).rejects.toMatchObject({code:"topic-writer-unavailable"});
  else expect((await pages.readPage(db, daySlug)).slug).toBe(daySlug);
  expect(await db`SELECT * FROM public.page ORDER BY id`).toEqual(rows);
  expect(await db`SELECT * FROM public.page_version ORDER BY page_id, version`).toEqual(versions);
  expect(await readFile(fault === "old-sql-offline-digest" ? marker + ".offline" : marker, "utf8")).toBe(publication);
});

it("never dispatches an unverified read or save when a registration closes during discovery", async () => {
  await expand();
  await rename(path.join(f.options.repository, ".git/lor-topic-writer.json"), path.join(f.options.repository, ".git/lor-topic-writer.offline"));
  for (const request of [
    () => pages.readPage(db, member),
    () => getNotes(db, { slug: member, graph: true }),
    () => selectedPageWriter(db, member),
    () => pages.updatePage(db, { slug: neighbor, base: 2, body: "Must not reach SQL", ...agent }),
  ]) {
    const app = await bind();
    const sent = request();
    const refused = expect(sent).rejects.toMatchObject({ code: "installed-topic-serving-unavailable" });
    await app.close();
    await refused;
  }
  expect((await db`SELECT head_version FROM public.page WHERE slug=${neighbor}`)[0]?.head_version).toBe(2);
});

it("never uses the legacy Notes fallback if the coordinator disappears during a mixed read", async () => {
  await expand();
  const app = await bind();
  const read = app.writer.read.bind(app.writer);
  await rename(path.join(f.options.repository, ".git/lor-topic-writer.json"), path.join(f.options.repository, ".git/lor-topic-writer.offline"));
  app.writer.read = async (reader, slug) => {
    try { return await read(reader, slug); }
    finally { await app.close(); }
  };
  await expect(getNotes(db, { slug: member })).rejects.toMatchObject({ code: "installed-topic-serving-unavailable" });
});

it("releases the discovery locks before closing a warm writer with a queued edit", async () => {
  const app = await bind();
  expect((await pages.readPage(db, topicSlug)).version).toBe(4);
  await expand();
  let listing!: ReturnType<typeof getNotes>, editing!: ReturnType<typeof app.writer.update>;
  let queued!: number;
  await peer.begin(async observer => {
    async function waiter(key: number) {
      const deadline = Date.now() + 5000;
      do {
        const [row] = await observer`SELECT pid FROM pg_locks WHERE locktype='advisory' AND NOT granted
          AND database=(SELECT oid FROM pg_database WHERE datname=current_database())
          AND classid=190027 AND objid=${key} AND objsubid=2`;
        if (row) return Number(row.pid);
      } while (Date.now() < deadline);
      throw Error("expected a queued publisher");
    }
    await observer`SELECT pg_advisory_xact_lock(190027, 2)`;
    listing = getNotes(db, { slug: member });
    await waiter(2);
    editing = app.writer.update({ slug: topicSlug, base: 4, body: "Queued ordinary edit", ...agent }, "queued-editor");
    queued = await waiter(1);
  });
  // A PostgreSQL lock and a JavaScript pool drain form a cycle that the
  // database cannot detect. Cancel only this test's still-queued edit on failure.
  const finished = Promise.all([listing, editing]);
  const timeout = AbortSignal.timeout(10_000);
  await Promise.race([finished, new Promise<void>(resolve => timeout.addEventListener("abort", () => resolve(), { once: true }))]);
  if (timeout.aborted) {
    await peer`SELECT pg_cancel_backend(pid) FROM pg_locks WHERE pid=${queued} AND locktype='advisory'
      AND classid=190027 AND objid=1 AND objsubid=2 AND NOT granted`;
    await Promise.allSettled([listing, editing, finished]);
    throw Error("writer shutdown waited on its own discovery lock");
  }
  const [notes, saved] = await finished;
  expect(notes.page?.view.slug).toBe(member);
  expect(saved.page.version).toBe(5);
  expect((await pages.readPage(db, topicSlug)).body).toBe("Queued ordinary edit");
});

it.each(["marker", "control", "membership"])("tracks original topic scope during %s loss", async fault => {
  await pages.createPage(db, { slug: "topics/later-sql", title: "Later", body: "Later", ...agent });
  const marker = path.join(f.options.repository, ".git/lor-topic-writer.json");
  if (fault === "marker") await rename(marker, marker + ".offline");
  if (fault === "control") await db`DROP TABLE lor_topic_writer.control`;
  if (fault === "membership") await db`DROP TABLE lor_topic_writer.member`;
  const app = await bind();
  await expect(pages.readPage(db, "topics/later-sql")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(pageWriter(db, "topics/later-sql")).toBe(app.writer);
  expect(pageWriter(db, topicSlug)).toBe(app.writer);
  expect(pageWriter(db, neighbor)).toBeUndefined();
  expect((await pages.readPage(db, neighbor)).slug).toBe(neighbor);
  expect(pageWriter(db, neighbor)).toBeUndefined();
  if (fault === "marker") {
    await rename(marker + ".offline", marker);
    expect((await pages.readPage(db, "topics/later-sql")).version).toBe(1);
    expect(pageWriter(db, "topics/later-sql")).toBeUndefined();
    expect(pageWriter(db, topicSlug)).toBe(app.writer);
  }
});

it.each(["original", "expanded", "wrong-prefix"])("leaves an interrupted %s edit untouched during a settings outage", async kind => {
  if (kind !== "original") await expand();
  const slug = kind === "original" ? topicSlug : member;
  const base = slug === topicSlug ? 4 : 1;
  const edit = { slug, base, body: "Prepared ordinary edit 雪\r\n", ...agent };
  const writer = await Topic.open({ ...f.options, boundary: async point => {
    if (point === "after-journal") throw Error("stop ordinary save");
  } });
  try {
    await expect(writer.update(edit, "pending-edit")).rejects.toMatchObject({ code: "publication-pending" });
  } finally { await writer.close(); }

  // Inspect the two immutable manifests directly. The backup inspector may
  // finish a prepared publication and would mask a change made by serving.
  const repo = f.options.repository;
  const git = async (...args: string[]) => (await promisify(execFile)("git", ["-C", repo, ...args])).stdout;
  const read = (name: string) => readFile(path.join(repo, name), "utf8");
  const marker = ".git/lor-topic-writer.json", file = topicPath("Wiki", slug);
  const { heads } = JSON.parse(await read(marker)) as { heads: [string, string] };
  expect(heads).toHaveLength(2);
  const record = async () => ({
    refs: await git("show-ref"), marker: await read(marker),
    manifests: await Promise.all(heads.map(head => git("show", head + ":.lor/manifest.json"))),
    working: await read(file), privateState: await read(".git/lor-topic-files/state.json"),
    journal: await read(".git/lor-dated-writer.json"), day: await read("Journal/" + daySlug + ".md"),
    control: [...await db`SELECT * FROM lor_topic_writer.control`],
    pages: [...await db`SELECT * FROM page ORDER BY id`],
    versions: [...await db`SELECT * FROM page_version ORDER BY page_id, version`],
  });
  const pending = await record();
  expect(pending.refs).toContain(heads[0] + " refs/lor/topic-pages");
  expect(pending.control[0]?.projected).toBe(heads[0]);
  expect(pending.working).not.toBe(edit.body);
  await bind(kind === "wrong-prefix" ? { LOR_TOPIC_PREFIX: "Other" }
    : { LOR_TOPIC_MODE: "", LOR_TOPIC_REPOSITORY: "", LOR_TOPIC_PREFIX: "" });
  for (const pass of ["cold", "warm"]) {
    expect((await pages.readPage(db, neighbor)).version).toBe(2);
    await expect(pages.readPage(db, slug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    const notes = await getNotes(db, { slug: neighbor, graph: true });
    expect(notes.page?.view.slug).toBe(neighbor);
    expect(notes.pages.map(p => p.slug)).not.toContain(slug);
    expect(notes.pages.flatMap(p => p.links)).not.toContain(slug);
    expect(await record(), pass).toEqual(pending);
  }

  const app = await bind();
  // Even a correctly configured inventory probe has no reason to publish.
  expect((await pages.readPage(db, neighbor)).version).toBe(2);
  expect(await record()).toEqual(pending);
  expect(await pages.readPage(db, slug)).toMatchObject({ version: base + 1, body: edit.body });
  const settled = await record();
  expect(JSON.parse(settled.marker).heads).toEqual([heads[1]]);
  expect(settled.refs).toContain(heads[1] + " refs/lor/topic-pages");
  expect(settled.control[0]?.projected).toBe(heads[1]);
  expect(settled.working).toBe(edit.body);
  expect(settled.manifests).toEqual(pending.manifests);
  expect(JSON.parse(settled.manifests[1]!).receipts).toEqual([expect.objectContaining({ id: "pending-edit", version: base + 1 })]);
  await expect(app.writer.update(edit, "pending-edit")).rejects.toMatchObject({ code: "already-published", detail: { version: base + 1 } });
  expect(await record()).toEqual(settled);
});

it("checks a present marker even when serving settings are absent", async () => {
  await expand();
  const app = await bind({ LOR_TOPIC_MODE: "", LOR_TOPIC_PREFIX: "", LOR_TOPIC_REPOSITORY: "" });
  expect((await pages.readPage(db, neighbor)).slug).toBe(neighbor);
  const marker = path.join(f.options.repository, ".git/lor-topic-writer.json");
  const disk = JSON.parse(await readFile(marker, "utf8"));
  disk.id = "00000000-0000-4000-8000-000000007777";
  await writeFile(marker, JSON.stringify(disk));
  await expect(pages.readPage(db, neighbor)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(pageWriter(db, neighbor)).toBe(app.writer);
  expect((await getNotes(db, { slug: neighbor })).page).toBeNull();
});

it("refreshes authored protection for a direct save queued on the original handle", async () => {
  const app = await bind();
  const connect = vi.spyOn(PageWriter, "connectForCoordinator");
  await pages.readPage(db, topicSlug);
  const files = connect.mock.calls.find(([opts]) => opts.topic)?.[0].topic!.files!;
  const upgrade = vi.spyOn(files, "requireAuthoredProtection");
  await expand();
  const result = await app.writer.update({ slug: member, base: 1, body: "A direct new edit", ...agent }, "direct-expanded");
  expect(result.page.version).toBe(2);
  expect(upgrade).toHaveBeenCalled();
  expect((await pages.readPage(db, member)).body).toBe("A direct new edit");
});

it.each(["after-journal", "after-ref", "after-files"])("keeps an SQL sibling usable without advancing the reservation at %s", async stop => {
  await expect(Topic.approveAdmission({ ...f.options, boundary: async point => {
    if (point === stop) throw Error("stop pending");
  } }, approval, ADMISSION_CONFIRMATION)).rejects.toThrow("stop pending");
  const marker = path.join(f.options.repository, ".git/lor-topic-writer.json");
  const publication = await readFile(marker, "utf8");
  await bind();
  expect((await pages.readPage(db, neighbor)).version).toBe(2);
  await expect(pages.readPage(db, member)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  const notes = await getNotes(db, {slug: neighbor});
  expect(notes.page?.view.slug).toBe(neighbor);
  expect(notes.pages.map(p => p.slug)).not.toContain(member);
  expect(await readFile(marker, "utf8")).toBe(publication);
  expect((await Topic.admissionStatus(f.options)).evidence?.pending).toEqual(approval);
});

it.each(["missing-schema", "old-sql", "old-sql-option", "prepared", "prepared-malformed-ref", "prepared-missing-object", "missing-schema-no-prefix"])("protects a Git claim by ID even under an excluded slug after %s", async fault => {
  if (fault.startsWith("prepared")) {
    await expect(Topic.approveAdmission({ ...f.options, boundary: async point => {
      if (point === "after-journal") throw Error("prepared only");
    } }, approval, ADMISSION_CONFIRMATION)).rejects.toThrow("prepared only");
  } else await expand();
  const marker = path.join(f.options.repository, ".git/lor-topic-writer.json");
  const published = await readFile(marker, "utf8");
  const privateRef = path.join(f.options.repository, ".git/refs/lor/topic-pages");
  if (fault === "prepared-malformed-ref") await writeFile(privateRef, "");
  if (fault === "prepared-missing-object") await writeFile(privateRef, "a".repeat(40) + "\n");
  const ref = await readFile(privateRef, "utf8");
  if (fault.startsWith("missing-schema")) await db`DROP SCHEMA lor_topic_writer CASCADE`;
  else await db.begin(async tx => {
    await tx`DELETE FROM lor_topic_writer.member WHERE slug=${member}`;
    await tx`DROP TABLE lor_topic_writer.admission`;
    await tx`ALTER TABLE lor_topic_writer.control DROP COLUMN admission_digest, DROP CONSTRAINT control_format_check`;
    await tx`UPDATE lor_topic_writer.control SET format=2, projected=${approval.parent}`;
    await tx`ALTER TABLE lor_topic_writer.control ADD CONSTRAINT control_format_check CHECK(format=2)`;
  });
  const displaced = "generated/displaced";
  await db`UPDATE page SET slug=${displaced} WHERE slug=${member}`;
  await bind(fault === "old-sql-option" ?
    { DATABASE_URL: url + "&application_name=lor", LOR_TOPIC_MODE:"", LOR_TOPIC_PREFIX:"", LOR_TOPIC_REPOSITORY:"" } :
    fault === "missing-schema-no-prefix" ? { LOR_TOPIC_PREFIX: "" } : {});
  await expect(pages.readPage(db, displaced)).rejects.toMatchObject({code:"topic-writer-unavailable"});
  await expect(pages.pageHistory(db, displaced)).rejects.toMatchObject({code:"topic-writer-unavailable"});
  await expect(pages.setInDigest(db, displaced, true)).rejects.toMatchObject({code:"topic-writer-unavailable"});
  await expect(pages.createPage(db, {slug:displaced,title:"Attempt",body:"No",...agent})).rejects.toMatchObject({code:"topic-writer-unavailable"});
  expect(await saveNote(db,{slug:displaced,base:1,body:"Must never land",operationId:"displaced-save"})).toMatchObject({status:"refused",code:"topic-writer-unavailable"});
  const notes = await getNotes(db,{slug:displaced,graph:true});
  expect(notes.page).toBeNull();
  expect(notes.pages.map(p=>p.slug)).not.toContain(displaced);
  expect(await readFile(marker, "utf8")).toBe(published);
  expect(await readFile(privateRef, "utf8")).toBe(ref);
  for (const slug of ["generated/report","agent","inbox"]) expect((await pages.readPage(db,slug)).slug).toBe(slug);
  if (fault === "old-sql-option") await expect(pages.readPage(db,daySlug)).rejects.toMatchObject({code:"topic-writer-unavailable"});
  else expect((await pages.readPage(db,daySlug)).slug).toBe(daySlug);
});

it("keeps a later Git admission private on a restore to an earlier pending approval", async () => {
  await expand(true);
  const [parent] = await db`SELECT projected, admission_digest FROM lor_topic_writer.control`;
  const [row] = await db`SELECT evidence FROM lor_topic_writer.admission`;
  await Topic.resumeAdmission(f.options, approval);
  const [later] = await db`SELECT id,slug FROM public.page WHERE slug=${neighbor}`;
  const second = await Topic.inspectAdmission(f.options, [{ id: later!.id, slug: neighbor, purpose: "authored-note" }], "second-admission");
  await Topic.approveAdmission(f.options, second, ADMISSION_CONFIRMATION);
  const marker = path.join(f.options.repository, ".git/lor-topic-writer.json");
  const publication = await readFile(marker, "utf8");
  await db.begin(async tx => {
    await tx`DELETE FROM lor_topic_writer.member WHERE slug=${neighbor}`;
    await tx`UPDATE lor_topic_writer.admission SET evidence=${tx.json(row!.evidence)}`;
    await tx`UPDATE lor_topic_writer.control SET projected=${parent!.projected}, admission_digest=${parent!.admission_digest}`;
  });
  await bind();
  await expect(pages.readPage(db, neighbor)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect((await getNotes(db, { slug: neighbor, graph: true })).page).toBeNull();
  expect(await saveNote(db, { slug: neighbor, base: 2, body: "Must never land", operationId: "old-pending" }))
    .toMatchObject({ status: "refused", code: "topic-writer-unavailable" });
  expect(await readFile(marker, "utf8")).toBe(publication);
  expect((await db`SELECT head_version FROM public.page WHERE slug=${neighbor}`)[0]?.head_version).toBe(2);
});

it("does not fall through to unverified SQL while the default pool is closing", async () => {
  await expand();
  const original = { ...env };
  Object.assign(env, settings);
  let release!: () => void, closing: Promise<void> | undefined;
  const draining = new Promise<void>(resolve => { release = resolve; });
  try {
    expect((await pages.readPage(sql, member)).slug).toBe(member);
    const close = PageWriter.prototype.close;
    vi.spyOn(PageWriter.prototype, "close").mockImplementationOnce(async function(this: PageWriter) {
      await draining;
      await close.call(this);
    });
    await rename(path.join(f.options.repository, ".git/lor-topic-writer.json"), path.join(f.options.repository, ".git/lor-topic-writer.offline"));
    closing = closePageServing();
    await expect(pages.readPage(sql, member)).rejects.toMatchObject({ code: "installed-topic-serving-unavailable" });
  } finally {
    release(); await closing; await closePageServing();
    Object.assign(env, original);
  }
});

it("keeps SQL roots and a one-connection phone save available with an unsupported publisher URL", async () => {
  await expand();
  await bind({ DATABASE_URL: url + "&application_name=lor" });
  const { captureNote } = await import("../../src/server/noteCapture.js");
  const operation_id = crypto.randomUUID();
  const check = await captureNote(db, {protocol: 1, action: "check", operation_id});
  if (!("inbox_id" in check)) throw Error("expected a receipt lookup");
  try {
    expect((await pages.readPage(db,"agent")).slug).toBe("agent");
    expect((await pages.readPage(db,"inbox")).slug).toBe("inbox");
    const request = {protocol:1, action:"save", operation_id, inbox_id:check.inbox_id, instance_id:check.instance_id,
      text:"Message after configuration change", device:"fictional"};
    const first = await captureNote(db, request);
    expect(first.receipt?.accepted_version).toBe(2);
    expect(await captureNote(db, request)).toEqual(first);
    await expect(pages.readPage(db, member)).rejects.toMatchObject({code:"topic-writer-unavailable"});
  } finally { await db`DELETE FROM note_receipt WHERE operation_id=${operation_id}`; }
});
