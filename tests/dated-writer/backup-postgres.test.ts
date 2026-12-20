import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, writeFile, rename, rm, stat, symlink, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import postgres from "postgres";
import { beforeAll, beforeEach, afterEach, afterAll, it, expect } from "vitest";
import { DatedWriter, prepareDatedRepository, DATED_CONFIRMATION, type DatedOptions } from "../../scripts/dated-writer.js";
import { createDatedFiles, datedFileStatus, FILE_RESOLUTION } from "../../scripts/dated-files.js";
import { resolveDatedFiles } from "../../scripts/dated-backup.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { datedGuardsEnabled } from "../../scripts/page-writer-core.js";
import { localDatabase, checkConnection, archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { createPage, updatePage, readPage } from "../../src/server/memory/pages.js";

const exec = promisify(execFile), entry = path.resolve("scripts/backup-postgres.sh");
const sourceUrl = process.env.DATABASE_URL!, targetUrl = process.env.LOR_BACKUP_TARGET_URL!;
const slug = "days/2026-12-01", week = "weeks/2026-w53";
const agent = { via: "agent" as const, sourceRef: "fictional-backup" };
let db: postgres.Sql, target: postgres.Sql, temp: string, home: string, repository: string, out: string;
const handles: DatedWriter[] = [];
const options = (): DatedOptions => ({ databaseUrl: sourceUrl, repository, prefix: "Journal", files: createDatedFiles({ repository, prefix: "Journal" }) });
const dated = () => ({ LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: repository, LOR_DATED_PREFIX: "Journal" });
const file = (s = slug) => path.join(repository, "Journal", s + ".md");
const snap = (sql: postgres.Sql) => sql.begin(tx => readSnapshot(tx));
async function clean(sql: postgres.Sql) {
  await sql`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`;
  await sql`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await sql`TRUNCATE public.page, public.page_version`;
}
async function run(extra: NodeJS.ProcessEnv = {}) {
  try {
    const r = await exec(entry, [], { cwd: temp, env: { PATH: "/usr/bin:/bin", HOME: home,
      PGHOST: localDatabase(sourceUrl).host, DATABASE_URL: sourceUrl, LOR_TEST_DATABASE_URL: sourceUrl,
      LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1", ...extra }, timeout: 20_000 });
    return { code: 0, out: r.stdout, err: r.stderr };
  } catch (error) {
    const r = error as { code: number; stdout: string; stderr: string };
    return { code: r.code, out: r.stdout, err: r.stderr };
  }
}
async function activate() {
  await mkdir(repository);
  await git(null, ["init", "--template=", "--initial-branch=fictional", repository]);
  await writeFile(path.join(repository, "unrelated.md"), "Unrelated staged writing.");
  await git(path.join(repository, ".git"), ["--work-tree=" + repository, "add", "unrelated.md"]);
  await writeFile(path.join(repository, "unrelated.md"), "Unrelated unstaged writing.");
  await prepareDatedRepository(repository, "Journal", DATED_CONFIRMATION);
  const o = options(), plan = await DatedWriter.inspect(o);
  const w = await DatedWriter.activate(o, plan.members, plan.pin, DATED_CONFIRMATION); handles.push(w); return w;
}
async function editor(body: string, s = slug) { await writeFile(file(s) + ".save", body); await rename(file(s) + ".save", file(s)); }
async function capture(extra: NodeJS.ProcessEnv = {}) {
  const before = await readdir(out).catch(() => [] as string[]);
  const result = await run({ ...dated(), ...extra }); expect(result).toEqual({ code: 0, out: "backup ok: dated set\n", err: "" });
  return path.join(out, (await readdir(out)).find(n => n.endsWith(".dated") && !before.includes(n))!);
}
async function restore(destination: string) {
  await exec("pg_restore", ["--dbname", targetUrl, "--clean", "--if-exists", "--no-owner", "--no-acl", "--exit-on-error", path.join(destination, "database.dump")]);
  const restored = path.join(temp, "restored"); await mkdir(restored);
  await git(null, ["init", "--template=", "--initial-branch=restored", restored]);
  await git(path.join(restored, ".git"), ["bundle", "verify", path.join(destination, "dated.bundle")]);
  await git(path.join(restored, ".git"), ["bundle", "unbundle", path.join(destination, "dated.bundle")]);
  const complete = JSON.parse(await readFile(path.join(destination, "COMPLETE.json"), "utf8"));
  await git(path.join(restored, ".git"), ["update-ref", "refs/lor/dated-pages", complete.revision]);
  for (const [name, bytes] of JSON.parse(await readFile(path.join(destination, "files.json"), "utf8")) as [string, string][]) {
    expect(name).toMatch(/^(?:Journal\/(?:days|weeks)\/|\.git\/lor-dated-files\/|\.git\/lor-dated-writer\.json$)/);
    expect(name.split("/")).not.toContain("..");
    const dest = path.join(restored, name); await mkdir(path.dirname(dest), { recursive: true, mode: 0o700 });
    await writeFile(dest, Buffer.from(bytes, "base64"), { mode: 0o600, flag: "wx" });
  }
  return { ...options(), databaseUrl: targetUrl, repository: restored, files: createDatedFiles({ repository: restored, prefix: "Journal" }) };
}
// An explicit FIFO boundary pauses the real command before its real pg_dump, without sleeps.
async function gatedDump() {
  const bin = path.join(temp, "bin"), ready = path.join(temp, "ready"), release = path.join(temp, "release");
  await mkdir(bin); await exec("mkfifo", [ready, release]);
  await writeFile(path.join(bin, "pg_dump"), '#!/bin/bash\ngate=$(dirname "$0")/..\nprintf ready > "$gate/ready"\nread -r signal < "$gate/release"\nexec /usr/bin/pg_dump "$@"\n', { mode: 0o700 });
  const arrived = readFile(ready, "utf8");
  return { env: { PATH: bin + ":/usr/bin:/bin" }, arrived,
    release: () => writeFile(release, "go\n") };
}
beforeAll(async () => {
  const src = localDatabase(sourceUrl), dst = localDatabase(targetUrl);
  if (sourceUrl !== process.env.LOR_TEST_DATABASE_URL || sourceUrl === targetUrl ||
    !src.database.endsWith("_test") || !dst.database.endsWith("_test") || src.host !== dst.host || src.port !== dst.port ||
    process.env.PGHOST !== src.host || process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" || process.env.LOR_TEST_SKIP_BOOT !== "1") {
    throw new Error("two explicit disposable socket databases and disabled env/jobs/boot required");
  }
  db = postgres({ ...src, max: 1, onnotice: () => {} }); target = postgres({ ...dst, max: 1, onnotice: () => {} });
  await db.begin(tx => checkConnection(tx, src)); await target.begin(tx => checkConnection(tx, dst));
});
beforeEach(async () => {
  await clean(db); await clean(target);
  temp = await mkdtemp(path.join(tmpdir(), "lor-backup-fictional-")); home = path.join(temp, "home"); repository = path.join(temp, "vault");
  out = path.join(home, ".local/share/life-on-rails/backup"); await mkdir(home);
  await createPage(db, { slug, title: "Fictional day", body: "Original day.", ...agent });
  await createPage(db, { slug: week, title: "Fictional week", body: "Original week.", ...agent });
  await createPage(db, { slug: "briefs/2026-12-01", title: "Fictional brief", body: "SQL brief stays.", ...agent });
});
afterEach(async () => {
  for (const w of handles.splice(0)) await w.close();
  await clean(db); await clean(target); await rm(temp, { recursive: true, force: true });
});
afterAll(async () => { await db?.end(); await target?.end(); });

it("uses the installed service Node and default settings even when PATH has an unusable node", async () => {
  const bin = path.join(home, ".local/opt/node/bin"), shadow = path.join(temp, "shadow");
  const settings = path.join(home, ".config/life-on-rails");
  for (const dir of [bin, shadow, settings]) await mkdir(dir, { recursive: true });
  await symlink(process.execPath, path.join(bin, "node"));
  await writeFile(path.join(shadow, "node"), "#!/bin/sh\nexit 71\n", { mode: 0o700 });
  const service = { PATH: shadow + ":/usr/bin:/bin", LOR_ENV_FILE: undefined };
  await writeFile(path.join(settings, "env"), "LOR_DATED_MODE=\nLOR_DATED_PREFIX=\nLOR_DATED_REPOSITORY=\n");
  expect(await run(service)).toEqual({ code: 0, out: "backup ok: SQL dump\n", err: "" });
  await writeFile(path.join(settings, "env"), Object.entries(dated()).map(([k, v]) => k + "=" + JSON.stringify(v)).join("\n"));
  expect((await run(service)).code).toBe(1);
  await activate();
  expect(await run(service)).toEqual({ code: 0, out: "backup ok: dated set\n", err: "" });
  expect((await run({ ...service, LOR_DATED_MODE: "" })).code).toBe(1);
});

it("refuses an explicit empty settings path and uses the ordinary path for empty dated values", async () => {
  expect((await run({ LOR_ENV_FILE: "" })).code).toBe(1);
  expect((await run({ LOR_ENV_FILE: path.join(temp, "missing") })).code).toBe(1);
  expect(await run({ LOR_DATED_MODE: "", LOR_DATED_PREFIX: "", LOR_DATED_REPOSITORY: "" }))
    .toEqual({ code: 0, out: "backup ok: SQL dump\n", err: "" });
});

it("keeps this dump and the six newest previous successes even after the clock moves backward", async () => {
  await mkdir(out, { recursive: true });
  const future = new Date("2099-01-08T00:00Z");
  for (let i = 1; i <= 7; i++) {
    const previous = path.join(out, "lor-2099010" + i + "T000000.dump");
    await writeFile(previous, "same timestamp");
    await utimes(previous, future, future);
  }
  expect((await run()).code).toBe(0);
  const kept = await readdir(out);
  expect(kept).toHaveLength(7);
  expect(kept).not.toContain("lor-20990101T000000.dump");
  expect(kept).toContain("lor-20990107T000000.dump");
  const fresh = kept.find(n => !n.startsWith("lor-2099"));
  expect(fresh).toBeDefined();
  await exec("pg_restore", ["--list", path.join(out, fresh!)]);
});

it("binds both dumps to the verified socket instead of inherited libpq variables", async () => {
  const ambient = { PGPORT: "59999", PGUSER: "fictional_wrong_user", PGDATABASE: "wrong", PGOPTIONS: "-c fictional_bad_setting=1" };
  expect(await run(ambient)).toEqual({ code: 0, out: "backup ok: SQL dump\n", err: "" });
  await activate();
  expect(await run({ ...dated(), ...ambient })).toEqual({ code: 0, out: "backup ok: dated set\n", err: "" });
});

it("runs SQL-only from outside the checkout on Node 22's minimal PATH, keeps seven successes, restores SQL and retains failures", async () => {
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, "unrelated.dump"), "Keep unrelated backup.");
  await writeFile(path.join(out, "lor-20000101T000000.dump"), "Old successful naming scheme.");
  let latest = "";
  for (let i = 0; i < 8; i++) {
    const before = await readdir(out);
    await updatePage(db, { slug, base: i + 1, body: `Fictional SQL backup ${i + 1}.`, ...agent });
    expect(await run()).toEqual({ code: 0, out: "backup ok: SQL dump\n", err: "" });
    latest = (await readdir(out)).find(n => !before.includes(n))!;
  }
  const names = await readdir(out), dumps = names.filter(n => /^lor-.*\.dump$/.test(n)); expect(dumps).toHaveLength(7);
  expect(names).toContain("unrelated.dump"); expect(names).not.toContain("lor-20000101T000000.dump");
  for (const n of dumps) expect((await stat(path.join(out, n))).mode & 0o077).toBe(0);
  expect((await stat(out)).mode & 0o077).toBe(0);
  expect(dumps).toContain(latest);
  await exec("pg_restore", ["--dbname", targetUrl, "--clean", "--if-exists", "--no-owner", "--no-acl", "--exit-on-error", path.join(out, latest)]);
  expect(await snap(target)).toEqual(await snap(db));
  const bin = path.join(temp, "fail-bin"); await mkdir(bin);
  await writeFile(path.join(bin, "pg_dump"), '#!/bin/bash\nprintf "PRIVATE PATH AND TITLE" >&2\nfor arg; do output="$arg"; done\nprintf incomplete > "$output"\nexit 1\n', { mode: 0o700 });
  const failed = await run({ PATH: bin + ":/usr/bin:/bin" }); expect(failed.code).toBe(1); expect(failed.out).toBe("");
  expect(failed.err).not.toMatch(/PRIVATE|fictional-/);
  const after = await readdir(out); expect(after.filter(n => n.endsWith(".dump"))).toEqual(names.filter(n => n.endsWith(".dump")));
  expect(after.some(n => n.endsWith(".dump.partial"))).toBe(true);
});

it("restores a later app edit, receipt, owned saved draft, Git history, SQL guards and a fresh client without the source vault", async () => {
  const w = await activate();
  await w.update({ slug, base: 1, body: "Later app edit.", ...agent }, "fictional-later-edit");
  await w.beginSession(week, 1, "fictional-file-session"); await editor("Outstanding saved week draft.", week);
  await mkdir(out, { recursive: true }); await writeFile(path.join(out, "lor-20000101T000000.dump"), "Keep prior SQL backup.");
  const sql = await snap(db), status = await datedFileStatus(options()), control = await db`SELECT * FROM lor_dated_writer.control`;
  const index = await readFile(path.join(repository, ".git/index"));
  const destination = await capture();
  expect(await readFile(path.join(repository, ".git/index"))).toEqual(index);
  expect(await readFile(path.join(repository, "unrelated.md"), "utf8")).toBe("Unrelated unstaged writing.");
  expect(await readFile(path.join(out, "lor-20000101T000000.dump"), "utf8")).toBe("Keep prior SQL backup.");
  const complete = JSON.parse(await readFile(path.join(destination, "COMPLETE.json"), "utf8"));
  for (const [name, digest] of Object.entries(complete.artifacts)) {
    const bytes = await readFile(path.join(destination, name)); expect(createHash("sha256").update(bytes).digest("hex")).toBe(digest);
    expect((await stat(path.join(destination, name))).mode & 0o077).toBe(0);
  }
  expect((await stat(destination)).mode & 0o077).toBe(0);
  const restoredOptions = await restore(destination), restored = restoredOptions.repository;
  expect(await snap(target)).toEqual(sql); expect(await target`SELECT * FROM lor_dated_writer.control`).toEqual(control);
  expect(await target.begin(tx => datedGuardsEnabled(tx))).toBe(true);
  await expect(target`UPDATE public.page SET body = 'bypass' WHERE slug = ${slug}`).rejects.toMatchObject({ code: "55000" });
  // Relocate this independent restored copy only, then remove the fictional source vault.
  await target`UPDATE lor_dated_writer.control SET repository = ${restored}`;
  await w.close(); handles.splice(handles.indexOf(w), 1); await rename(repository, repository + "-offline");
  expect(await datedFileStatus(restoredOptions)).toEqual(status);
  const rw = await DatedWriter.open(restoredOptions); handles.push(rw);
  expect((await rw.status()).sessions).toMatchObject([{ slug: week, id: "fictional-file-session" }]);
  expect(await rw.read(tx => readPage(tx, slug))).toMatchObject({ body: "Later app edit.", head_version: 2 });
  await expect(rw.update({ slug, base: 1, body: "Later app edit.", ...agent }, "fictional-later-edit")).rejects.toMatchObject({ code: "already-published" });
  await rw.importFile(week, 1, "Outstanding saved week draft.", fileDigest("Outstanding saved week draft."), "fictional-restored-import");
  expect(await rw.read(tx => readPage(tx, week))).toMatchObject({ body: "Outstanding saved week draft." });
  expect((await rw.status()).baseline).toBe(complete.baseline);
  expect((await git(path.join(restored, ".git"), ["rev-list", "--count", "refs/lor/dated-pages"])).toString().trim()).toBe("4");
});

it.each(["after-displace", "after-link"])("restores a pending publication at %s with its waiting and displaced files", async point => {
  const w = await activate();
  await w.beginSession(week, 1, "fictional-pending-session"); await editor("Owned waiting week draft.", week);
  let armed = false;
  const interrupted = await DatedWriter.open({ ...options(), files: createDatedFiles(options(), async at => {
    if (!armed) return;
    if (at === "before-displace" && point === "after-displace") await editor("Displaced editor draft.");
    if (at === point) throw new Error("fictional process interruption");
  }) }); handles.push(interrupted); armed = true;
  await expect(interrupted.update({ slug, base: 1, body: "Pending app publication.", ...agent }, "fictional-pending-edit")).rejects.toMatchObject({ code: "publication-pending" });
  const saved = await datedFileStatus(options()), sql = await snap(db);
  expect(saved.state?.pending).toBeDefined();
  expect(saved.recovery.map(r => r.body)).toContain(point === "after-displace" ? "Displaced editor draft." : "Original day.");
  const destination = await capture(), restoredOptions = await restore(destination);
  expect(await snap(target)).toEqual(sql); expect(await datedFileStatus(restoredOptions)).toEqual(saved);
  // Retain both originals, then operate exclusively on the independent restored database/vault.
  await target`UPDATE lor_dated_writer.control SET repository = ${restoredOptions.repository}`;
  await rename(repository, repository + "-offline");
  await resolveDatedFiles(restoredOptions, saved.observed, FILE_RESOLUTION);
  const rw = await DatedWriter.open(restoredOptions); handles.push(rw);
  expect(await rw.read(tx => readPage(tx, slug))).toMatchObject({ body: "Pending app publication.", head_version: 2 });
  await expect(rw.update({ slug, base: 1, body: "Pending app publication.", ...agent }, "fictional-pending-edit")).rejects.toMatchObject({ code: "already-published" });
  expect((await rw.status()).sessions).toMatchObject([{ slug: week, id: "fictional-pending-session" }]);
  expect((await datedFileStatus(restoredOptions)).recovery.map(r => r.body)).toContain(point === "after-displace" ? "Displaced editor draft." : "Original day.");
  await rw.importFile(week, 1, "Owned waiting week draft.", fileDigest("Owned waiting week draft."), "fictional-pending-import");
});

it("refuses active, disabled, mismatched, missing and reversed settings without weakening protection", async () => {
  expect((await run(dated())).code).toBe(1); await expect(stat(out)).rejects.toMatchObject({ code: "ENOENT" });
  const w = await activate(); const destination = await capture(), before = await readdir(out);
  for (const settings of [{}, { ...dated(), LOR_DATED_MODE: "off" }, { ...dated(), LOR_DATED_PREFIX: "Other" },
    { ...dated(), LOR_DATED_REPOSITORY: path.join(temp, "missing") }, { ...dated(), LOR_DATED_PREFIX: "" }]) {
    const r = await run(settings); expect(r.code).toBe(1); expect(r.out).toBe(""); expect(r.err).not.toContain(repository);
    expect(await readdir(out)).toEqual(before);
  }
  await rename(repository, repository + "-missing");
  expect((await run(dated())).code).toBe(1);
  expect(await readdir(out)).toHaveLength(before.length + 1); // Private incomplete set remains, no completion marker.
  const missing = path.join(out, (await readdir(out)).find(n => !before.includes(n))!);
  await expect(stat(path.join(missing, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
  await rename(repository + "-missing", repository);
  const frozen = (await w.status()).projected; await w.reverse(); await DatedWriter.removeGuards(options(), DATED_CONFIRMATION);
  await updatePage(db, { slug, base: 1, body: "SQL after reversal.", ...agent });
  expect((await run()).code).toBe(1);
  const reversed = await capture({ LOR_DATED_MODE: "off" });
  expect((await git(path.join(repository, ".git"), ["rev-parse", "refs/lor/dated-pages"])).toString().trim()).toBe(frozen);
  expect(await stat(destination)).toBeDefined();
  const restored = await restore(reversed);
  expect(await readPage(target, slug)).toMatchObject({ body: "SQL after reversal." });
  expect((await target`SELECT active FROM lor_dated_writer.control`)[0]!.active).toBe(false);
  await target`UPDATE lor_dated_writer.control SET repository = ${restored.repository}`;
  await expect(DatedWriter.open(restored)).rejects.toThrow("guards");
  await updatePage(target, { slug, base: 2, body: "Ordinary write on restored reversed SQL.", ...agent });
  expect((await git(path.join(restored.repository, ".git"), ["rev-parse", "refs/lor/dated-pages"])).toString().trim()).toBe(frozen);
});

it("rejects missing active guards and a mismatched vault marker, retaining both partial captures and the previous success", async () => {
  await activate(); const good = await capture(), complete = await readFile(path.join(good, "COMPLETE.json"));
  await db`ALTER TABLE public.page DISABLE TRIGGER lor_dated_guard`;
  expect((await run(dated())).code).toBe(1);
  await db`ALTER TABLE public.page ENABLE TRIGGER lor_dated_guard`;
  const markerPath = path.join(repository, ".git/lor-dated-writer.json"), bytes = await readFile(markerPath);
  await writeFile(markerPath, JSON.stringify({ ...JSON.parse(bytes.toString()), id: "00000000-0000-4000-8000-000000000000" }));
  expect((await run(dated())).code).toBe(1); await writeFile(markerPath, bytes);
  const sets = await readdir(out); expect(sets).toHaveLength(3);
  for (const n of sets.filter(n => path.join(out, n) !== good)) {
    await expect(stat(path.join(out, n, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
  }
  expect(await readFile(path.join(good, "COMPLETE.json"))).toEqual(complete);
});

it("holds the publisher and page locks before SQL capture and lets a queued app publication run after capture", async () => {
  const w = await activate(), gate = await gatedDump(), running = run({ ...dated(), ...gate.env });
  await gate.arrived;
  expect((await db.begin(tx => tx`SELECT pg_try_advisory_xact_lock(190027, 2) AS acquired`))[0]!.acquired).toBe(false);
  await expect(db.begin(async tx => { await tx`SET LOCAL lock_timeout = '100ms'`; await tx`LOCK TABLE public.page IN ROW EXCLUSIVE MODE`; })).rejects.toMatchObject({ code: "55P03" });
  const edit = w.update({ slug, base: 1, body: "Queued after backup.", ...agent }, "fictional-queued");
  await gate.release(); expect((await running).code).toBe(0); await edit;
  const destination = path.join(out, (await readdir(out))[0]!);
  await exec("pg_restore", ["--dbname", targetUrl, "--clean", "--if-exists", "--no-owner", "--no-acl", "--exit-on-error", path.join(destination, "database.dump")]);
  expect(await readPage(target, slug)).toMatchObject({ body: "Original day." });
  expect(await w.read(tx => readPage(tx, slug))).toMatchObject({ body: "Queued after backup." });
});

it("rejects a moving editor capture after dumping SQL, retains the partial set and leaves the last success alone", async () => {
  await activate(); const good = await capture(), goodMarker = await readFile(path.join(good, "COMPLETE.json"));
  const gate = await gatedDump(), running = run({ ...dated(), ...gate.env }); await gate.arrived;
  await editor("Concurrent editor draft."); await gate.release(); const result = await running;
  expect(result.code).toBe(1); expect(result.out).toBe(""); expect(result.err).not.toContain(repository);
  expect(await readFile(path.join(good, "COMPLETE.json"))).toEqual(goodMarker);
  const partial = path.join(out, (await readdir(out)).find(n => path.join(out, n) !== good)!);
  expect(await stat(path.join(partial, "database.dump"))).toBeDefined();
  await expect(stat(path.join(partial, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(file(), "utf8")).toBe("Concurrent editor draft.");
});
