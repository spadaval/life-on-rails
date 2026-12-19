import { spawn, spawnSync, execFile } from "node:child_process";
import { once } from "node:events";
import { access, chmod, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { exportArchive, localDatabase, readSnapshot, type Snapshot } from "../../scripts/page-archive.js";

const exec = promisify(execFile);
const root = process.cwd(), script = path.join(root, "scripts/page-archive.ts");
const tsx = import.meta.resolve("tsx");
const sourceUrl = process.env.LOR_ARCHIVE_SOURCE_URL ?? "", targetUrl = process.env.LOR_ARCHIVE_TARGET_URL ?? "";
let source: postgres.Sql, target: postgres.Sql, temp: string;
const entity = "00000000-0000-4000-8000-000000000001", intent = "00000000-0000-4000-8000-000000000002";
const slugs = ["agent", "messaging-rules", "me", "inbox", "days/2026-12-19", "weeks/2026-w51", "briefs/2026-12-19", "people/fiction", "projects/fiction", "topics/archive", "notes/readme", "future/odd"];
let fixture: Snapshot;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function cli(args: string[], env: NodeJS.ProcessEnv = {}, cwd = root) {
  try {
    const result = await exec(process.execPath, ["--import", tsx, script, ...args], { cwd,
      // Node warns when FORCE_COLOR and NO_COLOR are both inherited. Keep
      // stderr strict so a real CLI diagnostic still fails a successful check.
      env: { ...process.env, FORCE_COLOR: undefined, CLICOLOR_FORCE: undefined, LOR_ENV_FILE: "/dev/null", ...env }, maxBuffer: 2 * 1024 * 1024 });
    return { ...result, code: 0 };
  } catch (error) {
    const e = error as { stdout: string; stderr: string; code: number };
    return { stdout: e.stdout, stderr: e.stderr, code: e.code };
  }
}
async function ok(args: string[], env?: NodeJS.ProcessEnv, cwd?: string) {
  const result = await cli(args, env, cwd);
  expect(result, result.stderr).toMatchObject({ code: 0, stderr: "" });
  return JSON.parse(result.stdout);
}
async function git(repo: string, ...args: string[]) {
  return (await exec("git", ["-C", repo, ...args], { env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@localhost", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@localhost" } })).stdout.trim();
}
async function archive(name = "archive.git") {
  const repo = path.join(temp, name);
  const result = await ok(["export", "--source", sourceUrl, "--out", repo]);
  return { repo, baseline: result.revision as string };
}
async function restore(repo: string, baseline: string) { return await ok(["restore", "--target", targetUrl, "--repo", repo, "--baseline", baseline]); }
async function snapshot(db: postgres.Sql) {
  return await db.begin("isolation level repeatable read read only", (tx) => readSnapshot(tx)) as unknown as Snapshot;
}
async function operational(db: postgres.Sql) {
  const tables = await db`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('page','page_version') ORDER BY tablename`;
  const result: Record<string, unknown> = {};
  for (const { tablename } of tables) result[tablename] = await db.unsafe(`SELECT row_to_json(archive_row.*)::text AS row FROM public."${tablename}" archive_row ORDER BY row_to_json(archive_row.*)::text`);
  return result;
}
async function seed(db: postgres.Sql, withPages: boolean) {
  await db`INSERT INTO entity (id, kind, name) VALUES (${entity}, 'person', 'Fictional Person')`;
  await db`INSERT INTO intent (id, type, title) VALUES (${intent}, 'project', 'Fictional Project')`;
  await db`INSERT INTO intent (id, type, title, assignee, queued_at) VALUES (${id(3)}, 'task', 'Fictional queued task', 'agent', now())`;
  await db`INSERT INTO observation (id, t_start, device, source, title, payload) VALUES (${id(4)}, now(), 'fixture', 'agent', 'Fictional event', ${db.json({ fictional: true })})`;
  await db`INSERT INTO mail_state (history_id) VALUES ('synthetic-cursor')`;
  await db`INSERT INTO wake_queue (gmail_thread_id, observation_ids, first_seen, last_seen) VALUES ('synthetic-mail', ARRAY[${id(4)}::uuid], now(), now())`;
  if (!withPages) return;
  for (const p of fixture.pages) {
    await db`INSERT INTO page (id, slug, title, entity_id, intent_id, head_version, body, in_digest, created_at, updated_at)
      VALUES (${p.id}, ${p.slug}, ${p.title}, ${p.entity_id}, ${p.intent_id}, ${p.head_version}, ${p.body}, ${p.in_digest}, ${db.typed(p.created_at, 25)}::timestamptz, ${db.typed(p.updated_at, 25)}::timestamptz)`;
  }
  for (const v of fixture.versions) await db`INSERT INTO page_version (page_id, version, title, body, via, source_ref, note, created_at)
    VALUES (${v.page_id}, ${v.version}, ${v.title}, ${v.body}, ${v.via}, ${v.source_ref}, ${v.note}, ${db.typed(v.created_at, 25)}::timestamptz)`;
}
beforeAll(async () => {
  // Provisioning belongs to the operator. This harness migrates only these two explicit test DBs.
  const src = localDatabase(sourceUrl), dst = localDatabase(targetUrl);
  expect(src.database).toMatch(/_test$/); expect(dst.database).toMatch(/_test$/);
  expect(src.database).not.toBe(dst.database); expect(src.host).toBe(dst.host);
  const connect = (opts: ReturnType<typeof localDatabase>) => postgres({ ...opts, username: userInfo().username, ssl: false, max: 2, onnotice: () => {} });
  source = connect(src); target = connect(dst);
  for (const [db, opts] of [[source, src], [target, dst]] as const) {
    const [actual] = await db`SELECT current_database() AS name, inet_server_addr() AS address`;
    expect(actual).toEqual({ name: opts.database, address: null });
    await migrate(drizzle(db), { migrationsFolder: path.join(root, "drizzle") });
  }
  // Drizzle replaces postgres.js JSON serializers on the client it wraps.
  // Use fresh native clients for the command fixtures and comparisons.
  await source.end(); await target.end(); source = connect(src); target = connect(dst);
});
beforeEach(async () => {
  temp = await mkdtemp(path.join(tmpdir(), "lor-page-archive-"));
  const recent = new Date(Date.now() - 30_000).toISOString().replace("Z", "123Z");
  fixture = { pages: [], versions: [] };
  for (const [index, slug] of slugs.entries()) {
    const pageId = id(100 + index), at = index === 9 ? recent : "2026-11-01T10:00:00.123456Z";
    const body = index % 2 ? `# Fictional ${index}\r\n[[people/fiction|Fictional label]]\r\n\r\nUnicode: 雪, café, 🛤️ [^a]\r\n[^a]: fictional citation\r\n` : `Fictional ${index}\n[[projects/fiction|a project]] with no trailing newline`;
    fixture.pages.push({ id: pageId, slug, title: `Current ${index}`, entity_id: index === 7 ? entity : null,
      intent_id: index === 8 ? intent : null, head_version: 4, body, in_digest: index < 3,
      created_at: "2026-10-01T00:00:00.000001Z", updated_at: index === 9 ? at : "2026-11-01T10:00:00.654321Z" });
    fixture.versions.push({ page_id: pageId, version: 1, title: `Old ${index}`, body: `Old fictional body ${index}\r\n`, via: "seed",
      source_ref: null, note: index % 2 ? "" : null, created_at: "2026-10-01T00:00:00.000002Z" });
    fixture.versions.push({ page_id: pageId, version: 4, title: `Current ${index}`, body, via: index === 9 ? "ui" : "agent",
      source_ref: index === 9 ? null : "synthetic-thread", note: index === 9 ? null : "fictional edit", created_at: at });
  }
  for (const db of [source, target]) {
    const tables = await db`SELECT tablename FROM pg_tables WHERE schemaname='public'`;
    await db.unsafe(`TRUNCATE ${tables.map((t) => `public."${t.tablename}"`).join(",")} CASCADE`);
  }
  await seed(source, true); await seed(target, false);
});
afterAll(async () => { await source?.end(); await target?.end(); });

