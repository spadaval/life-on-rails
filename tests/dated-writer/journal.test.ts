import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile, rename, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import postgres from "postgres";
import { beforeAll, beforeEach, afterEach, afterAll, it, expect } from "vitest";
import { DatedWriter, prepareDatedRepository, DATED_CONFIRMATION, type DatedOptions } from "../../scripts/dated-writer.js";
import { createDatedFiles, datedFileStatus } from "../../scripts/dated-files.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { localDatabase, checkConnection, archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { createPage, pageHistory } from "../../src/server/memory/pages.js";
import { quoted } from "../../scripts/lor-journal.js";
const exec = promisify(execFile);
const databaseUrl = process.env.DATABASE_URL!;
const launcher = path.resolve("scripts/lor-journal.mjs");
const slug = "days/2026-12-01", week = "weeks/2026-w53";
const original = "\uFEFF# Café 🙂\r\nA line\nNo final newline";
const draft = "\uFEFF# Café 🙂\r\nChanged \x1b[31m red \u202e text\n";
const agent = { via: "agent" as const, sourceRef: "synthetic-journal" };
let db: postgres.Sql, temp: string, repository: string, config: string, home: string, installed: string;
const handles: DatedWriter[] = [];
const file = (s = slug) => path.join(repository, "Journal", s + ".md");
const options = (): DatedOptions => ({ repository, prefix: "Journal", databaseUrl, files: createDatedFiles({ repository, prefix: "Journal" }) });
const env = () => ({ ...process.env, HOME: home, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1" });
async function run(args: string[], extra: NodeJS.ProcessEnv = {}, entry = launcher) {
  try {
    const r = await exec(process.execPath, [entry, ...args], { env: { ...env(), ...extra }, maxBuffer: 2 * 1024 * 1024 });
    return { code: 0, out: r.stdout, err: r.stderr };
  } catch (e) { const r = e as { code: number; stdout: string; stderr: string }; return { code: r.code, out: r.stdout, err: r.stderr }; }
}
const source = (args: string[]) => run(["--test-config", config, ...args]);
async function writer(extra: Partial<DatedOptions> = {}) { const w = await DatedWriter.open({ ...options(), ...extra }); handles.push(w); return w; }
async function clean() {
  await db`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`;
  await db`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await db`TRUNCATE public.page, public.page_version`;
}
async function activate() {
  const o = options(), plan = await DatedWriter.inspect(o);
  const w = await DatedWriter.activate(o, plan.members, plan.pin, DATED_CONFIRMATION); handles.push(w); return w;
}
async function editor(body: string, s = slug) { await writeFile(file(s) + ".save", body); await rename(file(s) + ".save", file(s)); }
async function unchangedEvidence() {
  return { snapshot: await db.begin(tx => readSnapshot(tx)), files: await datedFileStatus(options()),
    marker: await readFile(path.join(repository, ".git/lor-dated-writer.json"), "utf8"),
    index: await readFile(path.join(repository, ".git/index")),
    control: await db`SELECT * FROM lor_dated_writer.control` };
}
beforeAll(async () => {
  const target = localDatabase(databaseUrl);
  if (!target.database.endsWith("_test") || process.env.LOR_TEST_DATABASE_URL !== databaseUrl ||
      process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" || process.env.LOR_TEST_SKIP_BOOT !== "1") {
    throw new Error("explicit disposable socket test database and disabled jobs/env/boot required");
  }
  db = postgres({ ...target, max: 1, onnotice: () => {} }); await db.begin(tx => checkConnection(tx, target));
});
beforeEach(async () => {
  await clean();
  temp = await mkdtemp(path.join(tmpdir(), "lor-journal-synthetic-")); repository = path.join(temp, "vault");
  home = path.join(temp, "home"); installed = path.join(temp, "lor-journal"); config = path.join(temp, "test '$(touch journal-unexpected)'.json");
  await mkdir(repository); await mkdir(path.join(home, ".config/life-on-rails"), { recursive: true });
  await git(null, ["init", "--template=", "--initial-branch=editor", repository]);
  await writeFile(path.join(repository, "unrelated.md"), "Synthetic staged draft");
  await git(path.join(repository, ".git"), ["--work-tree=" + repository, "add", "unrelated.md"]);
  await writeFile(path.join(repository, "unrelated.md"), "Synthetic unstaged draft");
  await prepareDatedRepository(repository, "Journal", DATED_CONFIRMATION);
  await createPage(db, { slug, title: "SECRET FIRST TITLE", body: original, ...agent });
  await createPage(db, { slug: week, title: "SECRET OTHER TITLE", body: "SECRET OTHER BODY", ...agent });
  await createPage(db, { slug: "briefs/2026-12-01", title: "SECRET BRIEF", body: "Brief stays in SQL", ...agent });
  await writeFile(config, JSON.stringify({ synthetic: true, LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: repository, LOR_DATED_PREFIX: "Journal", DATABASE_URL: databaseUrl }));
  await writeFile(path.join(home, ".config/life-on-rails/env"), `LOR_DATED_MODE=git\nLOR_DATED_REPOSITORY='${repository}'\nLOR_DATED_PREFIX=Journal\nDATABASE_URL='${databaseUrl}'\nUNRELATED_SECRET=never-print-this\n`);
  // A temporary fixture symlink exercises the installed dispatch, without installing anything on the host.
  await symlink(launcher, installed);
});
afterEach(async () => {
  for (const w of handles.splice(0)) await w.close();
  await clean(); await rm(temp, { recursive: true, force: true });
});
afterAll(async () => { await db?.end(); });

it("keeps source invocations explicit and refuses disabled or unenrolled configurations", async () => {
  expect((await run(["--help"])).code).toBe(0);
  expect((await run(["status"])).code).toBe(1);
  expect((await source(["status"])).err).toContain("not enrolled");
  const settings = JSON.parse(await readFile(config, "utf8"));
  await writeFile(config, JSON.stringify({ ...settings, LOR_DATED_MODE: "off" }));
  expect((await source(["status"])).err).toContain("disabled");
  await writeFile(config, JSON.stringify({ ...settings, synthetic: false }));
  expect((await source(["status"])).code).toBe(1);
  await writeFile(config, JSON.stringify({ ...settings, DATABASE_URL: "postgres:///production?host=/tmp/socket" }));
  expect((await source(["status"])).code).toBe(1);
  const production = "postgres:///production?host=/tmp/socket";
  expect((await run(["--test-config", config, "status"], { DATABASE_URL: production, LOR_TEST_DATABASE_URL: production })).err).toContain("_test");
  await writeFile(config, JSON.stringify(settings));
  expect((await run(["--test-config", config, "status"], { LOR_TEST_SKIP_BOOT: "0" })).code).toBe(1);
  const normal = path.join(home, ".config/life-on-rails/env");
  await writeFile(normal, `LOR_DATED_MODE=$(touch '${temp}/executed')\n`);
  expect((await run(["status"], { LOR_ENV_FILE: normal }, installed)).err).toContain("disabled");
  await expect(readFile(path.join(temp, "executed"))).rejects.toThrow();
});

it("inspects read-only, omits all list content and shows only the selected exact escaped changes", async () => {
  await activate(); await editor(draft); await editor("PRIVATE OTHER DRAFT", week);
  const before = await unchangedEvidence();
  const list = await source(["status"]); expect(list.code, list.err).toBe(0);
  expect(list.out).toContain(`${slug}\tbase=1\tdraft\tunclaimed`);
  const review = await source(["review", slug]); expect(review.code, review.err).toBe(0);
  for (const output of [list.out, review.out, list.err, review.err]) {
    expect(output).not.toMatch(/SECRET|PRIVATE OTHER|never-print-this/);
    expect(output).not.toContain(repository);
    expect(output).not.toMatch(/[\x1b\r\u202e\ufeff]/);
  }
  expect(list.out).not.toMatch(/Café|Changed|Journal\/|lor-journal-synthetic|SHA256/);
  expect(review.out).toContain("Café 🙂\\r\\n"); expect(review.out).toContain("\\u001b[31m"); expect(review.out).toContain("\\u202e");
  expect(review.out).toContain('- "No final newline"'); expect(review.out).toContain(`--digest ${fileDigest(draft)}`);
  const rows = review.out.split("\n").filter(l => /^[ +\-] "/.test(l)).map(l => ({ op: l[0], text: JSON.parse(l.slice(2)) as string }));
  expect(rows.filter(l => l.op !== "+").map(l => l.text).join("")).toBe(original);
  expect(rows.filter(l => l.op !== "-").map(l => l.text).join("")).toBe(draft);
  const invisible = "\u{e0001}\u0085\u2028\u2029\u200b";
  expect(JSON.parse(quoted(invisible))).toBe(invisible); expect(quoted(invisible)).not.toContain("\u{e0001}");
  expect(await unchangedEvidence()).toEqual(before);
});

it("runs the copyable import after a rename save, retains history/index/another draft and detects a repeat", async () => {
  await activate(); await editor(draft); await editor("PRIVATE OTHER DRAFT", week);
  const other = await readFile(file(week)), index = await readFile(path.join(repository, ".git/index"));
  const review = await source(["review", slug]); expect(review.code, review.err).toBe(0);
  const command = review.out.trim().split("\n").at(-1)!;
  const accepted = await exec("/bin/sh", ["-c", command], { env: env(), cwd: temp });
  expect(accepted.stdout).toContain("base=2 imported");
  await expect(readFile(path.join(temp, "journal-unexpected"))).rejects.toThrow();
  const history = await pageHistory(db, slug); expect(history).toHaveLength(2);
  const snap = await db.begin(tx => readSnapshot(tx));
  expect(snap.versions.filter(v => v.page_id === snap.pages.find(p => p.slug === slug)!.id).map(v => v.body)).toEqual([original, draft]);
  expect(history[0]).toMatchObject({ via: "file", note: "file-edit", source_ref: expect.stringMatching(/^journal:[a-f0-9]{64}$/) });
  expect(await readFile(file(week))).toEqual(other); expect(await readFile(path.join(repository, ".git/index"))).toEqual(index);
  expect(await readFile(path.join(repository, "unrelated.md"), "utf8")).toBe("Synthetic unstaged draft");
  const repeated = await source(["import", slug, "--base", "1", "--digest", fileDigest(draft)]);
  expect(repeated.err).toContain("already-published"); expect(await pageHistory(db, slug)).toHaveLength(2);
});

it("refuses changed bytes, stale bases, missing/invalid files and malformed flags without publishing", async () => {
  const w = await activate(); await editor(draft);
  const savedDigest = fileDigest(draft); await editor(draft + "later");
  expect((await source(["import", slug, "--base", "1", "--digest", savedDigest])).err).toContain("changed");
  await editor(original); await w.update({ slug, base: 1, body: "App version two", ...agent }, "synthetic-app"); await editor(draft);
  expect((await source(["import", slug, "--base", "1", "--digest", savedDigest])).err).toContain("stale-base");
  await rm(file()); expect((await source(["review", slug])).out).toContain("No import command");
  expect((await source(["import", slug, "--base", "2", "--digest", savedDigest])).code).toBe(1);
  await writeFile(file(), Buffer.from([0xff])); expect((await source(["review", slug])).out).toContain("invalid-utf8");
  for (const args of [["review", "days/2026-02-30"], ["status", "extra"], ["import", slug, "--base", "1e0", "--digest", savedDigest],
    ["import", slug, "--base", "2", "--digest", savedDigest, "--adapter", "/ignored"], ["claim", slug, "--base", "2", "--session", "bad\x1b"]]) {
    const r = await source(args); expect(r.code).toBe(1); expect(r.err).not.toMatch(/[\x1b\r]|SECRET/);
  }
  expect(await pageHistory(db, slug)).toHaveLength(2);
});

it("resumes a clean claim without versions and imports a saved owned week", async () => {
  await activate();
  const claim = ["claim", week, "--base", "1", "--session", "editor-session"];
  expect((await source(claim)).code).toBe(0);
  const claimed = await unchangedEvidence(); expect((await source(claim)).code).toBe(0); expect(await unchangedEvidence()).toEqual(claimed);
  expect((await source(["status"])).out).toContain("clean\tclaimed");
  expect((await source(["import", week, "--base", "1", "--digest", fileDigest("SECRET OTHER BODY")])).code).toBe(0);
  expect(await pageHistory(db, week)).toHaveLength(1); expect((await datedFileStatus(options())).notes.find(n => n.slug === week)!.session).toBeNull();
  expect((await source(claim)).code).toBe(0); await editor("Owned saved week\r\n", week);
  expect((await source(["release", week, "--session", "editor-session"])).code).toBe(1);
  expect((await source(["import", week, "--base", "1", "--digest", fileDigest("Owned saved week\r\n")])).code).toBe(0);
  expect(await pageHistory(db, week)).toHaveLength(2);
  expect((await source(["claim", week, "--base", "2", "--session", "later-session"])).code).toBe(0);
  expect((await source(["release", week, "--session", "later-session"])).code).toBe(0);
  expect(await pageHistory(db, week)).toHaveLength(2);
});

it("refuses status and review if a restored database lacks a write guard", async () => {
  await activate();
  await db`ALTER TABLE public.page_version DISABLE TRIGGER lor_dated_guard`;
  const before = await unchangedEvidence();
  for (const args of [["status"], ["review", slug]]) {
    const r = await source(args);
    expect(r.code).toBe(1);
    expect(r.out).toBe("");
    expect(r.err).toContain("missing or disabled");
  }
  expect(await unchangedEvidence()).toEqual(before);
});

it("uses the temporary installed launcher and refuses reversed state without changing it", async () => {
  const w = await activate();
  const settings = { HOME: home, PATH: [temp, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter) };
  const invoke = (args: string[]) => exec(installed, args, { env: settings, cwd: temp });
  expect((await invoke(["status"])).stdout).toContain(slug);
  await editor(draft);
  const reviewed = (await invoke(["review", slug])).stdout;
  expect(reviewed).toContain("'lor-journal' import");
  const copyable = reviewed.trim().split("\n").at(-1)!;
  expect((await exec("/bin/sh", ["-c", copyable], { env: settings, cwd: temp })).stdout).toContain("imported");
  expect(await pageHistory(db, slug)).toHaveLength(2);
  const [row] = await db`SELECT body FROM page WHERE slug = ${slug}`;
  expect(row?.body).toBe(draft);
  await w.reverse(); const before = await unchangedEvidence();
  for (const args of [["status"], ["review", slug], ["import", slug, "--base", "1", "--digest", fileDigest(original)]]) {
    await expect(invoke(args)).rejects.toMatchObject({ code: 1, stdout: "", stderr: expect.stringContaining("inactive or reversed") });
  }
  expect(await unchangedEvidence()).toEqual(before);
});

it("reports new unenrolled files without paths or content and refuses symlink files", async () => {
  await activate(); await writeFile(path.join(repository, "Journal/days/2026-12-02.md"), "PRIVATE UNENROLLED BODY");
  const r = await source(["status"]); expect(r.out).toContain("Unenrolled files: 1"); expect(r.out).not.toMatch(/2026-12-02|PRIVATE/);
  expect((await source(["review", "days/2026-12-02"])).err).toContain("not enrolled");
  await rm(file()); await symlink(path.join(repository, "unrelated.md"), file());
  const refused = await source(["review", slug]); expect(refused.code).toBe(1); expect(refused.err).not.toContain(repository);
});

it.each(["after-journal", "after-ref"])("does not reconcile publication interrupted %s on any helper command", async boundary => {
  await activate();
  const interrupted = await writer({ boundary: async point => { if (point === boundary) throw new Error("synthetic stop"); } });
  await expect(interrupted.update({ slug, base: 1, body: "Published pending body", ...agent }, "pending-publication")).rejects.toMatchObject({ code: "publication-pending" });
  const before = await unchangedEvidence();
  for (const args of [["status"], ["review", slug], ["claim", slug, "--base", "1", "--session", "no-session"],
    ["import", slug, "--base", "1", "--digest", fileDigest(original)]]) {
    const r = await source(args); expect(r.code).toBe(1); expect(r.err).toContain("pending");
  }
  expect(await unchangedEvidence()).toEqual(before);
});

it("preserves a displaced draft until an operator resolves it outside this helper", async () => {
  await activate();
  const w = await writer({ files: createDatedFiles({ repository, prefix: "Journal" }, async point => {
    if (point === "before-displace") await editor("Displaced private edit");
  }) });
  await expect(w.update({ slug, base: 1, body: "Pending target", ...agent }, "pending-file")).rejects.toMatchObject({ code: "publication-pending" });
  const before = await unchangedEvidence();
  expect((await source(["status"])).err).toContain("pending"); expect((await source(["review", slug])).err).toContain("pending");
  expect(await unchangedEvidence()).toEqual(before);
  expect((await datedFileStatus(options())).recovery.map(r => r.body)).toContain("Displaced private edit");
  await expect(readFile(file())).rejects.toThrow();
});
