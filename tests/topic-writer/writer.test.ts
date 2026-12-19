import { execFile, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { archiveGit, blob, checkConnection, localDatabase, makeTree, pinnedFiles, readSnapshot, type Snapshot } from "../../scripts/page-archive.js";
import { createTrialRepository, TopicWriter, TOPIC_REF, type TrialOptions } from "../../scripts/topic-writer.js";
import { createPage, pageHistory, readPage, searchPages, updatePage } from "../../src/server/memory/pages.js";
import { getChanges } from "../../src/server/memory/changes.js";
import { search } from "../../src/server/memory/search.js";

const exec = promisify(execFile);
const sourceUrl = process.env.LOR_TOPIC_SOURCE_URL ?? "", targetUrl = process.env.LOR_TOPIC_TARGET_URL ?? "";
const a = "00000000-0000-4000-8000-000000000011", b = "00000000-0000-4000-8000-000000000012";
const outside = "00000000-0000-4000-8000-000000000013";
const group = [{ id: a, slug: "topics/airship" }, { id: b, slug: "topics/harbor" }];
const agent = { via: "agent" as const, sourceRef: "fictional-thread" };
const body = "# Airship ☁\r\n\r\nSee [[notes/outside|the fictional map]].\r\n";
let source: postgres.Sql, target: postgres.Sql, temp: string, repository: string;
let opened: TopicWriter[] = [];
let children: ReturnType<typeof fork>[] = [];
const snap = (db: postgres.Sql): Promise<Snapshot> => db.begin((tx) => readSnapshot(tx)) as Promise<Snapshot>;
const git = (...args: string[]) => archiveGit(path.join(repository, ".git"), args).then((b) => b.toString().trim());
const opts = (extra: Partial<TrialOptions> = {}): TrialOptions => ({ databaseUrl: sourceUrl, repository, ...extra });
async function enroll(extra: Partial<TrialOptions> = {}) {
  const writer = await TopicWriter.enroll(opts(extra), group); opened.push(writer); return writer;
}
async function reopen(extra: Partial<TrialOptions> = {}) {
  const writer = await TopicWriter.open(opts(extra)); opened.push(writer); return writer;
}
async function fixture(db: postgres.Sql) {
  for (const [id, slug, title, content, head] of [
    [a, "topics/airship", "Airship", body, 4], [b, "topics/harbor", "Harbor", "A quiet fictional harbor.\n", 1],
    [outside, "notes/outside", "Map", "A map links to [[topics/airship|the airship]].\n", 1],
  ] as const) {
    await db`INSERT INTO public.page (id, slug, title, body, head_version, created_at, updated_at)
      VALUES (${id}, ${slug}, ${title}, ${content}, ${head}, '2026-01-01T01:02:03.123456Z', '2026-01-02T04:05:06.654321Z')`;
    await db`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, ${head}, ${title}, ${content}, 'agent', 'fictional-origin', '', '2026-01-02T04:05:06.654321Z')`;
    if (head === 4) await db`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, 1, 'Early airship', 'Old fictional airship.\r\n', 'seed', null, null, '2026-01-01T01:02:03.123456Z')`;
  }
}
async function clean(db: postgres.Sql) {
  await db`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await db`TRUNCATE public.page, public.page_version`;
}
async function rebuild(baseline: string) {
  const writer = await TopicWriter.rebuild(opts({ databaseUrl: targetUrl }), baseline); opened.push(writer); return writer;
}
async function child(mode: string, env: Record<string, string> = {}) {
  const process = fork(path.resolve("tests/topic-writer/worker.ts"), [mode], {
    execArgv: ["--import", import.meta.resolve("tsx")], env: { ...globalThis.process.env, LOR_TOPIC_REPOSITORY: repository, ...env },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  children.push(process);
  let diagnostics = "";
  process.stderr!.on("data", (b) => { diagnostics += b; });
  const message = new Promise<unknown>((resolve, reject) => {
    process.once("message", resolve);
    process.once("exit", (code) => { if (code) reject(new Error(`worker failed: ${diagnostics}`)); });
    process.once("error", reject);
  });
  return { process, message };
}

beforeAll(async () => {
  const src = localDatabase(sourceUrl), dst = localDatabase(targetUrl);
  if (!src.database.endsWith("_test") || !dst.database.endsWith("_test") || src.database === dst.database) throw new Error("two dedicated local *_test databases required");
  source = postgres({ ...src, max: 1, onnotice: () => {} }); target = postgres({ ...dst, max: 1, onnotice: () => {} });
  await source.begin((tx) => checkConnection(tx, src)); await target.begin((tx) => checkConnection(tx, dst));
});
beforeEach(async () => {
  await clean(source); await clean(target);
  await fixture(source);
  temp = await mkdtemp(path.join(tmpdir(), "lor-topic-trial-")); repository = path.join(temp, "trial");
  await createTrialRepository(repository);
});
afterEach(async () => {
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit"); child.kill("SIGKILL"); await exited;
    }
  }
  children = [];
  for (const w of opened) await w.close(); opened = [];
  await clean(source); await clean(target); await rm(temp, { recursive: true, force: true });
});
afterAll(async () => { await source?.end(); await target?.end(); });

describe("fictional topic writer", () => {
  it("pins exact sparse history and leaves HEAD, index, dirty files and unrelated rows intact", async () => {
    const before = await snap(source);
    await writeFile(path.join(repository, "draft.md"), "an unrelated draft\n");
    await exec("git", ["-C", repository, "add", "draft.md"]);
    await exec("git", ["-C", repository, "-c", "user.name=Fictional author", "-c", "user.email=fiction@example.invalid", "commit", "-m", "Fictional draft"]);
    await writeFile(path.join(repository, "draft.md"), "unsaved draft\n");
    const index = await readFile(path.join(repository, ".git/index")), head = await git("rev-parse", "HEAD");
    const writer = await enroll(), status = await writer.status();
    expect(await snap(source)).toEqual(before);
    expect(await git("show", `${status.baseline}:topics/airship.md`)).toBe(body.trim());
    expect(await git("show", `${status.baseline}:.lor/history/${a}/1.md`)).toBe("Old fictional airship.");
    const result = await writer.update({ slug: group[0]!.slug, base: 4, body: `${body}Flight is fictional.\r\n`, ...agent }, "replace-1");
    expect(result.page.version).toBe(5);
    expect(await git("rev-parse", "HEAD")).toBe(head); expect(await readFile(path.join(repository, ".git/index"))).toEqual(index);
    expect(await readFile(path.join(repository, "draft.md"), "utf8")).toBe("unsaved draft\n");
    const rebuilt = await rebuild(status.baseline!);
    const rebuiltState = await snap(target), after = await snap(source);
    expect(rebuiltState.pages).toEqual(after.pages.filter((p) => p.id !== outside));
    expect(rebuiltState.versions).toEqual(after.versions.filter((v) => v.page_id !== outside));
    expect(after.pages.find((p) => p.id === outside)).toEqual(before.pages.find((p) => p.id === outside));
    await rebuilt.reverse(); await rebuilt.teardown();
  });

  it("refuses unsafe defaults, foreign repositories and unexpected eligible topics before enrollment", async () => {
    await expect(TopicWriter.enroll(opts({ databaseUrl: "postgres:///life_on_rails?host=/tmp" }), group)).rejects.toThrow();
    await expect(TopicWriter.enroll(opts({ repository: "." }), group)).rejects.toThrow();
    await expect(TopicWriter.enroll(opts({ repository: process.cwd() }), group)).rejects.toThrow();
    await expect(createTrialRepository(repository)).rejects.toThrow();
    await expect(TopicWriter.enroll(opts(), group.slice(0, 1))).rejects.toThrow("explicit enrollment");
    await source`UPDATE public.page SET slug = 'topics/airship//bad' WHERE id = ${a}`;
    await expect(enroll()).rejects.toThrow();
    expect(await git("for-each-ref", "--format=%(refname)", "refs/lor/")).toBe("");
  });

  it("guards enrolled rows and history in another process, while ordinary reads and unrelated writes work", async () => {
    const writer = await enroll();
    const raw = await child("raw"); expect(await raw.message).toEqual(Array(10).fill("55000"));
    await once(raw.process, "exit");
    await expect(updatePage(source, { slug: group[0]!.slug, base: 4, body: "bypass", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    expect((await readPage(source, group[0]!.slug)).body).toBe(body);
    await updatePage(source, { slug: "notes/outside", base: 1, body: "A later fictional map.\n", ...agent });
    await createPage(source, { slug: "topics/new", title: "New", body: "Not enrolled.\n", ...agent });
    await writer.ensureFresh();
    const other = path.join(temp, "other"); await createTrialRepository(other);
    await expect(TopicWriter.open(opts({ repository: other }))).rejects.toThrow("another repository");
    await expect(writer.update({ slug: "topics/new", base: 1, body: "x", ...agent })).rejects.toThrow("not enrolled");
  });

  it("uses real append, find, dry run, no-op, diff, warnings and stale-base rules; receipts survive later edits", async () => {
    const writer = await enroll(), baseline = (await writer.status()).baseline!;
    const dry = { slug: group[0]!.slug, base: 4, find: "Airship", replace: "Balloon [^missing]", ...agent };
    expect((await writer.update({ ...dry, dryRun: true }, "find-1")).warnings).toHaveLength(1);
    expect((await writer.status()).projected).toBe(baseline);
    await expect(writer.update({ ...dry, in_digest: true } as typeof dry)).rejects.toThrow();
    expect((await writer.status()).projected).toBe(baseline);
    expect((await writer.update({ slug: dry.slug, base: 4, body, ...agent }, "noop")).changed).toBe(false);
    const find = await writer.update(dry, "find-1");
    expect(find.diff).toContain("Balloon"); expect(find.warnings).toHaveLength(1);
    await expect(writer.update({ slug: dry.slug, base: 4, body: "stale", ...agent })).rejects.toMatchObject({ code: "stale-base" });
    await expect(writer.update({ slug: dry.slug, append: "Append", ...agent })).rejects.toMatchObject({ code: "operation-id-required" });
    const append = { slug: dry.slug, append: "A fictional landing.\n", ...agent };
    const appended = await writer.update(append, "append-1");
    expect(appended.page.version).toBe(6);
    await writer.update({ slug: dry.slug, base: 6, body: `${appended.page.body}Later.\n`, ...agent }, "later");
    await expect(writer.update(append, "append-1")).rejects.toMatchObject({ code: "already-published", detail: { page_id: a, version: 6 } });
    await expect(writer.update({ ...append, append: "different" }, "append-1")).rejects.toMatchObject({ code: "operation-id-reused" });
    const restored = await rebuild(baseline);
    await expect(restored.update(append, "append-1")).rejects.toMatchObject({ code: "already-published", detail: { version: 6 } });
    expect((await readPage(target, dry.slug)).body.match(/A fictional landing/g)).toHaveLength(1);
    expect(await restored.read((tx) => pageHistory(tx, dry.slug))).toEqual(await pageHistory(source, dry.slug));
  });

  it("keeps both Git commits when UI amends renumber retained history, including an older receipt", async () => {
    const writer = await enroll(), baseline = (await writer.status()).baseline!;
    const first = { slug: group[0]!.slug, base: 4, body: "First fictional UI draft.\r\n", via: "ui" as const };
    await writer.update(first, "ui-first"); const firstCommit = (await writer.status()).projected!;
    await writer.update({ ...first, base: 5, body: "Final fictional UI draft.\r\n" }, "ui-amend");
    expect((await pageHistory(source, first.slug)).map((v) => v.version)).toEqual([6, 4, 1]);
    expect(await git("show", `${firstCommit}:topics/airship.md`)).toBe("First fictional UI draft.");
    const restored = await rebuild(baseline);
    expect((await snap(target)).versions).toEqual((await snap(source)).versions.filter((v) => v.page_id !== outside));
    await expect(restored.update(first, "ui-first")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  });

  it("serializes two competing editors and never publishes a stale replacement", async () => {
    const first = await enroll(), second = await reopen();
    const results = await Promise.allSettled([
      first.update({ slug: group[0]!.slug, base: 4, body: "First editor.\n", ...agent }, "race-a"),
      second.update({ slug: group[0]!.slug, base: 4, body: "Second editor.\n", ...agent }, "race-b"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "stale-base" } });
    expect(await git("rev-list", "--count", TOPIC_REF)).toBe("2");
  });

  for (const point of ["before-ref", "after-ref"] as const) {
    it(`finishes enrollment after a fresh process dies at ${point}`, async () => {
      const before = await snap(source);
      const worker = await child("enroll", { LOR_TOPIC_INPUT: JSON.stringify(group), LOR_TOPIC_KILL_AT: point });
      await worker.message; worker.process.kill("SIGKILL"); await once(worker.process, "exit");
      await expect(updatePage(source, { slug: group[0]!.slug, base: 4, body: "Bypass pending enrollment", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
      const restarted = await reopen();
      expect((await restarted.status()).baseline).toMatch(/^[a-f0-9]{40}$/);
      expect(await snap(source)).toEqual(before);
      expect(await git("rev-list", "--count", TOPIC_REF)).toBe("1");
    });
  }

  for (const point of ["before-ref", "after-ref", "after-commit"] as const) {
    it(`recovers once after a fresh process dies at ${point}, including a lost append reply`, async () => {
      const writer = await enroll(), baseline = (await writer.status()).baseline!;
      const append = { slug: group[0]!.slug, append: "One fictional landing.\n", ...agent };
      const worker = await child("update", { LOR_TOPIC_INPUT: JSON.stringify(append), LOR_TOPIC_OPERATION: "crash-append", LOR_TOPIC_KILL_AT: point });
      expect(await worker.message).toEqual({ point });
      worker.process.kill("SIGKILL"); await once(worker.process, "exit");
      const restarted = await reopen();
      if (point === "before-ref") {
        expect((await readPage(source, append.slug)).version).toBe(4);
        await restarted.update(append, "crash-append");
      } else await expect(restarted.update(append, "crash-append")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
      expect((await readPage(source, append.slug)).body.match(/One fictional landing/g)).toHaveLength(1);
      const restored = await rebuild(baseline);
      await expect(restored.update(append, "crash-append")).rejects.toMatchObject({ code: "already-published" });
    });
  }

  it("recovers an interrupted UI amend with exact retained rows and both published drafts", async () => {
    const writer = await enroll(), baseline = (await writer.status()).baseline!;
    await writer.update({ slug: group[0]!.slug, base: 4, body: "First UI draft.\r\n", via: "ui" }, "ui-before-crash");
    const first = (await writer.status()).projected!;
    const request = { slug: group[0]!.slug, base: 5, body: "Amended UI draft.\r\n", via: "ui" as const };
    const worker = await child("update", { LOR_TOPIC_INPUT: JSON.stringify(request), LOR_TOPIC_OPERATION: "ui-crash", LOR_TOPIC_KILL_AT: "after-ref" });
    await worker.message; worker.process.kill("SIGKILL"); await once(worker.process, "exit");
    const restarted = await reopen();
    expect(await git("show", `${first}:topics/airship.md`)).toBe("First UI draft.");
    expect((await pageHistory(source, request.slug)).map((v) => v.version)).toEqual([6, 4, 1]);
    const restored = await rebuild(baseline);
    expect((await snap(target)).versions).toEqual((await snap(source)).versions.filter((v) => v.page_id !== outside));
    await expect(restarted.update(request, "ui-crash")).rejects.toMatchObject({ code: "already-published" });
    await expect(restored.update(request, "ui-crash")).rejects.toMatchObject({ code: "already-published" });
  });

  it("gates same-process reads after a SQL failure until reconciliation succeeds", async () => {
    let fail = false;
    const writer = await enroll({ boundary: async (point, tx) => { if (fail && point === "after-projection") await tx!`SELECT 1 / 0`; } });
    fail = true;
    await expect(writer.update({ slug: group[0]!.slug, base: 4, body: "Published fictional edit.\n", ...agent }, "pending")).rejects.toMatchObject({ code: "publication-pending", detail: { page_id: a, version: 5 } });
    expect((await readPage(source, group[0]!.slug)).version).toBe(4); // raw SQL cannot attest freshness
    let called = false;
    await expect(writer.read(async () => { called = true; })).rejects.toThrow(); expect(called).toBe(false);
    fail = false;
    await expect(writer.read(async (tx) => { await tx`UPDATE public.page SET body = 'bypass through read' WHERE id = ${a}`; })).rejects.toMatchObject({ code: "55000" });
    expect((await writer.read((tx) => readPage(tx, group[0]!.slug))).version).toBe(5);
  });

  it("isolates enrollment, edits, rebuild and reversal from unrelated, unmappable pages", async () => {
    // A valid database slug need not be representable as a Git path.
    await source`UPDATE public.page SET slug = 'notes/trailing/' WHERE id = ${outside}`;
    await target`INSERT INTO public.page (id, slug, title, body, head_version)
      VALUES (${outside}, 'notes/trailing/', 'Unrelated', 'Keep me', 1)`;
    const writer = await enroll();
    const baseline = (await writer.status()).baseline!;
    await writer.update({ slug: group[0]!.slug, base: 4, body: "Updated.\n", ...agent }, "isolated");
    await writer.ensureFresh();
    const restored = await rebuild(baseline);
    await restored.reverse();
    expect((await target`SELECT body FROM public.page WHERE id = ${outside}`)[0]!.body).toBe("Keep me");
    await writer.reverse();
  });

  it("keeps the snapshot scoped when an unrelated write commits between its two queries", async () => {
    const writer = await enroll();
    const snapshot = await writer.read((tx) => readSnapshot(tx, async () => {
      await updatePage(source, { slug: "notes/outside", base: 1, body: "New map.\n", ...agent });
    }, group.map((p) => p.id)));
    expect(snapshot.pages.map((p) => p.slug)).toEqual(group.map((p) => p.slug));
    expect(snapshot.versions.every((v) => v.page_id !== outside)).toBe(true);
    expect((await readPage(source, "notes/outside")).version).toBe(2);
    await writer.ensureFresh();
  });

  it("refuses invalid JSON, invalid fields and a moved checkout without leaking the path", async () => {
    const writer = await enroll(), baseline = (await writer.status()).baseline!;
    const repo = path.join(repository, ".git");
    for (const metadata of ["{", '{"pages":"private input"}']) {
      const tree = await makeTree(repo, new Map([[".lor/manifest.json", metadata]]));
      const head = (await archiveGit(repo, ["commit-tree", tree, "-p", baseline], "Invalid manifest\n")).toString().trim();
      await git("update-ref", TOPIC_REF, head);
      await expect(writer.ensureFresh()).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    }
    await git("update-ref", TOPIC_REF, baseline);
    await rename(repository, repository + "-moved");
    for (const operation of [() => writer.ensureFresh(), () => reopen()]) {
      await expect(operation()).rejects.toMatchObject({ code: "topic-writer-unavailable",
        message: expect.not.stringContaining(temp) });
    }
  });

  it("rejects malformed metadata and unexpected paths before rebuilding any rows", async () => {
    const writer = await enroll(), baseline = (await writer.status()).baseline!;
    const files = new Map<string, string>(), repo = path.join(repository, ".git");
    for (const [name, file] of await pinnedFiles(repo, baseline)) files.set(name, await blob(repo, file));
    const manifest = JSON.parse(files.get(".lor/manifest.json")!);
    manifest.parent = baseline; manifest.pages[0].head_version = 3;
    files.set(".lor/manifest.json", JSON.stringify(manifest));
    const bad = (await archiveGit(repo, ["commit-tree", await makeTree(repo, files), "-p", baseline], "Malformed fictional metadata\n")).toString().trim();
    await git("update-ref", TOPIC_REF, bad);
    await expect(writer.ensureFresh()).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(rebuild(baseline)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    expect((await snap(target)).pages).toHaveLength(0);
    const good = JSON.parse(await git("show", `${baseline}:.lor/manifest.json`)); good.parent = baseline;
    files.set(".lor/manifest.json", JSON.stringify(good)); files.set("extra.md", "Unexpected fictional file.\n");
    const extra = (await archiveGit(repo, ["commit-tree", await makeTree(repo, files), "-p", baseline], "Unexpected path\n")).toString().trim();
    await git("update-ref", TOPIC_REF, extra);
    await expect(writer.ensureFresh()).rejects.toThrow("unexpected topic paths");
  });

  it("refuses missing Git, malformed objects, ancestry races and unexplained row divergence", async () => {
    const writer = await enroll(), baseline = (await writer.status()).baseline!;
    await git("update-ref", "-d", TOPIC_REF);
    await expect(writer.ensureFresh()).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await git("update-ref", TOPIC_REF, baseline);
    const priorPath = process.env.PATH;
    try { process.env.PATH = temp; await expect(writer.ensureFresh()).rejects.toMatchObject({ code: "topic-writer-unavailable", message: "local Git command failed" }); }
    finally { process.env.PATH = priorPath; }
    const tree = await git("rev-parse", `${baseline}^{tree}`);
    const bad = (await archiveGit(path.join(repository, ".git"), ["commit-tree", tree, "-p", baseline], "Unexpected ancestry\n")).toString().trim();
    await git("update-ref", TOPIC_REF, bad);
    await expect(writer.ensureFresh()).rejects.toThrow("ancestry");
    await git("update-ref", TOPIC_REF, baseline);
    await source.begin(async (tx) => {
      await tx`SELECT set_config('lor_topic_trial.writing', txid_current()::text, true)`;
      await tx`UPDATE public.page SET updated_at = now() WHERE id = ${a}`;
    });
    await expect(writer.ensureFresh()).rejects.toThrow("diverged");
  });

  it("rejects a competing private ref update without overwriting it", async () => {
    let race = false, competitor = "";
    const writer = await enroll({ boundary: async (point) => {
      if (race && point === "before-ref") {
        race = false;
        const parent = await git("rev-parse", TOPIC_REF), tree = await git("rev-parse", `${parent}^{tree}`);
        competitor = (await archiveGit(path.join(repository, ".git"), ["commit-tree", tree, "-p", parent], "Fictional competitor\n")).toString().trim();
        await git("update-ref", TOPIC_REF, competitor, parent);
      }
    } });
    race = true;
    await expect(writer.update({ slug: group[0]!.slug, base: 4, body: "Raced edit.\n", ...agent }, "ref-race")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    expect(await git("rev-parse", TOPIC_REF)).toBe(competitor);
    expect((await readPage(source, group[0]!.slug)).version).toBe(4);
    await expect(writer.ensureFresh()).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  });

  it("rebuilds beside unrelated rows, refuses ID/slug collisions and reverses only after later edits", async () => {
    const writer = await enroll(), baseline = (await writer.status()).baseline!;
    await writer.update({ slug: group[0]!.slug, base: 4, body: `${body}A later voyage.\n`, ...agent }, "later-voyage");
    for (const [id, slug] of [[a, "notes/collision"], [outside, group[0]!.slug]] as const) {
      await target`INSERT INTO public.page (id, slug, title, body, head_version) VALUES (${id}, ${slug}, 'Collision', '', 1)`;
      await target`INSERT INTO public.page_version (page_id, version, title, body, via) VALUES (${id}, 1, 'Collision', '', 'seed')`;
      await expect(rebuild(baseline)).rejects.toThrow("collides"); await clean(target);
    }
    await createPage(target, { slug: "notes/outside", title: "Map", body: "See [[topics/airship]].\n", ...agent });
    const unrelated = await readPage(target, "notes/outside");
    const restored = await rebuild(baseline);
    expect((await readPage(target, group[0]!.slug)).body).toContain("later voyage");
    expect(await readPage(target, "notes/outside")).toEqual(unrelated);
    expect((await searchPages(target, "voyage"))[0]!.slug).toBe(group[0]!.slug);
    expect((await search(target, { q: "voyage" }))[0]!.kind).toBe("page");
    expect((await getChanges(target, new Date("2026-01-01T00:00:00Z"))).results.find((g) => g.kind === "page")!.items.some((p) => p.id === group[0]!.slug)).toBe(true);
    const beforeReverse = await snap(source);
    await writer.reverse(); expect(await snap(source)).toEqual(beforeReverse);
    await expect(reopen()).rejects.toThrow("inactive");
    await expect(writer.update({ slug: group[0]!.slug, base: 5, body: "wrong writer", ...agent })).rejects.toThrow("inactive");
    const returned = await updatePage(source, { slug: group[0]!.slug, base: 5, append: "Original writer again.\n", ...agent });
    expect(returned.page.version).toBe(6); expect(returned.page.body).toContain("later voyage");
    expect(await git("show", `${baseline}:topics/airship.md`)).toBe(body.trim());
    await writer.teardown();
    expect(await source`SELECT to_regnamespace('lor_topic_trial') AS schema`).toMatchObject([{ schema: null }]);
    await restored.reverse(); await restored.teardown();
  });
});
