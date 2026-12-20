import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile, rename, rm, symlink, link } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import postgres from "postgres";
import { beforeAll, beforeEach, afterEach, afterAll, it, expect, vi } from "vitest";
import { checkedDatabase, clean, fixture, agent, topicSlug, nestedSlug, daySlug } from "./fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, FILE_RESOLUTION } from "../../scripts/installed-topic-writer.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { createPage, pageHistory } from "../../src/server/memory/pages.js";
import { acknowledgement, quoted, topic } from "../../scripts/lor-topic.js";
const exec = promisify(execFile), sourceUrl = process.env.LOR_TOPIC_SOURCE_URL!;
const launcher = path.resolve("scripts/lor-topic.mjs"), journal = path.resolve("scripts/lor-journal.mjs");
const original = "\uFEFF# Café 🙂\r\nUnchanged context stays private\nNo final newline";
const draft = "\uFEFF# Café 🙂\r\nUnchanged context stays private\nChanged \x1b[31m red \u202e text\n";
let db: postgres.Sql, f: Awaited<ReturnType<typeof fixture>>, home: string, config: string, installed: string;
const handles: Awaited<ReturnType<typeof Topic.open>>[] = [];
const file = (slug = topicSlug) => path.join(f.options.repository, "Wiki", slug + ".md");
const settings = () => ({ LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki", DATABASE_URL: sourceUrl });
const env = () => ({ ...process.env, HOME: home, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1" });
async function run(args: string[], extra: NodeJS.ProcessEnv = {}, entry = launcher) {
  try { const r = await exec(process.execPath, [entry, ...args], { env: { ...env(), ...extra }, cwd: f.root, maxBuffer: 2 * 1024 * 1024 });
    return { code: 0, out: r.stdout, err: r.stderr }; }
  catch (e) { const r = e as { code: number; stdout: string; stderr: string }; return { code: r.code, out: r.stdout, err: r.stderr }; }
}
const source = (args: string[]) => run(["--test-config", config, ...args]);
async function activate(extra = {}) {
  const opts = { ...f.options, ...extra }, plan = await Topic.inspect(opts);
  const writer = await Topic.activate(opts, plan.members, plan.pin, TOPIC_CONFIRMATION); handles.push(writer); return writer;
}
async function writer(extra = {}) { const w = await Topic.open({ ...f.options, ...extra }); handles.push(w); return w; }
async function editor(body: string, slug = topicSlug) { await writeFile(file(slug) + ".save", body); await rename(file(slug) + ".save", file(slug)); }
const importArgs = async (slug = topicSlug) => {
  const review = await Topic.reviewFile(f.options, slug);
  return ["import", slug, "--base", String(review.base), "--digest", review.digest, "--installation", review.installation, "--ack", acknowledgement(review)];
};
const command = (output: string) => output.trim().split("\n").at(-1)!;
async function evidence() {
  return { snapshot: await db.begin(tx => readSnapshot(tx)), files: await Topic.filesStatus(f.options),
    refs: await git(path.join(f.options.repository, ".git"), ["show-ref"]),
    index: await readFile(path.join(f.options.repository, ".git/index")),
    marker: await readFile(path.join(f.options.repository, ".git/lor-topic-writer.json")),
    control: await db`SELECT * FROM lor_topic_writer.control` };
}
beforeAll(async () => { db = await checkedDatabase(sourceUrl); });
beforeEach(async () => {
  await clean(db); f = await fixture(db, sourceUrl);
  await db`UPDATE public.page SET body = ${original} WHERE slug = ${topicSlug}`;
  await db`UPDATE public.page_version SET body = ${original} WHERE page_id = (SELECT id FROM page WHERE slug = ${topicSlug}) AND version = 4`;
  home = path.join(f.root, "home"); config = path.join(f.root, "test '$(touch topic-unexpected)'.json"); installed = path.join(f.root, "lor-topic");
  await mkdir(path.join(home, ".config/life-on-rails"), { recursive: true });
  await writeFile(config, JSON.stringify({ synthetic: true, ...settings() }));
  await writeFile(path.join(home, ".config/life-on-rails/env"), Object.entries(settings()).map(([k, v]) => `${k}='${v}'\n`).join("") + "UNRELATED_SECRET=never-print-this\n");
  await symlink(launcher, installed);
  await writeFile(path.join(f.options.repository, "unrelated.md"), "Staged fictional draft");
  await git(path.join(f.options.repository, ".git"), ["--work-tree=" + f.options.repository, "add", "unrelated.md"]);
  await writeFile(path.join(f.options.repository, "unrelated.md"), "Unstaged fictional draft");
});
afterEach(async () => { vi.restoreAllMocks(); for (const w of handles.splice(0)) await w.close(); await f?.close(); await clean(db); });
afterAll(async () => { await db?.end(); });

it("requires explicit settings and synthetic source guards without evaluating configuration", async () => {
  expect((await run(["--help"])).code).toBe(0); expect((await run(["status"])).code).toBe(1);
  expect((await source(["status"])).code).toBe(1);
  await activate();
  for (const extra of [{ synthetic: false }, { LOR_TOPIC_MODE: "off" }, { DATABASE_URL: "postgres:///production?host=/tmp/socket" }]) {
    await writeFile(config, JSON.stringify({ synthetic: true, ...settings(), ...extra }));
    expect((await source(["status"])).code).toBe(1);
  }
  await writeFile(config, JSON.stringify({ synthetic: true, ...settings() }));
  expect((await run(["--test-config", config, "status"], { LOR_TEST_SKIP_BOOT: "0" })).code).toBe(1);
  expect((await run(["status"], { LOR_TOPIC_MODE: "" }, installed)).err).toContain("disabled");
  const normal = path.join(home, ".config/life-on-rails/env");
  await writeFile(normal, `LOR_TOPIC_MODE=$(touch '${f.root}/executed')\n`);
  expect((await run(["status"], { LOR_ENV_FILE: normal }, installed)).err).toContain("disabled");
  await expect(readFile(path.join(f.root, "executed"))).rejects.toThrow();
});

it("reviews only selected body changes with terminal-safe exact newline bytes and leaves state alone", async () => {
  await activate(); await editor(draft); await editor("OTHER PRIVATE DRAFT", nestedSlug);
  const before = await evidence(), list = await source(["status"]), review = await source(["review", topicSlug]);
  expect(list.code, list.err).toBe(0); expect(review.code, review.err).toBe(0);
  expect(list.out).toContain(`${topicSlug}\tbase=4\tdraft\tunclaimed`);
  for (const out of [list.out, review.out, list.err, review.err]) {
    expect(out).not.toMatch(/OTHER PRIVATE|never-print-this|Unchanged context/);
    expect(out).not.toContain(f.options.repository); expect(out).not.toMatch(/[\x1b\r\u202e\ufeff]/);
  }
  expect(list.out).not.toMatch(/Café|Changed|Wiki\/|SHA256/);
  expect(review.out).toContain('- "No final newline"'); expect(review.out).toContain('\\u001b[31m'); expect(review.out).toContain('\\u202e');
  expect(review.out).toContain(`--digest ${fileDigest(draft)}`);
  const escaped = "\u{e0001}\u0085\u2028\u2029\u200b\ufeff";
  expect(JSON.parse(quoted(escaped))).toBe(escaped); expect(quoted(escaped)).not.toContain("\u{e0001}");
  expect(await evidence()).toEqual(before);
  await editor(original.replaceAll("\r\n", "\n"));
  const newline = await source(["review", topicSlug]); expect(newline.out).toContain('Café 🙂\\r\\n'); expect(newline.out).toContain('Café 🙂\\n');
  await editor(""); const empty = await source(["review", topicSlug]); expect(empty.out).not.toMatch(/^\+ /m);
  expect((await exec("/bin/sh", ["-c", command(empty.out)], { cwd: f.root, env: env() })).stdout).toContain("version=5 imported");
  expect(await readFile(file(), "utf8")).toBe("");
});

it("runs the installed copyable acknowledgement from an unrelated cwd with minimal environment", async () => {
  await activate(); await editor(draft);
  const minimal = { HOME: home, PATH: [f.root, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter) };
  const invoke = (args: string[]) => exec(installed, args, { env: minimal, cwd: home });
  expect((await invoke(["status"])).stdout).toContain(topicSlug);
  const reviewed = (await invoke(["review", topicSlug])).stdout;
  expect(reviewed).toContain("'lor-topic' import");
  expect((await exec("/bin/sh", ["-c", command(reviewed)], { cwd: home, env: minimal })).stdout).toContain("version=5 imported");
  expect((await invoke(["status"])).stdout).toContain(`${topicSlug}\tbase=5\tclean`);
  // A typo must never redirect a command to ambient settings for another vault.
  const wrongFile = await run(["status"], { ...settings(), LOR_ENV_FILE: path.join(home, "missing") }, installed);
  expect(wrongFile.code).toBe(1); expect(wrongFile.out).toBe(""); expect(wrongFile.err).not.toContain(home);
  // Environment-only explicit settings work with an empty private HOME too.
  await rm(path.join(home, ".config/life-on-rails/env"));
  expect((await exec(installed, ["status"], { env: { ...minimal, ...settings() }, cwd: home })).stdout).toContain(topicSlug);
});

it("retries a lost reply in a new process without a second version or changes to journal/index/other drafts", async () => {
  await activate(); await editor(draft); await editor("Other topic draft", nestedSlug);
  await f.dated.beginSession(daySlug, 4, "shared-session-id");
  const day = path.join(f.options.repository, "Journal", daySlug + ".md"); await writeFile(day, "Unimported journal draft");
  const beforeIndex = await readFile(path.join(f.options.repository, ".git/index"));
  const datedRef = await git(path.join(f.options.repository, ".git"), ["rev-parse", "refs/lor/dated-pages"]);
  const args = await importArgs(), child = spawn(process.execPath, [launcher, "--test-config", config, ...args], { env: env(), cwd: home, stdio: "ignore" });
  expect((await once(child, "close"))[0]).toBe(0); // Deliberately discard the successful reply.
  const beforeRetry = await evidence(), retry = await source(args);
  expect(retry.code, retry.err).toBe(0); expect(retry.out).toContain("already-published"); expect(await evidence()).toEqual(beforeRetry);
  expect(await pageHistory(db, topicSlug)).toHaveLength(3);
  expect((await pageHistory(db, topicSlug))[0]).toMatchObject({ via: "file", note: "file-edit", source_ref: "topic:" + args.at(-1) });
  expect(await readFile(day, "utf8")).toBe("Unimported journal draft");
  expect(await readFile(file(nestedSlug), "utf8")).toBe("Other topic draft");
  expect(await readFile(path.join(f.options.repository, ".git/index"))).toEqual(beforeIndex);
  expect(await git(path.join(f.options.repository, ".git"), ["rev-parse", "refs/lor/dated-pages"])).toEqual(datedRef);
  await expect(readFile(path.join(f.root, "topic-unexpected"))).rejects.toThrow();
});

it("binds the acknowledgement to slug, installation, base and digest, including identical nested bodies", async () => {
  await activate(); await editor(draft); await editor(draft, nestedSlug);
  const args = await importArgs(), before = await evidence();
  for (const [index, value] of [[1, nestedSlug], [3, "3"], [5, fileDigest(original)], [7, "00000000-0000-4000-8000-000000000000"]] as const) {
    const altered = [...args]; altered[index] = value;
    expect((await source(altered)).err).toContain("acknowledgement differs");
  }
  const alien = { installation: "00000000-0000-4000-8000-000000000000", slug: topicSlug, base: 4, digest: fileDigest(draft) };
  const changed = [...args]; changed[7] = alien.installation; changed[9] = acknowledgement(alien);
  expect((await source(changed)).err).toContain("another installation"); expect(await evidence()).toEqual(before);
  expect((await source(await importArgs(nestedSlug))).out).toContain("imported");
  expect((await source(args)).out).toContain("imported");
});

it("refuses later file edits and rechecks bytes through the writer after observation", async () => {
  await activate(); await editor(draft); const args = await importArgs();
  await editor(draft + "Later edit"); const before = await evidence();
  expect((await source(args)).err).toContain("saved file changed"); expect(await evidence()).toEqual(before);
  await editor(draft);
  const actual = Topic.importReviewed;
  vi.spyOn(Topic, "importReviewed").mockImplementationOnce(async (...input) => { await editor(draft + "Racing edit"); return actual(...input); });
  await expect(topic(args, settings(), ["lor-topic"], true)).rejects.toThrow("saved file changed");
  expect(await readFile(file(), "utf8")).toBe(draft + "Racing edit"); expect(await pageHistory(db, topicSlug)).toHaveLength(2);
});

it("preserves both clients' variants after an app wins the base and permits deliberate comparison/import", async () => {
  const w = await activate(); await editor(draft); const args = await importArgs();
  await expect(w.update({ slug: topicSlug, base: 4, body: "Browser draft", ...agent }, "competing-app")).rejects.toMatchObject({ code: "file-draft" });
  expect(await readFile(file(), "utf8")).toBe(draft);
  // Preserve the disk variant, then let the app publish against its current base.
  await writeFile(path.join(f.root, "disk-variant.md"), draft); await editor(original);
  await w.update({ slug: topicSlug, base: 4, body: "Browser draft", ...agent }, "competing-app"); await editor(draft);
  expect((await source(args)).err).toContain("stale-base");
  expect(await readFile(file(), "utf8")).toBe(draft);
  expect((await db`SELECT body FROM page WHERE slug = ${topicSlug}`)[0]!.body).toBe("Browser draft");
  const reviewed = await source(["review", topicSlug]); expect(reviewed.out).toContain('- "Browser draft"');
  expect((await exec("/bin/sh", ["-c", command(reviewed.out)], { env: env(), cwd: home })).stdout).toContain("version=6 imported");
  const history = await pageHistory(db, topicSlug); expect(history).toHaveLength(4);
  expect(await readFile(path.join(f.root, "disk-variant.md"), "utf8")).toBe(draft);
});

it("keeps sessions and journal commands independent, resumes ownership and releases only clean files", async () => {
  const w = await activate(), claim = ["claim", nestedSlug, "--base", "4", "--session", "shared-session-id"];
  expect((await source(claim)).code).toBe(0); const before = await evidence();
  expect((await source(claim)).code).toBe(0); expect(await evidence()).toEqual(before);
  expect((await source(["claim", nestedSlug, "--base", "4", "--session", "another-owner"])).code).toBe(1);
  expect(await evidence()).toEqual(before);
  await f.dated.beginSession(daySlug, 4, "shared-session-id");
  await expect(w.update({ slug: nestedSlug, base: 4, body: "Browser draft", ...agent }, "owned-app")).rejects.toMatchObject({ code: "file-session" });
  await editor("Owned nested draft\r\n", nestedSlug);
  expect((await source(["release", nestedSlug, "--session", "shared-session-id"])).code).toBe(1);
  expect((await source(await importArgs(nestedSlug))).out).toContain("imported");
  expect((await f.dated.status()).sessions).toHaveLength(1);
  expect((await source(["claim", nestedSlug, "--base", "5", "--session", "clean-session"])).code).toBe(0);
  expect((await source(["release", nestedSlug, "--session", "wrong-session"])).code).toBe(1);
  expect((await source(["release", nestedSlug, "--session", "clean-session"])).code).toBe(0);
  // The original journal launcher still uses only its dated settings/state.
  const journalConfig = path.join(f.root, "journal.json");
  await writeFile(journalConfig, JSON.stringify({ synthetic: true, LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal", DATABASE_URL: sourceUrl }));
  expect((await run(["--test-config", journalConfig, "release", daySlug, "--session", "shared-session-id"], {}, journal)).code).toBe(0);
  expect((await run(["--test-config", journalConfig, "status"], {}, journal)).out).toContain(daySlug);
  await createPage(db, { slug: "topics/new-sql", title: "Fictional new SQL topic", body: "SQL owns this", ...agent });
  expect((await source(["review", "topics/new-sql"])).err).toContain("not enrolled");
  await expect(readFile(file("topics/new-sql"))).rejects.toThrow();
});

it("refuses absent, invalid, unsafe and unowned files and malformed flags without importing", async () => {
  await activate(); await editor(draft); const args = await importArgs();
  await rm(file()); expect((await source(["review", topicSlug])).out).toContain("No import command"); expect((await source(args)).code).toBe(1);
  await writeFile(file(), Buffer.from([0xff])); expect((await source(["review", topicSlug])).out).toContain("invalid-utf8"); expect((await source(args)).code).toBe(1);
  const outside = path.join(f.root, "outside.md"); await writeFile(outside, "Outside fictional body");
  for (const make of [symlink, link]) {
    await rm(file()); await make(outside, file()); const refused = await source(["review", topicSlug]); expect(refused.code).toBe(1); expect(refused.err).not.toContain(f.root);
  }
  await rm(file()); await editor(original);
  await writeFile(file("topics/not-enrolled"), "Unenrolled private body");
  expect((await source(["status"])).out).toContain("Unenrolled files: 1");
  expect((await source(["review", "topics/not-enrolled"])).err).toContain("not enrolled");
  for (const malformed of [["status", "extra"], ["review", "topics/../airship"], ["review", "days/2026-12-01"],
    [...args, "--adapter", "/ignored"], ["import", topicSlug, "--base", "1e0"], ["claim", topicSlug, "--base", "4", "--session", "bad\x1b"]]) {
    const r = await source(malformed); expect(r.code).toBe(1); expect(r.err).not.toMatch(/[\x1b\r]|Outside fictional/);
  }
  expect(await pageHistory(db, topicSlug)).toHaveLength(2);
});

it("refuses missing guards and reversed installations", async () => {
  const w = await activate(), args = await importArgs();
  await db`ALTER TABLE public.page_version DISABLE TRIGGER lor_topic_guard`;
  expect((await source(["status"])).code).toBe(1); expect((await source(["review", topicSlug])).code).toBe(1);
  await db`ALTER TABLE public.page_version ENABLE TRIGGER lor_topic_guard`;
  await w.reverse(); const before = await evidence();
  for (const input of [["status"], ["review", topicSlug], args]) expect((await source(input)).err).toContain("inactive or reversed");
  expect(await evidence()).toEqual(before);
});

it("retains ambiguous racing drafts until explicit operator recovery from another cwd", async () => {
  await activate();
  const w = await writer({ fileBoundary: async (point: string) => { if (point === "before-displace") await editor("Racing saved variant\r\n"); } });
  await expect(w.update({ slug: topicSlug, base: 4, body: "Published app target", ...agent }, "pending-app")).rejects.toMatchObject({ code: "publication-pending" });
  const before = await evidence();
  expect(before.files.recovery.map(r => r.body)).toContain("Racing saved variant\r\n");
  for (const args of [["status"], ["review", topicSlug], ["claim", topicSlug, "--base", "4", "--session", "no-owner"]]) {
    const r = await source(args); expect(r.code).toBe(1); expect(r.err).toContain("pending");
  }
  expect(await evidence()).toEqual(before);
  const operator = path.resolve("scripts/topic-pages.ts"), observed = before.files;
  const common = ["--database-url", sourceUrl, "--repository", f.options.repository, "--prefix", "Wiki"];
  const loader = path.resolve("node_modules/tsx/dist/loader.mjs");
  const operate = (args: string[]) => exec(process.execPath, ["--import", loader, operator, ...args, ...common], { env: env(), cwd: home });
  await operate(["resolve-files", "--installation", observed.installation, "--observed", observed.observed, "--confirmation", FILE_RESOLUTION]);
  await operate(["reconcile"]);
  expect(await readFile(file(), "utf8")).toBe("Published app target");
  expect((await Topic.filesStatus(f.options)).recovery.map(r => r.body)).toContain("Racing saved variant\r\n");
  await editor("Racing saved variant\r\n"); const reviewed = await source(["review", topicSlug]);
  expect((await exec("/bin/sh", ["-c", command(reviewed.out)], { env: env(), cwd: home })).stdout).toContain("version=6 imported");
  expect(await readFile(file(), "utf8")).toBe("Racing saved variant\r\n");
});

it("records a clean acknowledgement too so its exact repeat cannot import the next edit", async () => {
  await activate(); const args = await importArgs();
  expect((await source(args)).out).toContain("unchanged");
  expect((await source(args)).out).toContain("already-published");
  await editor(draft); expect((await source(args)).err).toContain("saved file changed");
  expect(await pageHistory(db, topicSlug)).toHaveLength(2);
});

it.each(["after-journal", "after-ref", "after-files", "after-projection"])("refuses every author command when publication stopped %s", async boundary => {
  await activate(); const args = await importArgs();
  const interrupted = await writer({ boundary: async (point: string) => { if (point === boundary) throw Error("Fictional interruption"); } });
  await expect(interrupted.update({ slug: topicSlug, base: 4, body: "Pending app publication", ...agent }, "interrupted-app")).rejects.toMatchObject({ code: "publication-pending" });
  // The installed observation API may resume durable ref metadata, but never completes files.
  const before = await evidence();
  const advanced = boundary === "after-files" || boundary === "after-projection";
  if (advanced) {
    expect(before.files.revision).toBe(before.files.state!.revision);
    expect(before.control[0]!.projected).not.toBe(before.files.revision);
  }
  for (const input of [["status"], ["review", topicSlug], args,
    ["claim", topicSlug, "--base", advanced ? "5" : "4", "--session", "pending-owner"],
    ["release", topicSlug, "--session", "pending-owner"]]) {
    const result = await source(input); expect(result.code).toBe(1); expect(result.err).toContain("pending");
  }
  expect(await evidence()).toEqual(before);
  expect(await readFile(file(), "utf8")).toBe(advanced ? "Pending app publication" : original);
  if (advanced) {
    await rm(file());
    const missing = await source(["review", topicSlug]);
    expect(missing.code).toBe(1); expect(missing.err).toContain("pending"); expect(missing.out).toBe("");
    await writeFile(file(), Buffer.from([0xff]));
    const invalid = await source(["review", topicSlug]);
    expect(invalid.code).toBe(1); expect(invalid.err).toContain("pending"); expect(invalid.out).toBe("");
    expect(await readFile(file())).toEqual(Buffer.from([0xff]));
  }
});
