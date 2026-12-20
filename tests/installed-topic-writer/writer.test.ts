import { WriterGit } from "../../scripts/writer-git.js";
import { fork, execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { readFile, writeFile, mkdir, rename, rm, symlink, link, cp, readdir } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { beforeAll, beforeEach, afterEach, afterAll, it, expect } from "vitest";
import { checkedDatabase, clean, fixture, agent, topicSlug, nestedSlug, daySlug } from "./fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, FILE_RESOLUTION, topicDatabase } from "../../scripts/installed-topic-writer.js";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { PageWriter, topicGuardsEnabled, datedGuardsEnabled } from "../../scripts/page-writer-core.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { createPage, updatePage } from "../../src/server/memory/pages.js";
import { topicPages } from "../../scripts/topic-pages.js";
const exec = promisify(execFile);
const sourceUrl = process.env.LOR_TOPIC_SOURCE_URL!, targetUrl = process.env.LOR_TOPIC_TARGET_URL!;
let db: postgres.Sql, target: postgres.Sql, f: Awaited<ReturnType<typeof fixture>>;
let handles: PageWriter[] = [];
const snap = (sql = db) => sql.begin(tx => readSnapshot(tx));
const options = () => f.options;
const file = (slug = topicSlug) => path.join(options().repository, options().prefix, slug + ".md");
async function track(p: Promise<PageWriter>) { const w = await p; handles.push(w); return w; }
async function activate(extra: Partial<ReturnType<typeof options>> = {}) {
  const opts = { ...options(), ...extra }, plan = await Topic.inspect(opts);
  return track(Topic.activate(opts, plan.members, plan.pin, TOPIC_CONFIRMATION));
}
async function editor(body: string) { await writeFile(file() + ".tmp", body); await rename(file() + ".tmp", file()); }
beforeAll(async () => { db = await checkedDatabase(sourceUrl); target = await checkedDatabase(targetUrl); });
beforeEach(async () => { await clean(db); await clean(target); f = await fixture(db, sourceUrl); });
afterEach(async () => { for (const w of handles.splice(0)) await w.close(); await f?.close(); await clean(db); await clean(target); });
afterAll(async () => { await db?.end(); await target?.end(); });

it("validates an ordinary production name without connecting or passing it to a reset helper", () => {
  expect(topicDatabase("postgres:///wiki_catalog?host=" + process.env.PGHOST).database).toBe("wiki_catalog");
  expect(() => topicDatabase("postgres://remote/wiki_catalog")).toThrow();
});

it.each(["after-journal", "after-ref"])("never repairs an interrupted journal save at %s during inspection or activation", async point => {
  const plan = await Topic.inspect(options());
  const dated = await track(DatedWriter.open({ ...f.datedOptions, boundary: async stage => {
    if (stage === point) throw Error("interrupted journal save");
  } }));
  await expect(dated.update({ slug: daySlug, base: 4, body: "Pending journal edit", ...agent }, "saved-day")).rejects.toMatchObject({ code: "publication-pending" });
  const journal = path.join(options().repository, "Journal", daySlug + ".md");
  await writeFile(journal, "Newer local draft 雪\r\n");
  const repo = path.join(options().repository, ".git");
  const record = async () => ({
    body: await readFile(journal),
    refs: await git(repo, ["show-ref"]),
    marker: await readFile(path.join(repo, "lor-dated-writer.json")),
    files: await Promise.all((await readdir(path.join(repo, "lor-dated-files"))).sort().map(async name =>
      [name, await readFile(path.join(repo, "lor-dated-files", name))])),
    control: await db`SELECT * FROM lor_dated_writer.control`,
    pages: await snap(),
  });
  const before = await record();
  await expect(Topic.inspect(options())).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(await record()).toEqual(before);
  await expect(Topic.activate(options(), plan.members, plan.pin, TOPIC_CONFIRMATION)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(await record()).toEqual(before);
});

it("adopts all topics including nested paths while preserving journal drafts, refs, branch and index", async () => {
  const repo = path.join(options().repository, ".git");
  await writeFile(path.join(options().repository, "draft.md"), "Staged fictional draft");
  await git(repo, ["--work-tree=" + options().repository, "add", "draft.md"]);
  const tree = (await git(repo, ["write-tree"])).toString().trim(), head = (await git(repo, ["commit-tree", tree], "Fictional base\n")).toString().trim();
  await git(repo, ["update-ref", "refs/heads/editor", head]); await git(repo, ["update-ref", "refs/lor/unrelated", head]);
  const before = await snap(), index = await readFile(path.join(repo, "index")), refs = (await git(repo, ["show-ref"])).toString();
  await f.dated.beginSession(daySlug, 4, "journal-saved-draft");
  const journalFile = path.join(options().repository, "Journal", daySlug + ".md"); await writeFile(journalFile, "Unimported journal draft");
  const journalMarker = await readFile(path.join(repo, "lor-dated-writer.json"));
  await mkdir(path.dirname(file(nestedSlug)), { recursive: true });
  await writeFile(file(nestedSlug), before.pages.find(p => p.slug === nestedSlug)!.body);
  const writer = await activate(); expect(await snap()).toEqual(before);
  expect(await readFile(file(), "utf8")).toBe(before.pages.find(p => p.slug === topicSlug)!.body);
  expect(await readFile(path.join(repo, "lor-dated-writer.json"))).toEqual(journalMarker);
  expect(await readFile(journalFile, "utf8")).toBe("Unimported journal draft");
  expect((await f.dated.status()).sessions).toHaveLength(1);
  expect(await readFile(path.join(repo, "index"))).toEqual(index);
  const afterRefs = (await git(repo, ["show-ref"])).toString().split("\n").filter(l => !l.endsWith(" refs/lor/topic-pages")).join("\n");
  // The journal session intentionally advanced its own ref before adoption.
  expect(afterRefs.replace(/^[a-f0-9]+ refs\/lor\/dated-pages$/m, "dated")).toBe(refs.replace(/^[a-f0-9]+ refs\/lor\/dated-pages$/m, "dated"));
  expect((await git(repo, ["symbolic-ref", "HEAD"])).toString().trim()).toBe("refs/heads/editor");
  const manifest = JSON.parse((await git(repo, ["show", "refs/lor/topic-pages:.lor/manifest.json"])).toString());
  expect(manifest.format).toBe("lor-installed-topic-writer-1");
  expect((await git(repo, ["show", `refs/lor/topic-pages:Wiki/${nestedSlug}.md`])).toString()).toBe(before.pages.find(p => p.slug === nestedSlug)!.body);
  await writer.update({ slug: topicSlug, base: 4, title: "Later fictional title", body: "Exact 雪\r\n", ...agent }, "api-save");
  await track(Topic.open(options()));
  await db.begin(async tx => { expect(await topicGuardsEnabled(tx)).toBe(true); expect(await datedGuardsEnabled(tx)).toBe(true); });
  await createPage(db, { slug: "topics/new", title: "New SQL", body: "New topic stays SQL", ...agent });
});

it("runs inspect, activate, save and reopen through the explicit operator interface", async () => {
  const args = ["--database-url", sourceUrl, "--repository", options().repository, "--prefix", "Wiki"];
  const plan = await topicPages(["inspect", ...args]) as Awaited<ReturnType<typeof Topic.inspect>>;
  const inventory = path.join(f.root, "inventory.json"); await writeFile(inventory, JSON.stringify(plan.members));
  await topicPages(["activate", ...args, "--inventory", inventory, "--pin", plan.pin, "--confirmation", TOPIC_CONFIRMATION]);
  const request = path.join(f.root, "request.json"); await writeFile(request, JSON.stringify({ slug: topicSlug, base: 4, body: "Operator saved ☁\r\n", ...agent }));
  await topicPages(["update", ...args, "--request", request, "--operation-id", "operator-save"]);
  expect(await readFile(file(), "utf8")).toBe("Operator saved ☁\r\n");
  expect(await topicPages(["status", ...args])).toMatchObject({ active: true, members: expect.any(Array) });
  await topicPages(["reconcile", ...args]);
});

it("rejects subsets, duplicates, changed inventory and changed history pins", async () => {
  const plan = await Topic.inspect(options());
  for (const members of [plan.members.slice(0, 1), [...plan.members, plan.members[0]!]])
    await expect(Topic.activate(options(), members, plan.pin, TOPIC_CONFIRMATION)).rejects.toThrow("eligible");
  await updatePage(db, { slug: topicSlug, base: 4, body: "Changed after inspect", ...agent });
  await expect(Topic.activate(options(), plan.members, plan.pin, TOPIC_CONFIRMATION)).rejects.toThrow("pin");
  const fresh = await Topic.inspect(options());
  await createPage(db, { slug: "topics/later", title: "Later", body: "Later", ...agent });
  await expect(Topic.activate(options(), fresh.members, fresh.pin, TOPIC_CONFIRMATION)).rejects.toThrow("eligible");
});

it("refuses unsafe destinations, aliases, nested Git, tracked paths and ineffective or missing exclusions", async () => {
  await mkdir(path.dirname(file()), { recursive: true });
  const outside = path.join(f.root, "outside.md"); await writeFile(outside, "Outside fictional bytes");
  await symlink(outside, file()); await expect(Topic.inspect(options())).rejects.toThrow(); await rm(file());
  await link(outside, file()); await expect(Topic.inspect(options())).rejects.toThrow(); await rm(file());
  await writeFile(file(), "Draft"); await expect(Topic.inspect(options())).rejects.toThrow("draft"); await rm(file());
  await mkdir(path.join(path.dirname(file()), ".git")); await expect(Topic.inspect(options())).rejects.toThrow(); await rm(path.join(path.dirname(file()), ".git"), { recursive: true });
  await writeFile(file(), (await snap()).pages.find(p => p.slug === topicSlug)!.body);
  const repo = path.join(options().repository, ".git"), exclude = path.join(repo, "info/exclude"), original = await readFile(exclude);
  await git(repo, ["--work-tree=" + options().repository, "add", "-f", "Wiki/topics/airship.md"]);
  await expect(Topic.inspect(options())).rejects.toThrow("tracked"); await git(repo, ["--work-tree=" + options().repository, "rm", "--cached", "Wiki/topics/airship.md"]);
  await writeFile(exclude, "Wiki/\n"); await expect(Topic.inspect(options())).rejects.toThrow("literal");
  await writeFile(exclude, original.toString() + "!/Wiki/topics/\n"); await expect(Topic.inspect(options())).rejects.toThrow();
  await writeFile(exclude, original); expect((await Topic.inspect(options())).members).toHaveLength(2);
  expect(await readFile(outside, "utf8")).toBe("Outside fictional bytes");
});

it("refuses unsafe eligible slugs rather than silently skipping them", async () => {
  await createPage(db, { slug: "topics/unsafe", title: "Unsafe", body: "Fictional", ...agent });
  await db`UPDATE public.page SET slug = ${'topics/' + 'a'.repeat(241)} WHERE slug = 'topics/unsafe'`;
  await expect(Topic.inspect(options())).rejects.toThrow();
});

it("requires a verified active same-checkout journal during adoption, with disjoint prefixes", async () => {
  await expect(Topic.inspect({ ...options(), prefix: "Journal/Subtree" })).rejects.toThrow();
  const marker = path.join(options().repository, ".git/lor-dated-writer.json"), bytes = await readFile(marker);
  await rm(marker); await expect(Topic.inspect(options())).rejects.toThrow(); await writeFile(marker, bytes);
  await db`ALTER TABLE public.page DISABLE TRIGGER lor_dated_guard`; await expect(Topic.inspect(options())).rejects.toThrow();
  await db`ALTER TABLE public.page ENABLE TRIGGER lor_dated_guard`;
  await f.dated.reverse(); await expect(Topic.inspect(options())).rejects.toThrow("active same-checkout");
});

it("keeps exact group operations independent after adoption and refuses missing exclusion, marker or changed ref", async () => {
  const writer = await activate(), repo = path.join(options().repository, ".git"), journalMarker = path.join(repo, "lor-dated-writer.json");
  await rename(journalMarker, journalMarker + ".isolated");
  await writer.update({ slug: topicSlug, base: 4, body: "Journal marker unavailable", ...agent }, "topic-only");
  await track(Topic.open(options())); await rename(journalMarker + ".isolated", journalMarker);
  const marker = path.join(repo, "lor-topic-writer.json"); await rename(marker, marker + ".isolated");
  await f.dated.update({ slug: daySlug, base: 4, body: "Topic marker unavailable", ...agent }, "journal-only");
  await expect(Topic.open(options())).rejects.toThrow(); await rename(marker + ".isolated", marker);
  const exclude = path.join(repo, "info/exclude"), bytes = await readFile(exclude); await writeFile(exclude, "");
  await expect(writer.ensureFresh()).rejects.toThrow(); await writeFile(exclude, bytes);
  const head = (await git(repo, ["rev-parse", "refs/lor/topic-pages"])).toString().trim();
  await git(repo, ["update-ref", "refs/lor/topic-pages", (await writer.status()).baseline!]);
  await expect(writer.ensureFresh()).rejects.toThrow("ref changed"); await git(repo, ["update-ref", "refs/lor/topic-pages", head]);
});

it("preserves exact large current/history bodies, sparse versions, microseconds and provenance", async () => {
  await f.close(); await clean(db); f = await fixture(db, sourceUrl, true);
  const before = await snap(), writer = await activate(); await track(Topic.open(options()));
  expect(await snap()).toEqual(before);
  const page = before.pages.find(p => p.slug === topicSlug)!;
  expect(Buffer.byteLength(page.body)).toBeGreaterThan(128 * 1024);
  expect(Buffer.byteLength(before.versions.find(v => v.page_id === page.id && v.version === 1)!.body)).toBeGreaterThan(128 * 1024);
  await writer.update({ slug: topicSlug, base: 4, title: "Unicode 雪", body: page.body + "Later\r\n", ...agent }, "large-save");
  const after = await snap(); expect(after.versions.filter(v => v.page_id === page.id).map(v => v.version)).toEqual([1, 4, 5]);
  expect(after.pages.find(p => p.id === page.id)!.created_at).toBe(page.created_at);
});

it("orders member slugs like the archive, independently of database sort rules", async () => {
  await db`UPDATE public.page SET slug = 'topics/aa' WHERE slug = ${topicSlug}`;
  await db`UPDATE public.page SET slug = 'topics/ab' WHERE slug = ${nestedSlug}`;
  const writer = await activate();
  // On ICU installations the Danish alphabet sorts aa after ab. Keep the
  // same order check on PostgreSQL builds with only the built-in collations.
  const [icu] = await db`SELECT 1 FROM pg_collation WHERE collname = 'da-DK-x-icu' AND collnamespace = 'pg_catalog'::regnamespace`;
  if (icu) await db`ALTER TABLE lor_topic_writer.member ALTER COLUMN slug TYPE text COLLATE pg_catalog."da-DK-x-icu"`;
  expect((await writer.status()).members.map(m => m.slug)).toEqual(["topics/aa", "topics/ab"]);
  await writer.reverse();
});

it.each(["after-ref", "after-files"])("refuses to review a draft against a pending head at %s", async point => {
  let armed = false;
  const writer = await activate({ boundary: async stage => {
    if (armed && stage === point) throw Error("lost reply");
  } });
  armed = true;
  await expect(writer.update({ slug: topicSlug, base: 4, body: "Published body", ...agent }, "stored"))
    .rejects.toMatchObject({ code: "publication-pending" });
  await expect(Topic.reviewFile(options(), topicSlug)).rejects.toMatchObject({ code: "file-unverified" });
  armed = false;
  await writer.ensureFresh();
  expect(await Topic.reviewFile(options(), topicSlug)).toMatchObject({ base: 5, body: "Published body" });
});

it("recovers a reviewed edit of a nested file and releases only its own session", async () => {
  const writer = await activate();
  await writer.beginSession(nestedSlug, 4, "harbor-review");
  await writer.beginSession(topicSlug, 4, "another-editor");
  const draft = "Draft in a nested directory 雪\r\n";
  await writeFile(file(nestedSlug), draft);
  const review = await Topic.reviewFile(options(), nestedSlug);
  expect(review).toMatchObject({ slug: nestedSlug, body: draft, base: 4 });
  await Topic.importReviewed(options(), review, "nested-save");
  await expect(Topic.importReviewed(options(), review, "nested-save")).rejects.toMatchObject({ code: "already-published" });
  const reopened = await track(Topic.open(options()));
  expect((await reopened.status()).sessions?.map(s => s.slug)).toEqual([topicSlug]);
  expect((await snap()).pages.find(p => p.slug === nestedSlug)).toMatchObject({ body: draft, head_version: 5 });
  expect(await readFile(file(nestedSlug), "utf8")).toBe(draft);
});

it("does not mistake a guard restricted to title writes for a full page guard", async () => {
  const writer = await activate();
  await db`DROP TRIGGER lor_topic_guard ON public.page`;
  await db`CREATE TRIGGER lor_topic_guard BEFORE INSERT OR UPDATE OF title OR DELETE ON public.page
    FOR EACH ROW EXECUTE FUNCTION lor_topic_writer.guard()`;
  await expect(writer.ensureFresh()).rejects.toThrow("guards");
  await Topic.restoreGuards(options(), TOPIC_CONFIRMATION);
  await writer.ensureFresh();
  await expect(db`UPDATE public.page SET body = 'unverified' WHERE slug = ${topicSlug}`).rejects.toThrow("Git writer");
});

it("rejects a descendant which drops an imported version but keeps its receipt", async () => {
  const writer = await activate();
  await editor("Reviewed copy\r\n");
  await Topic.importReviewed(options(), await Topic.reviewFile(options(), topicSlug), "checked-import");
  await writer.update({ slug: topicSlug, base: 5, body: "Later version", ...agent }, "after-import");
  const dir = path.join(options().repository, ".git"), ref = "refs/lor/topic-pages";
  const head = (await git(dir, ["rev-parse", ref])).toString().trim();
  const tree = new WriterGit(dir), files = await tree.files(head);
  const meta = ".lor/manifest.json", manifest = JSON.parse(files.get(meta)!);
  const { page_id } = manifest.receipts.find((r: { id: string }) => r.id === "checked-import");
  manifest.versions = manifest.versions.filter((v: { page_id: string; version: number }) => v.page_id !== page_id || v.version !== 5);
  expect(files.delete(`.lor/history/${page_id}/5.md`)).toBe(true);
  files.set(meta, JSON.stringify(manifest, null, 2) + "\n");
  const revision = (await git(dir, ["commit-tree", await tree.tree(files), "-p", manifest.parent], "Lost version\n")).toString().trim();
  const marker = path.join(dir, "lor-topic-writer.json");
  await writeFile(marker, JSON.stringify({ ...JSON.parse(await readFile(marker, "utf8")), heads: [revision] }));
  await git(dir, ["update-ref", ref, revision, head]);
  // Verify before comparing the projected head. Otherwise a different error
  // would hide the missing historical row on a fresh rebuild.
  await expect(writer.ensureFresh()).rejects.toThrow("retained topic version");
});

it("accepts a genuine UI amendment and preserves the sparse history", async () => {
  const writer = await activate();
  await writer.update({ slug: topicSlug, base: 4, body: "A", via: "ui" }, "key-a");
  await writer.update({ slug: topicSlug, base: 5, body: "AB", via: "ui" }, "key-b");
  await writer.ensureFresh();
  const snapshot = await snap(), id = snapshot.pages.find(p => p.slug === topicSlug)!.id;
  expect(snapshot.versions.filter(v => v.page_id === id).map(v => v.version)).toEqual([1, 4, 6]);
});

it("protects text, history, membership and binding with full function and trigger checks", async () => {
  const writer = await activate();
  for (const query of ["UPDATE page SET body = 'old writer' WHERE slug = 'topics/airship'", "UPDATE page SET in_digest = true WHERE slug = 'topics/airship'", "DELETE FROM page_version WHERE page_id IN (SELECT id FROM page WHERE slug = 'topics/airship')", "TRUNCATE page, page_version"])
    await expect(db.unsafe(query)).rejects.toThrow("Git writer");
  await db`ALTER TABLE public.page DISABLE TRIGGER lor_topic_guard`; await expect(writer.ensureFresh()).rejects.toThrow("guards");
  await Topic.restoreGuards(options(), TOPIC_CONFIRMATION); await writer.ensureFresh();
  await db`CREATE OR REPLACE FUNCTION lor_topic_writer.guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$`;
  await expect(writer.ensureFresh()).rejects.toThrow("guards"); await Topic.restoreGuards(options(), TOPIC_CONFIRMATION); await writer.ensureFresh();
  await db`DELETE FROM lor_topic_writer.member WHERE slug = 'topics/airship'`; await expect(writer.ensureFresh()).rejects.toThrow("membership");
});

it("reviews exact identity, version and digest; retains sessions/drafts and returns lost-reply receipts", async () => {
  const writer = await activate(); await writer.beginSession(topicSlug, 4, "topic-session");
  await editor("Saved external draft 雪\r\n");
  await expect(writer.update({ slug: topicSlug, base: 4, body: "App draft", ...agent }, "blocked")).rejects.toMatchObject({ code: "file-session" });
  await expect(writer.reverse()).rejects.toThrow("sessions");
  const review = await Topic.reviewFile(options(), topicSlug);
  await editor("New bytes after review"); await expect(Topic.importReviewed(options(), review, "reviewed-import")).rejects.toMatchObject({ code: "file-draft-changed" });
  await editor(review.body);
  await expect(Topic.importReviewed(options(), { ...review, installation: "00000000-0000-4000-8000-000000000099" }, "reviewed-import")).rejects.toThrow("another installation");
  await Topic.importReviewed(options(), review, "reviewed-import");
  await expect(Topic.importReviewed(options(), review, "reviewed-import")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  await expect(Topic.importReviewed(options(), { ...review, body: "Different request" }, "reviewed-import")).rejects.toMatchObject({ code: "operation-id-reused" });
  expect((await writer.status()).sessions).toHaveLength(0);
  await editor("Another unimported draft"); await expect(writer.reverse()).rejects.toThrow();
  await Topic.importReviewed(options(), await Topic.reviewFile(options(), topicSlug), "second-import");
  await writer.reverse();
  await updatePage(db, { slug: topicSlug, base: 6, body: "Newest SQL after reversal", ...agent });
  await expect(writer.ensureFresh()).rejects.toThrow("inactive"); await expect(Topic.open(options())).rejects.toThrow("inactive");
  await f.dated.update({ slug: daySlug, base: 4, body: "Journal still works", ...agent }, "dated-after-reverse");
  await Topic.removeGuards(options(), TOPIC_CONFIRMATION);
  expect(await Topic.filesStatus(options())).toMatchObject({ active: false, enrolling: false });
  await expect(Topic.open(options())).rejects.toThrow();
  await expect(Topic.reviewFile(options(), topicSlug)).rejects.toMatchObject({ code: "file-unverified" });
  expect((await db`SELECT active FROM lor_topic_writer.control`)[0]!.active).toBe(false);
  await Topic.restoreGuards(options(), TOPIC_CONFIRMATION);
  expect((await snap()).pages.find(p => p.slug === topicSlug)!.body).toBe("Newest SQL after reversal");
});

async function killAt(point: string, mode: "activate" | "update", race = false) {
  const worker = fork(path.resolve("tests/installed-topic-writer/worker.ts"), [], { execArgv: ["--import", import.meta.resolve("tsx")],
    env: { ...process.env, LOR_INSTALLED_REPOSITORY: options().repository, LOR_INSTALLED_POINT: point, LOR_INSTALLED_MODE: mode, LOR_INSTALLED_RACE: race ? "1" : "0" }, stdio: ["ignore", "pipe", "pipe", "ipc"] });
  let diagnostic = ""; worker.stderr!.on("data", b => { diagnostic += b; });
  try {
    await new Promise<void>((resolve, reject) => { worker.once("message", () => resolve()); worker.once("error", reject); worker.once("exit", () => reject(Error(diagnostic || "missed fault boundary"))); });
  } finally { if (worker.exitCode === null && worker.signalCode === null) { const exited = once(worker, "exit"); worker.kill("SIGKILL"); await exited; } }
}

it.each(["after-control", "before-ref", "after-journal", "after-ref", "after-prepare", "after-link", "after-files"])("recovers enrollment process loss at %s without altering the journal", async point => {
  const before = await snap(), marker = await readFile(path.join(options().repository, ".git/lor-dated-writer.json"));
  await killAt(point, "activate");
  const writer = await track(Topic.open(options())); await writer.ensureFresh();
  expect(await snap()).toEqual(before); expect((await writer.status()).members).toHaveLength(2);
  expect(await readFile(path.join(options().repository, ".git/lor-dated-writer.json"))).toEqual(marker);
});

it.each(["before-ref", "after-journal", "after-ref", "after-prepare", "after-displace", "after-link", "after-files", "after-projection", "after-commit"])("recovers save process loss at %s and retries receipts idempotently", async point => {
  const writer = await activate(), before = await snap();
  await killAt(point, "update"); await writer.ensureFresh();
  const after = await snap(), page = after.pages.find(p => p.slug === topicSlug)!;
  expect(page.head_version).toBe(point === "before-ref" ? 4 : 5);
  expect(after.pages.filter(p => p.slug !== topicSlug)).toEqual(before.pages.filter(p => p.slug !== topicSlug));
  if (point !== "before-ref") await expect(writer.update({ slug: topicSlug, base: 4, body: "Interrupted published edit 雪\r\n", ...agent }, "interrupted-save")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  await writer.ensureFresh(); expect(await snap()).toEqual(after);
});

it("pins file resolution, retains a raced edit, then deliberately restores it as a draft before reviewed import", async () => {
  const writer = await activate(); await killAt("before-displace", "update", true);
  await expect(writer.ensureFresh()).rejects.toThrow();
  const first = await Topic.filesStatus(options()); expect(first.recovery.some(r => r.body === "Raced external draft 雪\r\n")).toBe(true);
  await writeFile(file(), "Another new disk change");
  await expect(Topic.resolveFiles(options(), first.installation, first.observed, FILE_RESOLUTION)).rejects.toThrow("changed");
  const second = await Topic.filesStatus(options());
  await Topic.resolveFiles(options(), second.installation, second.observed, FILE_RESOLUTION);
  await writer.ensureFresh();
  expect(await readFile(file(), "utf8")).toBe("Interrupted published edit 雪\r\n");
  const status = await Topic.filesStatus(options());
  const retained = status.recovery.find(r => r.body === "Raced external draft 雪\r\n")!;
  expect(retained).toBeDefined();
  // The operator explicitly chooses retained bytes as an external draft, without publishing them.
  await editor(retained.body!); await writer.ensureFresh();
  expect((await snap()).pages.find(p => p.slug === topicSlug)!.body).toBe("Interrupted published edit 雪\r\n");
  await Topic.importReviewed(options(), await Topic.reviewFile(options(), topicSlug), "chosen-recovery");
  expect((await snap()).pages.find(p => p.slug === topicSlug)!.body).toBe(retained.body);
});

it("rebuilds both groups on a private copy with the source unavailable and explicitly rebinds only that copy", async () => {
  const writer = await activate(); await writer.update({ slug: topicSlug, base: 4, body: "Latest before copy", ...agent }, "copy-save");
  const before = await snap(), baseline = (await writer.status()).baseline!, datedBaseline = (await f.dated.status()).baseline!;
  const copy = path.join(f.root, "restored"); await cp(options().repository, copy, { recursive: true });
  await rename(options().repository, options().repository + ".unavailable");
  try {
    const dates = { databaseUrl: targetUrl, repository: copy, prefix: "Journal", files: createDatedFiles({ repository: copy, prefix: "Journal" }) };
    await track(DatedWriter.rebuild(dates, datedBaseline, "enroll dated pages in this database and vault"));
    await expect(Topic.open({ ...options(), databaseUrl: targetUrl, repository: copy })).rejects.toThrow("marker changed");
    const copyOpts = { ...options(), databaseUrl: targetUrl, repository: copy };
    const origin = { databaseUrl: sourceUrl, repository: options().repository };
    const folder = path.join(copy, "Wiki/topics/maps");
    for (const missing of [folder, path.join(folder, "harbor.md")]) {
      await rename(missing, missing + ".missing");
      try {
        await expect(Topic.rebuild(copyOpts, baseline, TOPIC_CONFIRMATION, origin)).rejects.toThrow("missing working file");
        expect((await target`SELECT to_regnamespace('lor_topic_writer') AS installed`)[0]!.installed).toBeNull();
      } finally { await rename(missing + ".missing", missing); }
    }
    const rebuilt = await track(Topic.rebuild(copyOpts, baseline, TOPIC_CONFIRMATION, origin));
    await rebuilt.ensureFresh(); await track(Topic.open({ ...options(), databaseUrl: targetUrl, repository: copy }));
    const restored = await snap(target);
    expect(restored.pages).toEqual(before.pages.filter(p => p.slug !== "notes/control"));
    expect(restored.versions).toEqual(before.versions.filter(v => restored.pages.some(p => p.id === v.page_id)));
  } finally { await rename(options().repository + ".unavailable", options().repository); }
});

it("refuses scheduled production and trial topics before creating or rotating backups, including after reversal", async () => {
  const home = path.join(f.root, "fake-home"), out = path.join(home, ".local/share/life-on-rails/backup"); await mkdir(out, { recursive: true });
  const retained = Array.from({ length: 8 }, (_, i) => "lor-20260101T00000" + i + ".dump");
  for (const name of retained) await writeFile(path.join(out, name), "Retain " + name);
  // The journal alone must succeed with these exact settings. Otherwise a
  // refusal could just mean the service was missing its journal configuration.
  const run = () => exec("bash", ["scripts/backup-postgres.sh"], { env: {
    ...process.env, HOME: home, PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH,
    LOR_DATED_MODE: "git", LOR_DATED_PREFIX: f.datedOptions.prefix, LOR_DATED_REPOSITORY: options().repository,
  }, maxBuffer: 1024 * 1024 });
  expect((await run()).stdout.trim()).toBe("backup ok: dated set");
  const prior = (await readdir(out)).sort();
  expect(prior).toHaveLength(retained.length + 1);
  expect(prior.filter(name => name.endsWith(".dated"))).toHaveLength(1);
  const refused = async () => {
    await expect(run()).rejects.toThrow("backup refused");
    expect((await readdir(out)).sort()).toEqual(prior);
    for (const name of retained) expect(await readFile(path.join(out, name), "utf8")).toBe("Retain " + name);
  };
  const writer = await activate();
  await refused();
  await writer.reverse();
  await refused();
  await db`DROP SCHEMA lor_topic_writer CASCADE`;
  await db`CREATE SCHEMA lor_topic_trial`;
  await refused();
});

it("refuses stale mixed and topic reads while Notes scopes its fresh-process outage", async () => {
  await activate();
  for (const dated of [false, true]) {
    const result = await exec(process.execPath, ["--import", import.meta.resolve("tsx"), "tests/installed-topic-writer/read-worker.ts"], {
      env: { ...process.env, LOR_DATED_MODE: dated ? "git" : "", LOR_DATED_REPOSITORY: dated ? options().repository : "", LOR_DATED_PREFIX: dated ? "Journal" : "" }, maxBuffer: 1024 * 1024 });
    expect(JSON.parse(result.stdout.trim())).toEqual({ topic: "topic-writer-unavailable", mixed: "topic-writer-unavailable", notes: "readable", ordinary: "readable", journal: dated ? "readable" : "topic-writer-unavailable" });
  }
});

it("refuses a substituted topic directory in a fresh process without disturbing the saved original", async () => {
  const writer = await activate(), directory = path.join(options().repository, "Wiki/topics");
  await rename(directory, directory + ".isolated"); await cp(directory + ".isolated", directory, { recursive: true });
  await expect(Topic.open(options())).rejects.toThrow(); await expect(writer.ensureFresh()).rejects.toThrow();
  await rm(directory, { recursive: true }); await rename(directory + ".isolated", directory);
  await writer.ensureFresh();
});

it("refuses trial markers and ordinary cross-database opens without weakening the disposable harness", async () => {
  const writer = await activate();
  await expect(Topic.open({ ...options(), databaseUrl: targetUrl })).rejects.toThrow("marker changed");
  const trial = path.join(options().repository, ".git/lor-topic-rehearsal"); await writeFile(trial, "lor-topic-rehearsal-1\n");
  await expect(writer.ensureFresh()).rejects.toThrow("trial"); await rm(trial); await writer.ensureFresh();
});

it("recovers safely when the first ownership transaction rolls back, without publishing any Git ref", async () => {
  const before = await snap(); await killAt("before-control-commit", "activate");
  expect((await db`SELECT to_regnamespace('lor_topic_writer') AS present`)[0]!.present).toBe(null);
  await expect(Topic.open(options())).rejects.toThrow();
  expect((await git(path.join(options().repository, ".git"), ["for-each-ref", "--format=%(refname)", "refs/lor/topic-pages"])).length).toBe(0);
  await activate(); expect(await snap()).toEqual(before);
});

it("offers a single-transaction coordinator hook which repairs both pending groups and clears both overrides", async () => {
  const { topicCoreOptions } = await import("../../scripts/installed-topic-writer.js");
  let armed = false;
  const boundary = async (point: string) => { if (armed && point === "after-ref") throw Error("Fictional pending publication"); };
  const topics = await activate({ boundary });
  const dates = await track(DatedWriter.open({ ...f.datedOptions, boundary })); armed = true;
  await expect(topics.update({ slug: topicSlug, base: 4, body: "Pending topic", ...agent }, "mixed-topic")).rejects.toMatchObject({ code: "publication-pending" });
  await expect(dates.update({ slug: daySlug, base: 4, body: "Pending journal", ...agent }, "mixed-dated")).rejects.toMatchObject({ code: "publication-pending" });
  const topicReader = await track(PageWriter.connectForCoordinator(topicCoreOptions(options())));
  const datedReader = await track(PageWriter.connectForCoordinator({ databaseUrl: sourceUrl, repository: options().repository,
    dated: { prefix: "Journal", files: createDatedFiles(f.datedOptions) } }));
  await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(190027, 1)`; await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
    const captured = await topicReader.inspectForCapture(tx); expect(captured.snapshot.pages.find(p => p.slug === topicSlug)!.body).toBe("Pending topic");
    await topicReader.prepareRead(tx); await datedReader.prepareRead(tx);
    const [overrides] = await tx`SELECT current_setting('lor_topic_writer.writing', true) AS topic, current_setting('lor_dated_writer.writing', true) AS dated`;
    expect(overrides).toMatchObject({ topic: "", dated: "" });
    const snapshot = await readSnapshot(tx); expect(snapshot.pages.find(p => p.slug === topicSlug)!.head_version).toBe(5);
    expect(snapshot.pages.find(p => p.slug === daySlug)!.head_version).toBe(5);
  });
});

it("refuses a substituted production marker on an existing handle and a fresh open", async () => {
  const writer = await activate(), marker = path.join(options().repository, ".git/lor-topic-writer.json"), bytes = await readFile(marker);
  const changed = { ...JSON.parse(bytes.toString()), id: "00000000-0000-4000-8000-000000000099" };
  await writeFile(marker, JSON.stringify(changed));
  await expect(writer.ensureFresh()).rejects.toThrow("marker"); await expect(Topic.open(options())).rejects.toThrow("installation");
  await writeFile(marker, bytes); await writer.ensureFresh();
});

it("resolves a raced draft during first enrollment before SQL has any baseline/projection", async () => {
  const before = await snap(); await killAt("before-link", "activate", true);
  await expect(Topic.open(options())).rejects.toThrow();
  const status = await Topic.filesStatus(options()); expect(status.enrolling).toBe(true);
  expect(status.recovery.some(r => r.body === "Raced external draft 雪\r\n")).toBe(true);
  await Topic.resolveFiles(options(), status.installation, status.observed, FILE_RESOLUTION);
  const writer = await track(Topic.open(options())); await writer.ensureFresh();
  expect(await snap()).toEqual(before);
  expect((await Topic.filesStatus(options())).recovery.some(r => r.body === "Raced external draft 雪\r\n")).toBe(true);
});

it.each(["after-journal", "after-ref", "after-files"])("requires the original enrollment directory after process loss at %s", async point => {
  await killAt(point, "activate");
  const dir = path.join(options().repository, ".git"), location = path.join(dir, "lor-topic-files");
  const marker = path.join(dir, "lor-topic-writer.json"), saved = path.join(f.root, "enrollment-state");
  const heads = () => git(dir, ["for-each-ref", "--format=%(objectname)", "refs/lor/topic-pages"]);
  const before = await heads(), publication = await readFile(marker);
  await rename(location, saved);
  await expect(track(Topic.open(options()))).rejects.toThrow();
  await expect(readdir(location)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await heads()).toEqual(before);
  expect(await readFile(marker)).toEqual(publication);
  expect((await db`SELECT baseline FROM lor_topic_writer.control`)[0]!.baseline).toBeNull();
  await mkdir(location, { mode: 0o700 });
  await expect(track(Topic.open(options()))).rejects.toThrow();
  expect(await readdir(location)).toEqual([]);
  expect(await heads()).toEqual(before);
  expect(await readFile(marker)).toEqual(publication);
  await rm(location, { recursive: true });
  await rename(saved, location);
  const writer = await track(Topic.open(options()));
  expect((await writer.status()).members).toHaveLength(2);
});
