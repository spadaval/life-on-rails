import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { appendFile, mkdir, readFile, writeFile, rename, rm, symlink, link, readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type postgres from "postgres";
import { beforeAll, beforeEach, afterEach, afterAll, it, expect, vi } from "vitest";
import { checkedDatabase, clean, fixture, agent, topicSlug, nestedSlug, daySlug } from "./fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, ADMISSION_CONFIRMATION, FILE_RESOLUTION, topicPath } from "../../scripts/installed-topic-writer.js";
import { acknowledgement, topic } from "../../scripts/lor-topic.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { createPage, updatePageInTransaction } from "../../src/server/memory/pages.js";

const exec = promisify(execFile), sourceUrl = process.env.LOR_TOPIC_SOURCE_URL!;
const launcher = path.resolve("scripts/lor-topic.mjs"), operator = path.resolve("scripts/topic-pages.ts");
const loader = path.resolve("node_modules/tsx/dist/loader.mjs");
const slug = "projects/maps/observatory", neighbor = "projects/maps/neighbor";
const original = "\uFEFF# Observatory 雪 🙂\r\nUnchanged private context\nNo final newline";
const draft = "\uFEFF# Observatory 雪 🙂\r\nUnchanged private context\nReviewed \u202e\x1b text 雪 🙂\r\n";
let db: postgres.Sql, f: Awaited<ReturnType<typeof fixture>>, home: string, installed: string;
let writer: Awaited<ReturnType<typeof Topic.open>>;
const file = (s = slug) => path.join(f.options.repository, topicPath("Wiki", s));
const settings = () => ({ LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository,
  LOR_TOPIC_PREFIX: "Wiki", DATABASE_URL: sourceUrl });
const env = () => ({ ...process.env, HOME: home, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1" });
// The installed helper must read only this fresh HOME; it runs outside either checkout.
const minimal = () => ({ HOME: home, PATH: [f.root, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter) });
async function invoke(args: string[]) {
  try { const r = await exec(installed, args, { env: minimal(), cwd: home }); return { code: 0, out: r.stdout, err: r.stderr }; }
  catch (e) { const r = e as { code: number; stdout: string; stderr: string }; return { code: r.code, out: r.stdout, err: r.stderr }; }
}
async function editor(body: string, s = slug) { await writeFile(file(s) + ".save", body); await rename(file(s) + ".save", file(s)); }
async function importArgs(s = slug) {
  const r = await Topic.reviewFile(f.options, s);
  return ["import", s, "--base", String(r.base), "--digest", r.digest, "--installation", r.installation, "--ack", acknowledgement(r)];
}
const command = (out: string) => out.trim().split("\n").at(-1)!;
const copyable = (out: string) => exec("/bin/sh", ["-c", command(out)], { env: minimal(), cwd: home });
async function approval(id = "admit-observatory") {
  const [p] = await db`SELECT id FROM public.page WHERE slug=${slug}`;
  return Topic.inspectAdmission(f.options, [{ id: p!.id, slug, purpose: "authored-note" }], id);
}
async function admit() { await Topic.approveAdmission(f.options, await approval(), ADMISSION_CONFIRMATION); }
// Inspect the synthetic SQL projection directly so these author tests do not
// depend on application serving policy, just like the complete snapshot evidence.
const history = () => db`SELECT v.* FROM public.page_version v JOIN public.page p ON p.id=v.page_id
  WHERE p.slug=${slug} ORDER BY v.version DESC`;
async function operate(args: string[]) {
  return exec(process.execPath, ["--import", loader, operator, ...args, "--database-url", sourceUrl,
    "--repository", f.options.repository, "--prefix", "Wiki"], { env: env(), cwd: home });
}
async function privateFiles(relative: string): Promise<Record<string, Buffer>> {
  const result: Record<string, Buffer> = {};
  for (const entry of await readdir(path.join(f.options.repository, relative), { withFileTypes: true })) {
    const name = `${relative}/${entry.name}`;
    if (entry.isDirectory()) Object.assign(result, await privateFiles(name));
    else if (entry.isFile()) result[name] = await readFile(path.join(f.options.repository, name));
  }
  return result;
}
async function evidence() {
  return { snapshot: await db.begin(tx => readSnapshot(tx)), control: await db`SELECT * FROM lor_topic_writer.control`,
    members: await db`SELECT * FROM lor_topic_writer.member ORDER BY slug`,
    admission: await db`SELECT * FROM lor_topic_writer.admission`,
    refs: await git(f.options.repository + "/.git", ["show-ref"]),
    marker: await readFile(f.options.repository + "/.git/lor-topic-writer.json"),
    index: await readFile(f.options.repository + "/.git/index"),
    state: await privateFiles(".git/lor-topic-files"), files: await privateFiles("Wiki"),
    journalMarker: await readFile(f.options.repository + "/.git/lor-dated-writer.json"), journal: await privateFiles("Journal") };
}
beforeAll(async () => { db = await checkedDatabase(sourceUrl); });
beforeEach(async () => {
  await clean(db); f = await fixture(db, sourceUrl);
  const plan = await Topic.inspect(f.options); writer = await Topic.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
  await appendFile(f.options.repository + "/.git/info/exclude", "/Wiki/authored/\n");
  for (const s of [slug, neighbor]) {
    await createPage(db, { slug: s, title: "PRIVATE TITLE", body: s === slug ? original : "UNSELECTED PRIVATE BODY", ...agent });
    await db`UPDATE public.page SET head_version=4 WHERE slug=${s}`;
    await db`INSERT INTO public.page_version(page_id,version,title,body,via,source_ref,note,created_at)
      SELECT id,4,title,body,'agent','fictional','','2026-01-02T04:05:06.654321Z' FROM public.page WHERE slug=${s}`;
  }
  home = path.join(f.root, "home"); installed = path.join(f.root, "lor-topic");
  await mkdir(path.join(home, ".config/life-on-rails"), { recursive: true });
  await writeFile(path.join(home, ".config/life-on-rails/env"), Object.entries(settings()).map(([k,v]) => `${k}='${v}'\n`).join("") +
    "UNRELATED_SECRET=never-print-this\n", { mode: 0o600 });
  await symlink(launcher, installed);
  await writeFile(f.options.repository + "/unrelated.md", "Fictional staged text");
  await git(f.options.repository + "/.git", ["--work-tree=" + f.options.repository, "add", "unrelated.md"]);
  await writeFile(f.options.repository + "/unrelated.md", "Fictional unstaged text");
});
afterEach(async () => { vi.restoreAllMocks(); await writer?.close(); await f?.close(); await clean(db); });
afterAll(async () => { await db?.end(); });

it("reviews and imports a nested admitted note from an unrelated directory while keeping original topic paths and receipts", async () => {
  const oldArgs = await importArgs(topicSlug);
  expect((await invoke(oldArgs)).out).toContain("unchanged");
  await admit(); await editor(draft);
  await editor("OTHER PRIVATE DRAFT", nestedSlug);
  await f.dated.beginSession(daySlug, 4, "journal-owner");
  await writeFile(path.join(f.options.repository, "Journal", daySlug + ".md"), "PRIVATE JOURNAL DRAFT");
  const before = await evidence(), list = await invoke(["status"]), review = await invoke(["review", slug]);
  expect(list.code, list.err).toBe(0); expect(review.code, review.err).toBe(0);
  expect(list.out).toContain(`${slug}\tbase=4\tdraft\tunclaimed`);
  expect(review.out).toContain(`File: "Wiki/authored/${slug}.md"`);
  expect((await invoke(["review", topicSlug])).out).toContain(`File: "Wiki/${topicSlug}.md"`);
  expect(review.out).toContain('雪 🙂\\r\\n'); expect(review.out).toContain('\\u202e\\u001b');
  expect(review.out).toContain(`--digest ${fileDigest(draft)}`);
  for (const out of [list.out, review.out, list.err, review.err]) {
    expect(out).not.toMatch(/PRIVATE TITLE|OTHER PRIVATE|UNSELECTED PRIVATE|PRIVATE JOURNAL|never-print-this|Unchanged private/);
    expect(out).not.toContain(f.root); expect(out).not.toContain(sourceUrl); expect(out).not.toMatch(/[\r\x1b\u202e\ufeff]/);
  }
  expect(await evidence()).toEqual(before);
  expect((await invoke(oldArgs)).out).toContain("already-published");
  expect((await copyable(review.out)).stdout).toContain("version=5 imported");
  expect(await readFile(file(), "utf8")).toBe(draft);
  expect((await db`SELECT body FROM page WHERE slug=${slug}`)[0]!.body).toBe(draft);
  expect((await history())[0]).toMatchObject({ version: 5, via: "file", note: "file-edit" });
  const after = await evidence();
  expect(after.index).toEqual(before.index); expect(after.journal).toEqual(before.journal); expect(after.journalMarker).toEqual(before.journalMarker);
  expect(await readFile(file(nestedSlug), "utf8")).toBe("OTHER PRIVATE DRAFT");
});

it("keeps a discarded import reply replayable across another admission without saving a newer file", async () => {
  await admit(); await editor(draft); const args = await importArgs();
  const child = spawn(installed, args, { env: minimal(), cwd: home, stdio: "ignore" });
  expect((await once(child, "close"))[0]).toBe(0);
  const [p] = await db`SELECT id FROM page WHERE slug=${neighbor}`;
  const next = await Topic.inspectAdmission(f.options, [{ id: p!.id, slug: neighbor, purpose: "working-draft" }], "admit-neighbor");
  await Topic.approveAdmission(f.options, next, ADMISSION_CONFIRMATION);
  const before = await evidence();
  expect((await invoke(args)).out).toContain("already-published"); expect(await evidence()).toEqual(before);
  expect(await history()).toHaveLength(3);
  await editor(draft + "Newer saved bytes");
  expect((await invoke(args)).err).toContain("saved file changed");
  expect(await readFile(file(), "utf8")).toBe(draft + "Newer saved bytes");
  expect(await history()).toHaveLength(3);
});

it("binds an admitted review to slug, installation, version and exact bytes and rechecks a racing editor", async () => {
  await admit(); await editor(draft); const args = await importArgs(), before = await evidence();
  for (const [index, value] of [[1, topicSlug], [3, "3"], [5, fileDigest(original)], [7, "00000000-0000-4000-8000-000000000000"]] as const) {
    const altered = [...args]; altered[index] = value;
    expect((await invoke(altered)).err).toContain("acknowledgement differs");
  }
  const foreign = [...args]; foreign[7] = "00000000-0000-4000-8000-000000000000";
  foreign[9] = acknowledgement({ installation: foreign[7], slug, base: 4, digest: fileDigest(draft) });
  expect((await invoke(foreign)).err).toContain("another installation"); expect(await evidence()).toEqual(before);
  const actual = Topic.importReviewed;
  vi.spyOn(Topic, "importReviewed").mockImplementationOnce(async (...input) => { await editor(draft + "Racing edit"); return actual(...input); });
  await expect(topic(args, settings(), ["lor-topic"], true)).rejects.toThrow("saved file changed");
  expect(await readFile(file(), "utf8")).toBe(draft + "Racing edit"); expect(await history()).toHaveLength(2);
});

it("retains both browser and file variants and requires a fresh review after a competing publication", async () => {
  await admit(); await editor(draft); const args = await importArgs();
  await expect(writer.update({ slug, base: 4, body: "Browser variant", ...agent }, "browser-race")).rejects.toMatchObject({ code: "file-draft" });
  await writeFile(path.join(home, "saved-variant.md"), draft); await editor(original);
  await writer.update({ slug, base: 4, body: "Browser variant", ...agent }, "browser-race"); await editor(draft);
  const before = await evidence(); expect((await invoke(args)).err).toContain("stale-base"); expect(await evidence()).toEqual(before);
  const review = await invoke(["review", slug]); expect(review.out).toContain('- "Browser variant"');
  expect((await copyable(review.out)).stdout).toContain("version=6 imported");
  expect(await readFile(path.join(home, "saved-variant.md"), "utf8")).toBe(draft);
  expect(await history()).toHaveLength(4);
});

it("claims and releases only the matching clean admitted session and leaves the journal independent", async () => {
  await admit(); const claim = ["claim", slug, "--base", "4", "--session", "observatory-editor"];
  expect((await invoke(claim)).code).toBe(0); const before = await evidence();
  expect((await invoke(claim)).code).toBe(0); expect(await evidence()).toEqual(before);
  for (const args of [["claim", slug, "--base", "4", "--session", "foreign-editor"],
    ["release", slug, "--session", "foreign-editor"], ["claim", neighbor, "--base", "4", "--session", "observatory-editor"]]) {
    expect((await invoke(args)).code).toBe(1); expect(await evidence()).toEqual(before);
  }
  await f.dated.beginSession(daySlug, 4, "observatory-editor");
  await expect(writer.update({ slug, base: 4, body: "Blocked browser", ...agent }, "claimed-browser")).rejects.toMatchObject({ code: "file-session" });
  await editor(draft); expect((await invoke(["release", slug, "--session", "observatory-editor"])).code).toBe(1);
  expect((await invoke(await importArgs())).out).toContain("imported");
  expect((await f.dated.status()).sessions).toHaveLength(1);
  expect((await invoke(["claim", slug, "--base", "5", "--session", "clean-editor"])).code).toBe(0);
  expect((await invoke(["release", slug, "--session", "clean-editor"])).code).toBe(0);
  expect((await invoke(["status"])).out).toContain(`${slug}\tbase=5\tclean\tunclaimed`);
});

it("leaves unapproved siblings in SQL and refuses malformed, missing, invalid and aliased paths", async () => {
  await admit(); await editor(draft); const args = await importArgs();
  await mkdir(path.dirname(file(neighbor)), { recursive: true }); await writeFile(file(neighbor), "UNAPPROVED PRIVATE FILE");
  const before = await evidence();
  expect((await invoke(["status"])).out).toContain("Unenrolled files: 1");
  for (const args of [["review", neighbor], ["claim", neighbor, "--base", "4", "--session", "no-admission"],
    ["release", neighbor, "--session", "no-admission"], ["import", neighbor, ...((await importArgs()).slice(2))]]) {
    const result = await invoke(args); expect(result.code).toBe(1); expect(result.err).toContain("not enrolled");
    expect(result.out + result.err).not.toMatch(/UNAPPROVED|PRIVATE FILE/);
  }
  expect(await evidence()).toEqual(before);
  await db.begin(tx => updatePageInTransaction(tx, { slug: neighbor, base: 4, body: "Later SQL neighbor", ...agent }));
  expect((await db`SELECT * FROM lor_topic_writer.member WHERE slug=${neighbor}`)).toHaveLength(0);
  for (const bad of ["projects/../observatory", "projects/maps/'$(touch nope)'", "days/2026-12-01", "agent/rules", "generated/report"]) {
    expect((await invoke(["review", bad])).code).toBe(1);
  }
  await rm(file()); expect((await invoke(["review", slug])).out).toContain("No import command"); expect((await invoke(args)).code).toBe(1);
  await writeFile(file(), Buffer.from([0xff])); expect((await invoke(["review", slug])).out).toContain("invalid-utf8"); expect((await invoke(args)).code).toBe(1);
  const outside = path.join(home, "outside.md"); await writeFile(outside, "PRIVATE OUTSIDE BODY");
  for (const make of [symlink, link]) {
    await rm(file()); await make(outside, file()); const result = await invoke(["review", slug]);
    expect(result.code).toBe(1); expect(result.err).not.toContain(f.root); expect(result.out + result.err).not.toContain("PRIVATE OUTSIDE BODY");
  }
  expect(await history()).toHaveLength(2);
});

it.each(["after-reservation", "after-journal", "after-ref", "after-files", "after-projection"] as const)(
  "leaves an admission stopped %s for the exact operator resume", async boundary => {
    const oldArgs = await importArgs(topicSlug), a = await approval();
    await expect(Topic.approveAdmission({ ...f.options, boundary: async p => { if (p === boundary) throw Error("Stopped admission"); } }, a, ADMISSION_CONFIRMATION)).rejects.toThrow();
    const before = await evidence();
    for (const args of [["status"], ["review", slug], oldArgs, ["claim", slug, "--base", "4", "--session", "pending-owner"],
      ["release", slug, "--session", "pending-owner"]]) {
      const result = await invoke(args); expect(result.code).toBe(1); expect(result.err).toContain("admission is pending");
      expect(result.out).toBe(""); expect(result.err).not.toContain(f.root);
    }
    expect(await evidence()).toEqual(before);
    await expect(Topic.resumeAdmission(f.options, { ...a, operationId: "another-admission" })).rejects.toThrow();
    expect(await evidence()).toEqual(before);
    await Topic.resumeAdmission(f.options, a); expect((await invoke(["review", slug])).code).toBe(0);
  });

it("keeps cancellation with the operator and permits original topics after cancellation", async () => {
  const a = await approval(), oldArgs = await importArgs(topicSlug);
  await expect(Topic.approveAdmission({ ...f.options, boundary: async p => { if (p === "after-reservation") throw Error("Stopped"); } }, a, ADMISSION_CONFIRMATION)).rejects.toThrow();
  await Topic.cancelAdmission(f.options, a); const before = await evidence();
  expect((await invoke(["status"])).code).toBe(0); expect((await invoke(["review", topicSlug])).code).toBe(0);
  expect((await invoke(["review", slug])).err).toContain("not enrolled");
  await expect(Topic.resumeAdmission(f.options, a)).rejects.toThrow(); expect(await evidence()).toEqual(before);
  expect((await invoke(oldArgs)).out).toContain("unchanged");
  await db.begin(tx => updatePageInTransaction(tx, { slug, base: 4, body: "SQL after cancellation", ...agent }));
});

it("recovers retained authored drafts with the documented operator commands before a new review", async () => {
  await admit();
  const racing = await Topic.open({ ...f.options, fileBoundary: async point => { if (point === "before-displace") await editor("Retained authored variant 雪\r\n"); } });
  try { await expect(racing.update({ slug, base: 4, body: "Published browser target", ...agent }, "interrupted-browser")).rejects.toMatchObject({ code: "publication-pending" }); }
  finally { await racing.close(); }
  const before = await evidence();
  for (const args of [["status"], ["review", slug], ["release", slug, "--session", "no-owner"]]) {
    expect((await invoke(args)).err).toContain("pending");
  }
  expect(await evidence()).toEqual(before);
  const observed = JSON.parse((await operate(["files-status"])).stdout);
  expect(observed.recovery.map((r: { body: string }) => r.body)).toContain("Retained authored variant 雪\r\n");
  await operate(["resolve-files", "--installation", observed.installation, "--observed", observed.observed, "--confirmation", FILE_RESOLUTION]);
  await operate(["reconcile"]);
  expect(await readFile(file(), "utf8")).toBe("Published browser target");
  expect((await Topic.filesStatus(f.options)).recovery.map(r => r.body)).toContain("Retained authored variant 雪\r\n");
  await editor("Retained authored variant 雪\r\n"); expect((await copyable((await invoke(["review", slug])).out)).stdout).toContain("version=6 imported");
});

it("refuses every saved command after reversal without overwriting newer SQL or the journal", async () => {
  await admit(); const args = await importArgs(); await writer.reverse();
  await db.begin(tx => updatePageInTransaction(tx, { slug, base: 4, body: "Newer SQL after reversal", ...agent }));
  await f.dated.update({ slug: daySlug, base: 4, body: "Newer journal", ...agent }, "journal-after-reversal");
  const before = await evidence();
  for (const input of [["status"], ["review", slug], args, ["claim", slug, "--base", "4", "--session", "reversed-owner"],
    ["release", slug, "--session", "reversed-owner"]]) {
    expect((await invoke(input)).err).toContain("inactive or reversed");
  }
  expect(await evidence()).toEqual(before);
});
