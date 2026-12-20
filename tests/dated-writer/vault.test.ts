import { execFile, fork } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile, rename, link, symlink, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import postgres from "postgres";
import { beforeAll, beforeEach, afterEach, afterAll, it, expect } from "vitest";
import { DatedWriter, prepareDatedRepository, DATED_CONFIRMATION, type DatedOptions } from "../../scripts/dated-writer.js";
import { createDatedFiles, datedFileStatus, FILE_RESOLUTION } from "../../scripts/dated-files.js";
import { backupDatedVault, resolveDatedFiles } from "../../scripts/dated-backup.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { archiveGit as git, localDatabase, checkConnection, readSnapshot } from "../../scripts/page-archive.js";
import { createPage, updatePage, pageHistory } from "../../src/server/memory/pages.js";
import { datedPages } from "../../scripts/dated-pages.js";
const exec = promisify(execFile);
const sourceUrl = process.env.LOR_DATED_SOURCE_URL!, targetUrl = process.env.LOR_DATED_TARGET_URL!, backupUrl = process.env.LOR_DATED_BACKUP_URL!;
let db: postgres.Sql, target: postgres.Sql, backup: postgres.Sql, temp: string, repository: string;
let handles: DatedWriter[] = [];
const workers: ReturnType<typeof fork>[] = [];
const slug = "days/2026-12-01", week = "weeks/2026-w53", original = "\uFEFF# Fictional day\r\nSee [[briefs/2026-12-01]] and [[weeks/2026-w53]].";
const agent = { via: "agent" as const, sourceRef: "fictional" };
const options = (extra: Partial<DatedOptions> = {}): DatedOptions => ({ databaseUrl: sourceUrl, repository, prefix: "Journal", files: createDatedFiles({ repository, prefix: "Journal" }), ...extra });
const file = (s = slug) => path.join(repository, "Journal", s + ".md");
const snap = (sql: postgres.Sql) => sql.begin(tx => readSnapshot(tx));
async function bodies() { const s = await snap(db); return s.versions.filter(v => v.page_id === s.pages.find(p => p.slug === slug)!.id).map(v => v.body); }
async function clean(sql: postgres.Sql) {
  await sql`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`; await sql`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await sql`TRUNCATE public.page, public.page_version`;
}
async function track(p: Promise<DatedWriter>) { const w = await p; handles.push(w); return w; }
async function activate(extra: Partial<DatedOptions> = {}) {
  const opts = options(extra), plan = await DatedWriter.inspect(opts); return track(DatedWriter.activate(opts, plan.members, plan.pin, DATED_CONFIRMATION));
}
async function editor(body: string, s = slug) { const next = file(s) + ".editor-temp"; await writeFile(next, body); await rename(next, file(s)); }
async function killAt(point: string, race = false, recover = false) {
  const worker = fork(path.resolve("tests/dated-writer/vault-worker.ts"), [], { execArgv: ["--import", import.meta.resolve("tsx")],
    env: { ...process.env, LOR_DATED_REPOSITORY: repository, LOR_DATED_POINT: point, LOR_DATED_RACE: race ? "1" : "0", LOR_DATED_RECOVER: recover ? "1" : "0" }, stdio: ["ignore", "pipe", "pipe", "ipc"] });
  workers.push(worker); let diagnostic = ""; worker.stderr!.on("data", b => { diagnostic += b; });
  await new Promise<void>((resolve, reject) => { worker.once("message", () => resolve()); worker.once("error", reject); worker.once("exit", () => reject(new Error(diagnostic || "worker missed boundary"))); });
  const exited = once(worker, "exit"); worker.kill("SIGKILL"); await exited;
}
beforeAll(async () => {
  const urls = [sourceUrl, targetUrl, backupUrl];
  if (new Set(urls).size !== 3 || process.env.DATABASE_URL !== sourceUrl || process.env.LOR_TEST_DATABASE_URL !== sourceUrl ||
    process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1") throw new Error("three explicit disposable databases and disabled jobs required");
  const connections = [];
  for (const url of urls) { const cfg = localDatabase(url); if (!cfg.database.endsWith("_test")) throw new Error("test databases only");
    const sql = postgres({ ...cfg, max: 1, onnotice: () => {} }); await sql.begin(tx => checkConnection(tx, cfg)); connections.push(sql); }
  [db, target, backup] = connections as [postgres.Sql, postgres.Sql, postgres.Sql];
});
beforeEach(async () => {
  await clean(db); await clean(target); await clean(backup);
  temp = await mkdtemp(path.join(tmpdir(), "lor-fictional-vault-")); repository = path.join(temp, "vault"); await mkdir(repository);
  await git(null, ["init", "--template=", "--initial-branch=editor", repository]);
  await prepareDatedRepository(repository, "Journal", DATED_CONFIRMATION);
  await createPage(db, { slug, title: "Fictional day", body: original, ...agent });
  await createPage(db, { slug: week, title: "Fictional week", body: "Fictional week.\n", ...agent });
  await createPage(db, { slug: "briefs/2026-12-01", title: "Brief", body: "Keep [[days/2026-12-01]] here.", ...agent });
  await createPage(db, { slug: "notes/control", title: "Unrelated", body: "Unrelated database record.", ...agent });
});
afterEach(async () => {
  for (const w of workers.splice(0)) if (w.exitCode === null && w.signalCode === null) { const exited = once(w, "exit"); w.kill("SIGKILL"); await exited; }
  for (const w of handles.splice(0)) await w.close();
  await clean(db); await clean(target); await clean(backup); await rm(temp, { force: true, recursive: true });
});
afterAll(async () => { await db?.end(); await target?.end(); await backup?.end(); });

it("materializes exact bytes while preserving unrelated paths, staged/unstaged edits and every other ref", async () => {
  const repo = path.join(repository, ".git"); await writeFile(path.join(repository, "draft.md"), "Staged fictional draft");
  await git(repo, ["--work-tree=" + repository, "add", "draft.md"]);
  const tree = (await git(repo, ["write-tree"])).toString().trim(), head = (await git(repo, ["commit-tree", tree], "Fictional vault base\n")).toString().trim();
  await git(repo, ["update-ref", "refs/heads/editor", head]); await git(repo, ["update-ref", "refs/lor/capture", head]);
  await git(repo, ["update-ref", "refs/lor/topic-pages", head]);
  await writeFile(path.join(repository, "draft.md"), "Unstaged fictional draft");
  const index = await readFile(path.join(repo, "index")), refs = (await git(repo, ["show-ref"])).toString();
  await mkdir(path.dirname(file()), { recursive: true }); await writeFile(file(), original);
  const w = await activate(); expect(await readFile(file(), "utf8")).toBe(original);
  await w.update({ slug, base: 1, body: "Later app edit.", ...agent }, "app-later");
  expect(await readFile(file(), "utf8")).toBe("Later app edit.");
  expect(await readFile(path.join(repo, "index"))).toEqual(index);
  expect((await git(repo, ["show-ref"])).toString().split("\n").filter(l => !l.endsWith(" refs/lor/dated-pages")).join("\n")).toBe(refs);
  expect((await git(repo, ["symbolic-ref", "HEAD"])).toString().trim()).toBe("refs/heads/editor");
  expect(await readFile(path.join(repository, "draft.md"), "utf8")).toBe("Unstaged fictional draft");
});

it("refuses traversal, unrelated destinations, symlinks and hardlinks without touching their bytes", async () => {
  expect(() => createDatedFiles({ repository, prefix: "../escape" })).toThrow();
  await mkdir(path.dirname(file()), { recursive: true }); const outside = path.join(temp, "outside.md"); await writeFile(outside, original);
  await symlink(outside, file()); await expect(DatedWriter.inspect(options())).rejects.toThrow(); await rm(file());
  await link(outside, file()); await expect(DatedWriter.inspect(options())).rejects.toThrow("single-link"); await rm(file());
  await writeFile(file(), "Unrelated destination"); await expect(DatedWriter.inspect(options())).rejects.toThrow("draft");
  expect(await readFile(outside, "utf8")).toBe(original); await rm(file());
  await rm(path.dirname(file()), { recursive: true }); await symlink(temp, path.dirname(file())); await expect(DatedWriter.inspect(options())).rejects.toThrow();
});

it("owns one note across restart, accepts editor renames and imports a new retained file version", async () => {
  let w = await activate(); await w.beginSession(slug, 1, "editor-session");
  await editor(original); const noOp = await w.importFile(slug, 1, original, fileDigest(original), "clean-import"); expect(noOp.changed).toBe(false);
  expect(await pageHistory(db, slug)).toHaveLength(1);
  await w.beginSession(slug, 1, "second-session"); await editor("Saved editor draft."); await w.close(); handles = handles.filter(h => h !== w);
  w = await track(DatedWriter.open(options()));
  expect((await w.status()).sessions).toHaveLength(1);
  await expect(w.update({ slug, base: 1, body: "App draft", ...agent }, "blocked")).rejects.toMatchObject({ code: "file-session" });
  await w.update({ slug: week, base: 1, body: "Other note remains writable.", ...agent }, "other");
  await expect(w.importFile(slug, 2, "Saved editor draft.", fileDigest("Saved editor draft."), "stale")).rejects.toMatchObject({ code: "stale-base" });
  await expect(w.importFile(slug, 1, "Saved editor draft.", fileDigest("Old observed bytes"), "changed")).rejects.toMatchObject({ code: "file-draft-changed" });
  await w.importFile(slug, 1, "Saved editor draft.", fileDigest("Saved editor draft."), "file-operation");
  expect((await w.status()).sessions).toHaveLength(0);
  expect((await pageHistory(db, slug))[0]).toMatchObject({ version: 2, via: "file", source_ref: "file-operation", note: "file-edit" });
  await w.update({ slug, base: 2, body: "Later app edit.", ...agent }, "later-app"); expect(await readFile(file(), "utf8")).toBe("Later app edit.");
  await w.beginSession(slug, 3, "clean-release"); await w.endSession(slug, "clean-release"); expect(await pageHistory(db, slug)).toHaveLength(3);
});

it("shows unowned drafts and missing files, refuses new external dates, and never amends a UI version", async () => {
  const w = await activate(); await w.update({ slug, base: 1, body: "UI edit.", via: "ui" }, "ui");
  await editor("Unowned editor rename.\r\n");
  await expect(w.update({ slug, base: 2, body: "Blocked app", ...agent }, "blocked")).rejects.toMatchObject({ code: "file-draft" });
  await writeFile(path.join(repository, "Journal/unrelated.bin"), Buffer.from([0xff, 0x00]));
  await writeFile(path.join(repository, "Journal/days/2026-12-02.md"), "An unclaimed day.");
  const status = await datedFileStatus(options()), note = status.notes.find(n => n.slug === slug)!;
  expect(status.untracked).toMatchObject([{ file: "Journal/days/2026-12-02.md" }]);
  expect(note).toMatchObject({ status: "draft", version: 2, published: "UI edit.", draft: "Unowned editor rename.\r\n" });
  const flags = ["--repository", repository, "--prefix", "Journal", "--database-url", sourceUrl, "--adapter", path.resolve("scripts/dated-files.ts")];
  const result = await datedPages(["import", ...flags, "--slug", slug, "--version", "2", "--file", file(), "--digest", note.digest!, "--operation-id", "unowned-import"]);
  expect(result).toMatchObject({ changed: true }); expect(await pageHistory(db, slug)).toHaveLength(3);
  expect((await pageHistory(db, slug))[0]).toMatchObject({ via: "file", note: "file-edit", version: 3 });
  await rm(file()); await expect(w.update({ slug, base: 3, body: "Cannot recreate missing draft", ...agent }, "missing")).rejects.toMatchObject({ code: "file-draft" });
  expect((await datedFileStatus(options())).notes.find(n => n.slug === slug)!.status).toBe("missing");
  await writeFile(file(), "Unowned editor rename.\r\n");
  const external = "days/2027-01-01"; await writeFile(file(external), "Keep new external original");
  await expect(w.create({ slug: external, title: "New", body: "App", ...agent }, "new")).rejects.toMatchObject({ code: "file-draft" });
  await expect(w.importFile(external, 1, "Keep new external original", fileDigest("Keep new external original"), "new-import")).rejects.toThrow("not enrolled");
  expect(await readFile(file(external), "utf8")).toBe("Keep new external original");
});

it.each(["after-prepare", "after-displace", "after-link", "after-unlink", "after-file-state", "after-ref", "after-files", "after-commit"])("recovers a killed process at %s with a dirty index", async point => {
  await activate(); await writeFile(path.join(repository, "dirty.md"), "Staged draft");
  await git(path.join(repository, ".git"), ["--work-tree=" + repository, "add", "dirty.md"]);
  const index = await readFile(path.join(repository, ".git/index")); await writeFile(path.join(repository, "dirty.md"), "Unstaged draft");
  await killAt(point);
  const reopened = await track(DatedWriter.open(options())); expect(await readFile(file(), "utf8")).toBe("App publication after interruption.");
  await expect(reopened.update({ slug, base: 1, body: "App publication after interruption.", ...agent }, "interrupted-app")).rejects.toMatchObject({ code: "already-published" });
  expect(await pageHistory(db, slug)).toHaveLength(2); expect(await readFile(path.join(repository, ".git/index"))).toEqual(index);
  expect(await readFile(path.join(repository, "dirty.md"), "utf8")).toBe("Unstaged draft");
});

it.each([
  ["after-link", "rename"], ["after-link", "in-place"],
  ["after-unlink", "rename"], ["after-unlink", "in-place"],
])("resolves an editor %s save by %s without losing either original", async (point, save) => {
  let armed = false, raced = false;
  const draft = "Late editor draft.\r\n", body = "Published app original.";
  const files = createDatedFiles({ repository, prefix: "Journal" }, async p => {
    if (armed && !raced && p === point) { raced = true; if (save === "rename") await editor(draft); else await writeFile(file(), draft); }
  });
  const w = await activate({ files }); armed = true;
  await expect(w.update({ slug, base: 1, body, ...agent }, "late-race")).rejects.toMatchObject({ code: "publication-pending" });
  expect(raced).toBe(true);
  const status = await datedFileStatus(options());
  expect(status.notes.find(n => n.slug === slug)).toMatchObject({ published: body, draft });
  expect(await pageHistory(db, slug)).toHaveLength(1);
  await resolveDatedFiles(options(), status.observed, FILE_RESOLUTION);
  await track(DatedWriter.open(options()));
  expect(await readFile(file(), "utf8")).toBe(body);
  const recovered = await datedFileStatus(options());
  expect(recovered.state?.pending).toBeUndefined();
  expect(recovered.recovery.map(r => r.body)).toContain(draft);
  expect(await pageHistory(db, slug)).toHaveLength(2);
  // Choosing the saved editor draft is a new retained version against the published base.
  await editor(draft);
  const reopened = await track(DatedWriter.open(options()));
  await reopened.importFile(slug, 2, draft, fileDigest(draft), "late-race-import");
  expect(await bodies()).toEqual([original, body, draft]);
});

it.each(["after-prepare", "before-displace"])("explicitly resolves a destination removed at %s", async point => {
  let armed = false, removed = false;
  const files = createDatedFiles({ repository, prefix: "Journal" }, async p => {
    if (armed && !removed && p === point) { removed = true; await rm(file()); }
  });
  const w = await activate({ files }); armed = true;
  await expect(w.update({ slug, base: 1, body: "Publication with a missing destination.", ...agent }, "missing-race")).rejects.toMatchObject({ code: "publication-pending" });
  await expect(DatedWriter.open(options())).rejects.toThrow("missing");
  const status = await datedFileStatus(options());
  expect(status.notes.find(n => n.slug === slug)?.status).toBe("missing");
  await resolveDatedFiles(options(), status.observed, FILE_RESOLUTION);
  await track(DatedWriter.open(options()));
  expect(await readFile(file(), "utf8")).toBe("Publication with a missing destination.");
  expect(await bodies()).toEqual([original, "Publication with a missing destination."]);
});

it("retains an altered candidate and refuses a new draft after resolution", async () => {
  await activate(); await killAt("after-link");
  await writeFile(file(), "First in-place editor draft.");
  const first = await datedFileStatus(options());
  await resolveDatedFiles(options(), first.observed, FILE_RESOLUTION);
  await editor("Second editor rename draft.");
  await expect(DatedWriter.open(options())).rejects.toThrow("conflicts");
  const second = await datedFileStatus(options());
  expect(second.recovery.map(r => r.body)).toEqual(expect.arrayContaining(["First in-place editor draft.", "Second editor rename draft."]));
  await expect(resolveDatedFiles(options(), first.observed, FILE_RESOLUTION)).rejects.toThrow("changed");
  await resolveDatedFiles(options(), second.observed, FILE_RESOLUTION);
  await track(DatedWriter.open(options()));
  expect(await readFile(file(), "utf8")).toBe("App publication after interruption.");
  expect((await datedFileStatus(options())).recovery.map(r => r.body)).toEqual(expect.arrayContaining(["First in-place editor draft.", "Second editor rename draft."]));
});

it.each(["after-link", "after-unlink"])("recovers a crash while re-staging the candidate lost or changed at %s", async point => {
  await activate(); await killAt(point); await writeFile(file(), "Saved after process loss.");
  const before = await datedFileStatus(options());
  await resolveDatedFiles(options(), before.observed, FILE_RESOLUTION);
  await killAt("after-restage", false, true);
  const pending = await datedFileStatus(options());
  expect(pending.state?.pending?.next).not.toBe(before.state?.pending?.next);
  expect(pending.recovery.map(r => r.body)).toContain("Saved after process loss.");
  await track(DatedWriter.open(options()));
  expect(await readFile(file(), "utf8")).toBe("App publication after interruption.");
  expect((await datedFileStatus(options())).recovery.map(r => r.body)).toContain("Saved after process loss.");
});

it.each(["third-link", "unrelated-visible", "unrelated-candidate", "visible-symlink", "candidate-symlink"])("refuses %s in the pending pair during status, backup and recovery", async kind => {
  await activate(); await killAt("after-link");
  const pending = JSON.parse(await readFile(path.join(repository, ".git/lor-dated-files/state.json"), "utf8")).pending;
  const next = path.join(repository, ".git/lor-dated-files", pending.next + ".next"), outside = path.join(temp, "outside.md");
  if (kind === "third-link") await link(file(), outside);
  else {
    await writeFile(outside, "Unrelated fictional draft.");
    const changed = kind.includes("candidate") ? next : file(); await rm(changed);
    if (kind.endsWith("symlink")) await symlink(outside, changed); else await link(outside, changed);
  }
  const bytes = await readFile(outside);
  await expect(datedFileStatus(options())).rejects.toThrow();
  await expect(backupDatedVault(options(), path.join(temp, "refused-backup"))).rejects.toThrow();
  await expect(DatedWriter.open(options())).rejects.toThrow();
  expect(await readFile(outside)).toEqual(bytes);
});

it.each(["before-displace", "before-link"])("retains both drafts when an editor rename races %s", async point => {
  let armed = false, raced = false;
  const files = createDatedFiles({ repository, prefix: "Journal" }, async p => { if (armed && !raced && p === point) { raced = true; await editor("Raced editor original."); } });
  const w = await activate({ files }); armed = true;
  await expect(w.update({ slug, base: 1, body: "Published app original.", ...agent }, "raced-app")).rejects.toMatchObject({ code: "publication-pending" });
  const status = await datedFileStatus(options());
  expect([...status.recovery.map(r => r.body), ...status.notes.map(n => n.draft)]).toContain("Raced editor original.");
  expect(status.notes.find(n => n.slug === slug)!.published).toBe("Published app original.");
  await expect(DatedWriter.open(options())).rejects.toThrow();
  const observed = await datedFileStatus(options());
  await expect(resolveDatedFiles(options(), "0".repeat(64), FILE_RESOLUTION)).rejects.toThrow("changed");
  const approval = await datedPages(["resolve-files", "--repository", repository, "--prefix", "Journal",
    "--database-url", sourceUrl, "--adapter", path.resolve("scripts/dated-files.ts"),
    "--observed", observed.observed, "--confirmation", FILE_RESOLUTION]);
  expect(approval).toBeUndefined();
  expect((await datedFileStatus(options())).state?.pending?.slug).toBe(slug);
  expect(await pageHistory(db, slug)).toHaveLength(1);
  await track(DatedWriter.open(options())); expect(await readFile(file(), "utf8")).toBe("Published app original.");
  expect((await datedFileStatus(options())).recovery.map(r => r.body)).toContain("Raced editor original.");
});

it("refuses a moved directory at the mutation boundary without writing its replacement", async () => {
  let armed = false, moved = false;
  const files = createDatedFiles({ repository, prefix: "Journal" }, async p => {
    if (armed && !moved && p === "after-displace") { moved = true; await rename(path.dirname(file()), path.join(repository, "Journal/moved-days")); await mkdir(path.dirname(file())); }
  });
  const w = await activate({ files }); armed = true;
  await expect(w.update({ slug, base: 1, body: "App edit", ...agent }, "moved")).rejects.toMatchObject({ code: "publication-pending" });
  await expect(readFile(file())).rejects.toMatchObject({ code: "ENOENT" });
  expect((await datedFileStatus(options())).recovery.map(r => r.body)).toContain(original);
});

it.each(["after-displace", "after-link"])("restores a private backup killed at %s, with files, SQL and pinned Git in isolation, then reverses", async point => {
  const w = await activate(), baseline = (await w.status()).baseline!;
  await w.update({ slug: week, base: 1, body: "Later app week.", ...agent }, "later-week");
  await w.beginSession(week, 2, "backup-session"); await editor("Saved owned week draft.", week);
  await killAt(point, point === "after-displace");
  const stateFile = path.join(repository, ".git/lor-dated-files/state.json"), stateBefore = await readFile(stateFile);
  const savedStatus = await datedFileStatus(options()), sqlBefore = await snap(db), destination = path.join(temp, "private-backup");
  if (point === "after-link") expect((await stat(file())).nlink).toBe(2);
  await writeFile(path.join(repository, "Journal/other.md"), "Unrelated original");
  await symlink("other.md", path.join(repository, "Journal/shortcut.md"));
  await backupDatedVault(options(), destination); expect((await stat(destination)).mode & 0o077).toBe(0);
  expect(await readFile(stateFile)).toEqual(stateBefore);
  expect((await datedFileStatus(options())).observed).toBe(savedStatus.observed);
  expect(await snap(db)).toEqual(sqlBefore);
  await exec("pg_restore", ["--dbname", backupUrl, "--clean", "--if-exists", "--no-owner", "--no-acl", "--exit-on-error", path.join(destination, "database.dump")]);
  const restored = path.join(temp, "restored-vault"); await mkdir(restored);
  await git(null, ["init", "--template=", "--initial-branch=restored", restored]);
  await git(path.join(restored, ".git"), ["-c", "protocol.file.allow=always", "fetch", path.join(destination, "dated.bundle"), "refs/lor/dated-pages:refs/lor/dated-pages"]);
  const entries: [string, string][] = JSON.parse(await readFile(path.join(destination, "files.json"), "utf8"));
  expect(entries.some(([name]) => name === "Journal/other.md" || name === "Journal/shortcut.md")).toBe(false);
  for (const [name, bytes] of entries) { const dest = path.join(restored, name); await mkdir(path.dirname(dest), { recursive: true, mode: 0o700 }); await writeFile(dest, Buffer.from(bytes, "base64"), { mode: 0o600 }); }
  expect(await snap(backup)).toEqual(sqlBefore);
  // Explicit offline relocation binds this independent database copy to its restored vault only.
  await backup`UPDATE lor_dated_writer.control SET repository = ${restored}`;
  const restoredOptions = { ...options(), repository: restored, databaseUrl: backupUrl, files: createDatedFiles({ repository: restored, prefix: "Journal" }) };
  const status = await datedFileStatus(restoredOptions); expect(status.observed).toBe(savedStatus.observed);
  await resolveDatedFiles(restoredOptions, status.observed, FILE_RESOLUTION);
  const rw = await track(DatedWriter.open(restoredOptions)); expect(await readFile(path.join(restored, "Journal", slug + ".md"), "utf8")).toBe("App publication after interruption.");
  expect((await rw.status()).baseline).toBe(baseline);
  expect((await datedFileStatus(restoredOptions)).recovery.map(r => r.body)).toContain(point === "after-displace" ? "Displaced draft to restore." : original);
  expect((await rw.status()).sessions).toMatchObject([{ slug: week, version: 2, id: "backup-session" }]);
  await rw.importFile(week, 2, "Saved owned week draft.", fileDigest("Saved owned week draft."), "restored-file-import");
  const frozen = (await rw.status()).projected; await rw.reverse();
  await updatePage(backup, { slug, base: 2, body: "Ordinary SQL after reversal.", ...agent });
  expect((await git(path.join(restored, ".git"), ["rev-parse", "refs/lor/dated-pages"])).toString().trim()).toBe(frozen);
  expect((await snap(backup)).pages.find(p => p.slug === "notes/control")!.body).toBe("Unrelated database record.");
  expect((await snap(backup)).pages.find(p => p.slug === "briefs/2026-12-01")!.body).toContain("Keep");
  await expect(DatedWriter.open(restoredOptions)).rejects.toThrow("inactive");
});

it("bundles a prepared publication before the ref advances without creating another ref", async () => {
  await activate(); await killAt("after-journal");
  const before = await datedFileStatus(options()), marker = JSON.parse(await readFile(path.join(repository, ".git/lor-dated-writer.json"), "utf8"));
  expect(marker.heads).toHaveLength(2); expect(before.revision).toBe(marker.heads[0]);
  const destination = path.join(temp, "prepared-backup"); await backupDatedVault(options(), destination);
  const isolated = path.join(temp, "prepared-bundle"); await mkdir(isolated); await git(null, ["init", "--bare", "--template=", isolated]);
  await git(isolated, ["bundle", "unbundle", path.join(destination, "dated.bundle")]);
  expect((await git(isolated, ["cat-file", "-t", marker.heads[1]])).toString().trim()).toBe("commit");
  expect((await git(path.join(repository, ".git"), ["rev-parse", "refs/lor/dated-pages"])).toString().trim()).toBe(before.revision);
});

it("refuses to certify a changing backup and rebuilds without touching unrelated target data", async () => {
  const w = await activate(), baseline = (await w.status()).baseline!;
  await expect(backupDatedVault(options(), path.join(temp, "changing-backup"), () => editor("Late backup draft"))).rejects.toThrow("changed during capture");
  await expect(readFile(path.join(temp, "changing-backup/COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
  await editor(original);
  await createPage(target, { slug: "notes/target-control", title: "Target control", body: "Leave target data.", ...agent });
  const before = await snap(target), rebuilt = await track(DatedWriter.rebuild(options({ databaseUrl: targetUrl }), baseline, DATED_CONFIRMATION));
  expect((await snap(target)).pages.find(p => p.slug === "notes/target-control")).toEqual(before.pages[0]);
  expect((await rebuilt.status()).baseline).toBe(baseline);
});

it.each(["after-ref", "after-prepare", "after-displace", "after-file-state"])("rebuilds a journal with a pending file installation at %s", async point => {
  const w = await activate(), baseline = (await w.status()).baseline!;
  await killAt(point);
  const rebuilt = await track(DatedWriter.rebuild(options({ databaseUrl: targetUrl }), baseline, DATED_CONFIRMATION));
  const body = "App publication after interruption.";
  expect(await readFile(file(), "utf8")).toBe(body);
  await expect(rebuilt.update({ slug, base: 1, body, ...agent }, "interrupted-app"))
    .rejects.toMatchObject({ code: "already-published" });
  expect(await pageHistory(target, slug)).toHaveLength(2);
  expect((await rebuilt.status()).baseline).toBe(baseline);
});

it("rebuilds a journal in a fresh file tree from the baseline and a later revision", async () => {
  const w = await activate(), baseline = (await w.status()).baseline!;
  const body = "Latest journal text";
  await w.update({ slug, base: 1, body, ...agent }, "published");
  await rename(path.join(repository, "Journal"), path.join(temp, "original-journal"));
  await rename(path.join(repository, ".git/lor-dated-files"), path.join(temp, "original-state"));
  const rebuilt = await track(DatedWriter.rebuild(options({ databaseUrl: targetUrl }), baseline, DATED_CONFIRMATION));
  expect(await readFile(file(), "utf8")).toBe(body);
  expect(await readFile(file(week), "utf8")).toBe("Fictional week.\n");
  expect(await pageHistory(target, slug)).toHaveLength(2);
  expect((await rebuilt.status()).baseline).toBe(baseline);
});

it.each(["missing", "saved"])("recovers a %s journal file during rebuild only with matching approval", async kind => {
  const baseline = (await (await activate()).status()).baseline!;
  await killAt("after-ref");
  const late = "Keep this later draft.\r\n";
  if (kind === "missing") await rm(file());
  else await editor(late);
  const flags = ["--database-url", targetUrl, "--repository", repository, "--prefix", "Journal",
    "--adapter", path.resolve("scripts/dated-files.ts")];
  const rebuild = ["rebuild", ...flags, "--baseline", baseline, "--confirmation", DATED_CONFIRMATION];
  await expect(datedPages(rebuild)).rejects.toMatchObject({ code: "file-unverified" });
  const status = await datedFileStatus(options());
  expect(status.state?.pending?.slug).toBe(slug);
  const confirm = (observed: string) => [...rebuild, "--observed", observed, "--file-confirmation", FILE_RESOLUTION];
  await expect(datedPages([...rebuild, "--observed", status.observed])).rejects.toThrow("file-confirmation");
  await expect(datedPages(confirm(status.observed).slice(0, -1).concat(DATED_CONFIRMATION))).rejects.toThrow("resolution");
  await expect(datedPages(confirm("0".repeat(64)))).rejects.toThrow("changed");
  // A valid observation grants no permission to repair a different target.
  const occupied = confirm(status.observed).map(value => value === targetUrl ? sourceUrl : value);
  await expect(datedPages(occupied)).rejects.toThrow();
  await expect(datedPages(confirm(status.observed).map(value => value === baseline ? "a".repeat(40) : value)))
    .rejects.toThrow();
  expect(await datedFileStatus(options())).toEqual(status);
  expect((await target`SELECT to_regnamespace('lor_dated_writer') IS NULL absent`)[0]?.absent).toBe(true);
  await datedPages(confirm(status.observed));
  const after = await datedFileStatus(options());
  expect(after.state?.pending).toBeUndefined();
  if (kind === "saved") expect(after.recovery.map(r => r.body)).toContain(late);
  const body = "App publication after interruption.";
  expect(await readFile(file(), "utf8")).toBe(body);
  expect(await pageHistory(target, slug)).toHaveLength(2);
  const opened = await track(DatedWriter.open(options({ databaseUrl: targetUrl })));
  await expect(opened.update({ slug, base: 1, body, ...agent }, "interrupted-app"))
    .rejects.toMatchObject({ code: "already-published" });
});