// Each test removes only its own synthetic files. A failed test retains no private artifact.
afterEach(async () => { if (temp) await rm(temp, { recursive: true, force: true }); });

describe("offline page archive commands", () => {
  it("round-trips all 12 pages and 24 sparse versions, exact metadata, UTF-8/CRLF bodies and derived search", async () => {
    const original = await snapshot(source), srcOps = await operational(source), dstOps = await operational(target);
    expect(original.pages).toEqual([...fixture.pages].sort((a, b) => a.slug < b.slug ? -1 : 1));
    expect(original.versions).toEqual(fixture.versions);
    const { repo, baseline } = await archive();
    expect(await ok(["compare", "--source", sourceUrl, "--repo", repo, "--baseline", baseline])).toEqual({ pages: 12, versions: 24 });
    const manifest = JSON.parse(await git(repo, "show", `${baseline}:manifest.json`));
    expect(new Set(manifest.pages.map((p: { group: string }) => p.group))).toEqual(new Set(["guidance", "inbox", "daily", "weekly", "brief", "authored", "unknown"]));
    expect(manifest.versions.filter((v: { body: string | null }) => v.body === null)).toHaveLength(12);
    expect(JSON.stringify(manifest)).not.toContain(localDatabase(sourceUrl).host);
    expect(await restore(repo, baseline)).toEqual({ pages: 12, versions: 24 });
    expect(await snapshot(target)).toEqual(original);
    expect(await snapshot(source)).toEqual(original);
    expect(await operational(source)).toEqual(srcOps); expect(await operational(target)).toEqual(dstOps);
    expect(await target`SELECT count(*)::int AS n FROM page WHERE search @@ plainto_tsquery('english', 'Fictional')`).toEqual([{ n: 12 }]);
    expect((await source`SELECT created_at::text AS at FROM page_version WHERE page_id=${id(100)} AND version=1`)[0]!.at).toContain(".000002");
    expect((await readdir(repo)).includes("hooks")).toBe(false);
  });

  it("reads pages and history in one repeatable read, read-only transaction across a committed concurrent edit", async () => {
    const original = await snapshot(source), repo = path.join(temp, "consistent.git");
    const exported = await exportArchive(sourceUrl, repo, async (tx) => {
      expect((await tx`SHOW transaction_isolation`)[0]!.transaction_isolation).toBe("repeatable read");
      expect((await tx`SHOW transaction_read_only`)[0]!.transaction_read_only).toBe("on");
      expect((await tx`SHOW default_transaction_read_only`)[0]!.default_transaction_read_only).toBe("on");
      await expect(tx.savepoint(async (sp) => { await sp`UPDATE page SET title='should fail'`; })).rejects.toMatchObject({ code: "25006" });
      await source.begin(async (writer) => {
        await writer`UPDATE page SET title='Concurrent title', body='Concurrent body', head_version=5 WHERE id=${id(100)}`;
        await writer`INSERT INTO page_version (page_id, version, title, body, via) VALUES (${id(100)}, 5, 'Concurrent title', 'Concurrent body', 'agent')`;
      });
    });
    await restore(repo, exported.revision);
    expect(await snapshot(target)).toEqual(original);
    expect((await snapshot(source)).pages[0]!.head_version).toBe(5);
    const compare = await cli(["compare", "--source", sourceUrl, "--repo", repo, "--baseline", exported.revision]);
    expect(compare.code).toBe(1); expect(compare.stderr).toContain("database differs");
  });

  it("appends committed edits without amending a recent UI head, leaving drafts, indexes and operational records alone", async () => {
    const { repo, baseline } = await archive(); await restore(repo, baseline);
    const edit = path.join(temp, "edit"); await git(temp, "clone", repo, edit);
    const file = path.join(edit, "pages/topics/archive.md");
    const previous = await readFile(file, "utf8"), changed = `${previous}\nLater fictional edit\r\n`;
    await writeFile(file, changed); await git(edit, "add", "."); await git(edit, "commit", "-m", "Fictional later edit");
    const revision = await git(edit, "rev-parse", "HEAD"); await git(edit, "push", "origin", "HEAD:refs/heads/later");
    await writeFile(file, "Uncommitted draft"); await git(edit, "add", ".");
    const index = await readFile(path.join(edit, ".git/index")), src = await snapshot(source), ops = await operational(target);
    expect(await ok(["apply", "--target", targetUrl, "--repo", repo, "--baseline", baseline, "--revision", revision])).toEqual({ changed: 1, revision });
    const result = await snapshot(target), p = result.pages.find((p) => p.slug === "topics/archive")!;
    expect(p).toMatchObject({ head_version: 5, body: changed, title: "Current 9", in_digest: false });
    expect(result.versions.find((v) => v.page_id === p.id && v.version === 4)).toEqual(src.versions.find((v) => v.page_id === p.id && v.version === 4));
    expect(result.versions.find((v) => v.page_id === p.id && v.version === 5)).toMatchObject({ title: p.title, body: changed, via: "git-import", source_ref: null, note: `Git import ${revision} (snapshot ${baseline})`, created_at: p.updated_at });
    expect(await readFile(file, "utf8")).toBe("Uncommitted draft"); expect(await readFile(path.join(edit, ".git/index"))).toEqual(index);
    expect(await operational(target)).toEqual(ops); expect(await snapshot(source)).toEqual(src);
    const again = await cli(["apply", "--target", targetUrl, "--repo", repo, "--baseline", baseline, "--revision", revision]);
    expect(again.code).toBe(1); expect(await snapshot(target)).toEqual(result);
  });

  it("refuses seeded tables and rolls back every row when a late subject is absent", async () => {
    const { repo, baseline } = await archive();
    await target`INSERT INTO page (id,slug,title,body,head_version) VALUES (${id(999)},'agent','Seed','seed',1)`;
    const seeded = await target`SELECT id,body FROM page`;
    expect((await cli(["restore", "--target", targetUrl, "--repo", repo, "--baseline", baseline])).code).toBe(1);
    expect(await target`SELECT id,body FROM page`).toEqual(seeded);
    await target`TRUNCATE page, page_version`;
    await target`DELETE FROM intent WHERE id=${intent}`;
    const ops = await operational(target);
    expect((await cli(["restore", "--target", targetUrl, "--repo", repo, "--baseline", baseline])).code).toBe(1);
    expect(await target`SELECT count(*)::int AS n FROM page`).toEqual([{ n: 0 }]);
    expect(await target`SELECT count(*)::int AS n FROM page_version`).toEqual([{ n: 0 }]);
    expect(await operational(target)).toEqual(ops);
  });

  it.each(["metadata", "addition", "deletion", "rename", "symlink", "executable", "body-damage"])("rejects %s without partial recovery or changing drafts", async (damage) => {
    const { repo, baseline } = await archive(); await restore(repo, baseline);
    const original = await snapshot(target), edit = path.join(temp, "edit"); await git(temp, "clone", repo, edit);
    const file = path.join(edit, "pages/topics/archive.md");
    await writeFile(path.join(edit, "pages/inbox.md"), "Otherwise valid body edit");
    if (damage === "metadata") {
      const meta = JSON.parse(await readFile(path.join(edit, "manifest.json"), "utf8")); meta.pages[0].in_digest = false;
      await writeFile(path.join(edit, "manifest.json"), JSON.stringify(meta));
    } else if (damage === "addition") await writeFile(path.join(edit, "extra.md"), "New page");
    else if (damage === "deletion") await rm(file);
    else if (damage === "rename") await git(edit, "mv", "pages/topics/archive.md", "pages/topics/renamed.md");
    else if (damage === "symlink") { await rm(file); await (await import("node:fs/promises")).symlink("../../manifest.json", file); }
    else if (damage === "executable") await chmod(file, 0o755);
    else await writeFile(file, Buffer.from([0xff, 0x00]));
    await git(edit, "add", "."); await git(edit, "commit", "-m", "Unsupported change");
    const revision = await git(edit, "rev-parse", "HEAD"); await git(edit, "push", "origin", "HEAD:refs/heads/damaged");
    const result = await cli(["apply", "--target", targetUrl, "--repo", repo, "--baseline", baseline, "--revision", revision]);
    expect(result.code).toBe(1); expect(await snapshot(target)).toEqual(original);
    expect(result.stderr).not.toContain(temp); expect(result.stderr).not.toContain("Otherwise valid");
    if (damage === "metadata" || damage === "body-damage") {
      await target`TRUNCATE page, page_version`;
      expect((await cli(["restore", "--target", targetUrl, "--repo", repo, "--baseline", revision])).code).toBe(1);
      expect(await target`SELECT count(*)::int AS n FROM page`).toEqual([{ n: 0 }]);
    }
  });

  it("refuses a competing database edit and a non-descendant revision", async () => {
    const { repo, baseline } = await archive(); await restore(repo, baseline);
    const edit = path.join(temp, "edit"); await git(temp, "clone", repo, edit);
    await writeFile(path.join(edit, "pages/inbox.md"), "A valid committed change");
    await git(edit, "add", "."); await git(edit, "commit", "-m", "Later edit");
    const revision = await git(edit, "rev-parse", "HEAD"); await git(edit, "push", "origin", "HEAD:refs/heads/later");
    await target`UPDATE page_version SET note='Competing provenance' WHERE page_id=${id(109)} AND version=1`;
    const original = await snapshot(target);
    expect((await cli(["apply", "--target", targetUrl, "--repo", repo, "--baseline", baseline, "--revision", revision])).code).toBe(1);
    expect(await snapshot(target)).toEqual(original);
    const tree = await git(repo, "rev-parse", `${baseline}^{tree}`);
    const unrelated = (await exec("git", ["--git-dir", repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@localhost", "commit-tree", tree, "-m", "Unrelated root"])).stdout.trim();
    expect((await cli(["apply", "--target", targetUrl, "--repo", repo, "--baseline", baseline, "--revision", unrelated])).code).toBe(1);
  });

  it.each(["checksum", "history", "schema"])("refuses a damaged root snapshot (%s) before recovery", async (damage) => {
    const { repo, baseline } = await archive(), edit = path.join(temp, "edit"); await git(temp, "clone", repo, edit);
    const metaPath = path.join(edit, "manifest.json"), meta = JSON.parse(await readFile(metaPath, "utf8"));
    if (damage === "checksum") await writeFile(path.join(edit, "pages/inbox.md"), "Damaged fictional body");
    else if (damage === "history") { meta.versions = []; await writeFile(metaPath, JSON.stringify(meta)); }
    else { meta.pages[0].unexpected = "Fictional private marker"; await writeFile(metaPath, JSON.stringify(meta)); }
    await git(edit, "add", "."); const tree = await git(edit, "write-tree");
    const revision = await git(edit, "commit-tree", tree, "-m", "Damaged root");
    await git(edit, "update-ref", "refs/heads/damaged-root", revision); await git(edit, "push", "origin", "damaged-root");
    const before = await operational(target);
    const result = await cli(["restore", "--target", targetUrl, "--repo", repo, "--baseline", revision]);
    expect(result.code).toBe(1); expect((await snapshot(target)).pages).toHaveLength(0);
    expect(await operational(target)).toEqual(before);
    expect(result.stderr).not.toContain("Fictional private marker"); expect(result.stderr).not.toContain(temp);
    // The original separately pinned baseline remains usable.
    await restore(repo, baseline);
  });

  it("rejects an added empty Git tree instead of silently ignoring structure", async () => {
    const { repo, baseline } = await archive(); await restore(repo, baseline);
    const empty = await git(repo, "hash-object", "-w", "-t", "tree", "/dev/null");
    const original = await git(repo, "ls-tree", baseline);
    const tree = spawnSync("git", ["--git-dir", repo, "mktree"], {
      input: `${original}\n040000 tree ${empty}\textra\n`, encoding: "utf8",
    });
    expect(tree.status).toBe(0);
    const revision = await git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@localhost", "commit-tree", tree.stdout.trim(), "-p", baseline, "-m", "Empty directory");
    const before = await snapshot(target);
    const result = await cli(["apply", "--target", targetUrl, "--repo", repo, "--baseline", baseline, "--revision", revision]);
    expect(result.code).toBe(1); expect(result.stderr).toContain("unexpected empty directories");
    expect(await snapshot(target)).toEqual(before);
  });

  it.each(["bad//slug", "bad/", "a/" + "x".repeat(241)])("rejects unmappable slug %s before publishing", async (slug) => {
    await source`UPDATE page SET slug=${slug} WHERE id=${id(100)}`;
    const repo = path.join(temp, "unmappable.git");
    const result = await cli(["export", "--source", sourceUrl, "--out", repo]);
    expect(result.code).toBe(1); await expect(access(repo)).rejects.toThrow();
    expect(result.stderr).not.toContain(slug); expect(result.stderr).not.toContain(temp);
  });

  it("requires explicit targets, ignores app/environment files and refuses serving, same-source and unsupported URLs", async () => {
    const { repo, baseline } = await archive(), original = await snapshot(source);
    const envFile = path.join(temp, "private.env"); await writeFile(envFile, `DATABASE_URL=${sourceUrl}\n`);
    for (const ambient of [{ DATABASE_URL: sourceUrl }, { DATABASE_URL: "", LOR_ENV_FILE: envFile }]) {
      const result = await cli(["restore", "--repo", repo, "--baseline", baseline], ambient);
      expect(result.code).toBe(1); expect(result.stderr).toContain("missing or unsupported");
      // With explicit target, hostile ambient settings never redirect it.
      await restore(repo, baseline); await target`TRUNCATE page, page_version`;
      await ok(["restore", "--target", targetUrl, "--repo", repo, "--baseline", baseline], ambient);
      await target`TRUNCATE page, page_version`;
      const missingSource = await cli(["export", "--out", path.join(temp, "missing.git")], ambient);
      expect(missingSource.code).toBe(1); await expect(access(path.join(temp, "missing.git"))).rejects.toThrow();
    }
    const serving = sourceUrl.replace(`/${localDatabase(sourceUrl).database}?`, "/life_on_rails?");
    const inputs = [sourceUrl, serving, "postgres:///recovery_test", "postgres://localhost/recovery_test", targetUrl + "&options=-csearch_path=other",
      targetUrl + "&host=/another", targetUrl + "&dbname=life_on_rails", targetUrl + "&sslmode=disable", targetUrl + "#ignored"];
    for (const url of inputs) {
      const result = await cli(["restore", "--target", url, "--repo", repo, "--baseline", baseline], { DATABASE_URL: sourceUrl });
      expect(result.code).toBe(1); expect(result.stderr).not.toContain(localDatabase(sourceUrl).host);
    }
    expect(await snapshot(source)).toEqual(original); expect((await snapshot(target)).pages).toHaveLength(0);
    expect((await cli(["compare", "--source", sourceUrl, "--repo", repo, "--baseline", "pages"])).code).toBe(1);
    expect((await cli(["export", "--source", sourceUrl, "--source", targetUrl, "--out", path.join(temp, "unused")])).code).toBe(1);
  });

  it("checks the actual server socket before writing, rather than trusting the URL", async () => {
    const { repo, baseline } = await archive();
    const alias = path.join(temp, "socket-alias"), opts = localDatabase(targetUrl);
    const fs = await import("node:fs/promises"); await fs.mkdir(alias);
    // An alias of the socket file connects successfully, but is not a server socket directory.
    await fs.symlink(path.join(opts.host, `.s.PGSQL.${opts.port}`), path.join(alias, `.s.PGSQL.${opts.port}`));
    const url = `postgres:///${opts.database}?host=${alias}&port=${opts.port}`;
    const result = await cli(["restore", "--target", url, "--repo", repo, "--baseline", baseline], {
      PGHOST: "/unrelated", PGPORT: "1", PGDATABASE: "life_on_rails", PGUSER: "unrelated", DATABASE_URL: sourceUrl,
    });
    expect(result.code).toBe(1); expect(result.stderr).toContain("socket identity mismatch");
    expect(result.stderr).not.toContain(alias); expect((await snapshot(target)).pages).toHaveLength(0);
    await ok(["restore", "--target", `${targetUrl}&port=${opts.port}`, "--repo", repo, "--baseline", baseline], {
      PGHOST: "/unrelated", PGPORT: "1", PGDATABASE: "life_on_rails", PGUSER: "unrelated", DATABASE_URL: sourceUrl,
    });
    expect(await snapshot(target)).toEqual(await snapshot(source));
  });

  it("never borrows the caller's dirty index, checkout, Git config or notebook directory, including concurrent edits", async () => {
    const caller = path.join(temp, "caller"); await git(temp, "init", caller);
    await writeFile(path.join(caller, "other.txt"), "original"); await git(caller, "add", "."); await git(caller, "commit", "-m", "Caller");
    await writeFile(path.join(caller, "other.txt"), "staged"); await git(caller, "add", "."); await writeFile(path.join(caller, "other.txt"), "draft");
    const index = await readFile(path.join(caller, ".git/index")), config = await readFile(path.join(caller, ".git/config"));
    const hook = path.join(temp, "hook"); await writeFile(hook, "#!/bin/sh\nexit 99\n"); await chmod(hook, 0o755);
    const global = path.join(temp, "gitconfig"); await writeFile(global, `[core]\n hooksPath = ${hook}\n[init]\n templateDir = /missing/template\n`);
    const repo = path.join(temp, "clean.git");
    await ok(["export", "--source", sourceUrl, "--out", repo], { GIT_DIR: path.join(caller, ".git"), GIT_WORK_TREE: caller,
      GIT_INDEX_FILE: path.join(caller, ".git/index"), GIT_CONFIG_GLOBAL: global, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.bare", GIT_CONFIG_VALUE_0: "false", LOR_NOTEBOOK_DIR: caller }, caller);
    expect(await readFile(path.join(caller, ".git/index"))).toEqual(index); expect(await readFile(path.join(caller, ".git/config"))).toEqual(config);
    expect(await readFile(path.join(caller, "other.txt"), "utf8")).toBe("draft");
    await exportArchive(sourceUrl, path.join(temp, "concurrent.git"), async () => { await writeFile(path.join(caller, "other.txt"), "Concurrent caller edit"); });
    expect(await readFile(path.join(caller, ".git/index"))).toEqual(index); expect(await readFile(path.join(caller, "other.txt"), "utf8")).toBe("Concurrent caller edit");
    const unowned = await readFile(path.join(repo, "config"));
    expect((await cli(["export", "--source", sourceUrl, "--out", repo])).code).toBe(1);
    expect(await readFile(path.join(repo, "config"))).toEqual(unowned);
  });

  it("publishes exactly one complete archive when two exports compete", async () => {
    const repo = path.join(temp, "race.git");
    const results = await Promise.all([cli(["export", "--source", sourceUrl, "--out", repo]), cli(["export", "--source", sourceUrl, "--out", repo])]);
    expect(results.map((r) => r.code).sort()).toEqual([0, 1]);
    const baseline = JSON.parse(results.find((r) => r.code === 0)!.stdout).revision;
    await ok(["compare", "--source", sourceUrl, "--repo", repo, "--baseline", baseline]);
  });

  it.each(["fail init", "continue init", "move before commit", "symlink with trailing slash"])("preserves a replacement directory at a Git boundary (%s)", async (mode) => {
    const bin = await mkdtemp(path.join(temp, "bin-"));
    const repo = path.join(temp, "archive.git"), moved = path.join(temp, "moved.git");
    const gitBin = (await exec("which", ["git"])).stdout.trim();
    // Replace the path after the claim, at a deterministic Git boundary.
    // A local parent can be renamed without any failure of its own.
    await writeFile(path.join(bin, "git"), `#!${process.execPath}
const fs = require("node:fs"), cp = require("node:child_process");
const args = process.argv.slice(2), dest = ${JSON.stringify(repo)};
if (args.includes(${JSON.stringify(mode === "move before commit" ? "commit-tree" : "init")})) {
  fs.renameSync(dest, ${JSON.stringify(moved)});
  if (${JSON.stringify(mode)} === "symlink with trailing slash") {
    fs.symlinkSync(${JSON.stringify(moved)}, dest);
  } else {
    fs.mkdirSync(dest);
    fs.writeFileSync(dest + "/keep", "another operation");
  }
  if (${JSON.stringify(mode)} === "fail init") process.exit(1);
}
process.exit(cp.spawnSync(${JSON.stringify(gitBin)}, args, { stdio: "inherit" }).status ?? 1);
`, { mode: 0o755 });
    const args = ["export", "--source", sourceUrl, "--out", mode === "symlink with trailing slash" ? repo + "/" : repo];
    const result = await cli(args, { PATH: `${bin}:${process.env.PATH}` });
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).not.toContain(temp);
    if (mode === "symlink with trailing slash") {
      expect(await (await import("node:fs/promises")).readlink(repo)).toBe(moved);
      await expect(access(path.join(moved, "refs/heads/pages"))).rejects.toThrow();
      return;
    }
    expect(await readdir(repo)).toEqual(["keep"]);
    expect(await readFile(path.join(repo, "keep"), "utf8")).toBe("another operation");
    await access(moved);
    if (mode === "move before commit" && process.platform === "linux") {
      // commit-tree succeeded inside the pinned directory. Publishing the
      // ref was refused because its original name changed hands.
      expect(result.stderr).toContain("archive directory moved");
    }
    await expect(access(path.join(moved, "refs/heads/pages"))).rejects.toThrow();
    expect((await cli(args)).code).toBe(1);
    expect(await readdir(repo)).toEqual(["keep"]);
  });

  it("leaves no published ref after an interrupted export and never reuses its unfinished directory", async () => {
    const bin = path.join(temp, "bin"); await (await import("node:fs/promises")).mkdir(bin);
    const realGit = (await exec("which", ["git"])).stdout.trim(), marker = path.join(temp, "at-commit");
    // Pause exactly before the commit is created, after all blobs/tree objects are present.
    await writeFile(path.join(bin, "git"), `#!${process.execPath}\nconst fs=require('node:fs'), cp=require('node:child_process');\nconst args=process.argv.slice(2);\nif(args.includes('commit-tree')) { fs.writeFileSync(${JSON.stringify(marker)},'ready'); setInterval(()=>{},1000); }\nelse { const r=cp.spawnSync(${JSON.stringify(realGit)},args,{stdio:'inherit'}); process.exit(r.status??1); }\n`);
    await chmod(path.join(bin, "git"), 0o755);
    const repo = path.join(temp, "interrupted.git");
    const child = spawn(process.execPath, ["--import", tsx, script, "export", "--source", sourceUrl, "--out", repo], {
      cwd: root, detached: true, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, stdio: "ignore",
    });
    const watcher = (await import("node:fs")).watch(temp);
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("export did not reach commit gate")), 15_000);
        watcher.on("change", (_event, name) => { if (name === "at-commit") { clearTimeout(timeout); resolve(); } });
      });
    } finally { watcher.close(); process.kill(-child.pid!, "SIGKILL"); await once(child, "exit"); }
    expect(await git(repo, "show-ref").catch(() => "")).toBe("");
    const before = await readdir(repo);
    expect((await cli(["export", "--source", sourceUrl, "--out", repo])).code).toBe(1);
    expect(await readdir(repo)).toEqual(before);
    expect((await snapshot(source)).pages).toHaveLength(12); expect((await snapshot(target)).pages).toHaveLength(0);
  });
});
