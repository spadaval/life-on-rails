import { fork } from "node:child_process";
import { once } from "node:events";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { installMixedPageTrial } from "../../scripts/mixed-page-trial.js";
import { archiveGit, readSnapshot } from "../../scripts/page-archive.js";
import { TOPIC_REF } from "../../scripts/topic-writer.js";
import { DATED_REF, validDatedSlug } from "../../scripts/dated-writer.js";
import { registerPageWriter, withPageRead } from "../../src/server/memory/client.js";
import { createPage, listPages, pageHistory, readPage, updatePage } from "../../src/server/memory/pages.js";
import { agent, checkedDatabase, clean, dayId, daySlug, fixture, topicId, topicSlug } from "./fixture.js";

const url = process.env.LOR_TOPIC_SOURCE_URL ?? "";
let db: postgres.Sql, observer: postgres.Sql;
let f: Awaited<ReturnType<typeof fixture>>;
let trial: Awaited<ReturnType<typeof installMixedPageTrial>> | undefined;
let topicFault = "", datedFault = "";
const workers: ReturnType<typeof fork>[] = [];
const snapshot = () => observer.begin(tx => readSnapshot(tx));
const bind = async () => trial = await installMixedPageTrial(db, f.options);
const update = (slug: string) => ({ slug, base: 4, append: "Latest fictional edit.\r\n", ...agent });
async function pending(which: "topic" | "dated") {
  if (which === "topic") topicFault = "after-ref"; else datedFault = "after-ref";
  try { await expect(f[which].update(update(which === "topic" ? topicSlug : daySlug), which + "-pending")).rejects.toMatchObject({ code: "publication-pending" }); }
  finally { topicFault = datedFault = ""; }
}
beforeAll(async () => { db = await checkedDatabase(url); observer = await checkedDatabase(url); });
beforeEach(async () => {
  await clean(db); topicFault = datedFault = "";
  f = await fixture(db, url, {
    topic: async p => { if (p === topicFault) throw Error("fictional topic interruption"); },
    dated: async p => { if (p === datedFault) throw Error("fictional dated interruption"); },
  });
});
afterEach(async () => {
  for (const worker of workers.splice(0)) if (worker.exitCode === null && worker.signalCode === null) {
    const exited = once(worker, "exit"); worker.kill("SIGKILL"); await exited;
  }
  await trial?.close(); trial = undefined;
  await f?.close(); await db`DROP SCHEMA IF EXISTS lor_mixed_test CASCADE`; await clean(db);
});
afterAll(async () => { await db?.end(); await observer?.end(); });

it.each([["topic"], ["dated"], ["topic", "dated"], ["dated", "topic"]] as const)("repairs pending saves in publication order %j exactly once", async (...order) => {
  await bind();
  await db.unsafe(`CREATE SCHEMA lor_mixed_test;
    CREATE TABLE lor_mixed_test.updates (slug text NOT NULL);
    CREATE FUNCTION lor_mixed_test.count_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO lor_mixed_test.updates VALUES (NEW.slug); RETURN NEW; END $$;
    CREATE TRIGGER lor_mixed_count AFTER UPDATE ON public.page
      FOR EACH ROW EXECUTE FUNCTION lor_mixed_test.count_update()`);
  const original = await snapshot();
  for (const which of order) await pending(which);
  expect(await snapshot()).toEqual(original);
  const repaired = await withPageRead(db, tx => readSnapshot(tx as postgres.TransactionSql));
  expect(repaired.versions.filter(v => v.version <= 4)).toEqual(original.versions);
  for (const [which, slug, id] of [["topic", topicSlug, topicId], ["dated", daySlug, dayId]] as const) {
    const changed = (order as readonly string[]).includes(which), page = repaired.pages.find(p => p.slug === slug)!;
    expect(page.head_version).toBe(changed ? 5 : 4);
    expect(repaired.versions.filter(v => v.page_id === id).map(v => v.version)).toEqual(changed ? [1, 4, 5] : [1, 4]);
    const repo = f.options[which].repository, ref = which === "topic" ? TOPIC_REF : DATED_REF;
    expect((await archiveGit(path.join(repo, ".git"), ["show", `${ref}:${which === "dated" ? "Journal/" : ""}${slug}.md`])).toString()).toBe(page.body);
    const manifest = JSON.parse((await archiveGit(path.join(repo, ".git"), ["show", `${ref}:.lor/manifest.json`])).toString());
    expect(manifest.receipts).toHaveLength(changed ? 1 : 0);
    if (changed) await expect(f[which].update(update(slug), which + "-pending")).rejects.toMatchObject({ code: "already-published" });
  }
  expect(await trial!.writer.read(tx => readSnapshot(tx as postgres.TransactionSql))).toEqual(repaired);
  expect(await snapshot()).toEqual(repaired);
  const updates = await observer`SELECT slug, count(*)::int AS n FROM lor_mixed_test.updates GROUP BY slug ORDER BY slug`;
  expect(updates).toEqual([...order].map(which => ({ slug: which === "topic" ? topicSlug : daySlug, n: 1 })).sort((a, b) => a.slug.localeCompare(b.slug)));
  expect(await readFile(path.join(f.options.dated.repository, "Journal", daySlug + ".md"), "utf8")).toBe(repaired.pages.find(p => p.slug === daySlug)!.body);
});

it("rolls back the first SQL repair when the second fails, before any fallback read", async () => {
  await bind(); const before = await snapshot();
  const controls = await observer`SELECT projected FROM lor_topic_trial.control UNION ALL SELECT projected FROM lor_dated_writer.control`;
  await pending("topic"); await pending("dated"); datedFault = "after-projection";
  const callback = vi.fn();
  await expect(trial!.writer.read(callback)).rejects.toThrow("fictional dated interruption");
  expect(callback).not.toHaveBeenCalled(); expect(await snapshot()).toEqual(before);
  expect(await observer`SELECT projected FROM lor_topic_trial.control UNION ALL SELECT projected FROM lor_dated_writer.control`).toEqual(controls);
  // Git/files are durable independent of SQL's rollback.
  expect(await readFile(path.join(f.options.dated.repository, "Journal", daySlug + ".md"), "utf8")).toContain("Latest fictional edit");
  datedFault = "";
  expect((await trial!.writer.read(tx => readSnapshot(tx as postgres.TransactionSql))).pages.every(p => p.head_version === 5)).toBe(true);
});

it("clears topic write permission before starting the dated repair", async () => {
  await pending("topic"); await pending("dated");
  let checked = false;
  trial = await installMixedPageTrial(db, { ...f.options, dated: { ...f.options.dated, boundary: async (point, tx) => {
    if (point !== "after-projection" || !tx) return;
    const [settings] = await tx`SELECT current_setting('lor_topic_trial.writing', true) AS topic,
      current_setting('lor_dated_writer.writing', true) = txid_current()::text AS dated`;
    expect(settings).toMatchObject({ topic: "", dated: true }); checked = true;
  } } });
  expect(checked).toBe(true);
});

it("holds both locks through the callback, releases on error, and removes both write permissions", async () => {
  await bind(); await pending("topic"); await pending("dated");
  await expect(trial!.writer.read(async tx => {
    const [settings] = await tx`SELECT current_setting('lor_topic_trial.writing', true) AS topic, current_setting('lor_dated_writer.writing', true) AS dated`;
    expect(settings).toMatchObject({ topic: "", dated: "" });
    await observer.begin(async other => {
      const [locks] = await other`SELECT pg_try_advisory_xact_lock(190027, 1) AS topic, pg_try_advisory_xact_lock(190027, 2) AS dated`;
      expect(locks).toMatchObject({ topic: false, dated: false });
    });
    throw Error("fictional callback failure");
  })).rejects.toThrow("fictional callback failure");
  await observer.begin(async tx => {
    const [locks] = await tx`SELECT pg_try_advisory_xact_lock(190027, 1) AS topic, pg_try_advisory_xact_lock(190027, 2) AS dated`;
    expect(locks).toMatchObject({ topic: true, dated: true });
  });
  expect((await readPage(db, topicSlug)).version).toBe(5);
});

it.each(["topic", "dated"] as const)("blocks a concurrent %s save until the mixed callback completes", async which => {
  await bind();
  let saving: Promise<unknown> | undefined;
  await trial!.writer.read(async tx => {
    const before = await readSnapshot(tx as postgres.TransactionSql);
    saving = f[which].update(update(which === "topic" ? topicSlug : daySlug), "competing-save");
    await vi.waitFor(async () => {
      const [row] = await observer`SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory'
        AND classid = 190027 AND objid = ${which === "topic" ? 1 : 2} AND NOT granted) AS waiting`;
      expect(row!.waiting).toBe(true);
    });
    expect(await readSnapshot(tx as postgres.TransactionSql)).toEqual(before);
  });
  await saving;
  expect((await readPage(db, which === "topic" ? topicSlug : daySlug)).version).toBe(5);
});

it("takes the dated lock before any page read or row lock while another operation holds it", async () => {
  await bind(); let reading: Promise<unknown> | undefined;
  await observer.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
    reading = trial!.writer.read(async () => "complete");
    await vi.waitFor(async () => {
      const [row] = await tx`SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory'
        AND classid = 190027 AND objid = 2 AND NOT granted) AS waiting`;
      expect(row!.waiting).toBe(true);
    });
    // This would fail NOWAIT if the mixed reader touched either table before lock 2.
    await tx`LOCK TABLE public.page, public.page_version IN ACCESS EXCLUSIVE MODE NOWAIT`;
  });
  expect(await reading).toBe("complete");
});

it.each(["topic", "dated"] as const)("keeps the other group and ordinary pages usable during a %s outage", async which => {
  await bind();
  await createPage(db, { slug: "topics/new", title: "Ordinary topic", body: "SQL only", ...agent });
  const repo = f.options[which].repository;
  await rename(repo, repo + "-away");
  try {
    const healthy = which === "topic" ? daySlug : topicSlug;
    expect((await readPage(db, healthy)).version).toBe(4);
    expect((await readPage(db, "topics/new")).body).toBe("SQL only");
    await expect(readPage(db, which === "topic" ? topicSlug : daySlug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(listPages(db, "topics/")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await updatePage(db, update(healthy), "healthy-save");
    const scoped = await trial!.writer.readScoped(tx => tx`SELECT slug FROM public.page
      WHERE ${which === "topic" ? tx`slug <> ${topicSlug}` : tx`slug NOT LIKE 'days/%' AND slug NOT LIKE 'weeks/%'`}`,
    { topics: which !== "topic", dated: which !== "dated" });
    expect(scoped.map(p => p.slug)).toContain(healthy);
  } finally { await rename(repo + "-away", repo); }
});

it("routes only first dates and frozen topics, preserves duplicate refusal, and rejects a second registration", async () => {
  await bind();
  await expect(installMixedPageTrial(db, f.options)).rejects.toMatchObject({ code: "writer-already-selected" });
  await pending("topic");
  const pendingProjection = await snapshot();
  await expect(installMixedPageTrial(db, f.options)).rejects.toMatchObject({ code: "writer-already-selected" });
  expect(await snapshot()).toEqual(pendingProjection);
  await expect(createPage(db, { slug: topicSlug, title: "Duplicate", body: "duplicate", ...agent })).rejects.toMatchObject({ code: "page-exists", detail: { existing: topicSlug } });
  for (const slug of ["days/2026-12-02", "weeks/2026-w50"]) {
    await createPage(db, { slug, title: "First date", body: "New fictional date", ...agent }, slug.replace("/", ":") + ":create");
    expect((await readPage(db, slug)).version).toBe(1);
    expect(await readFile(path.join(f.options.dated.repository, "Journal", slug + ".md"), "utf8")).toBe("New fictional date");
  }
  await createPage(db, { slug: "topics/new", title: "New SQL topic", body: "Ordinary", ...agent });
  await updatePage(db, { slug: "topics/new", base: 1, body: "Still ordinary", ...agent });
  expect(await observer`SELECT slug FROM lor_topic_trial.member`).toMatchObject([{ slug: topicSlug }]);
});

it("forwards the exact trusted slug and leaves prefix listings mixed", async () => {
  const selections: (string | undefined)[] = [];
  const detach = registerPageWriter(db, {
    async read(reader, slug) { selections.push(slug); return reader(db); }, update: vi.fn(),
  }, () => true);
  try {
    await readPage(db, topicSlug); await pageHistory(db, daySlug); await listPages(db, "topics/");
    expect(selections).toEqual([topicSlug, daySlug, undefined]);
  } finally { detach(); }
});

it("reverses only topics, refuses the stale coordinator, and leaves the dated draft, history and guards intact", async () => {
  await bind();
  await updatePage(db, update(topicSlug), "before-reverse");
  await f.dated.beginSession(daySlug, 4, "fictional-file-session");
  const draftPath = path.join(f.options.dated.repository, "Journal", daySlug + ".md");
  await writeFile(draftPath, "Saved fictional journal draft.\r\n");
  const history = await pageHistory(db, daySlug), status = await f.dated.status();
  await f.topic.reverse();
  await expect(trial!.writer.read(async () => {})).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  await expect(trial!.writer.update({ slug: topicSlug, base: 5, body: "Stale writer", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  trial!.detach();
  const detach = registerPageWriter(db, f.dated, validDatedSlug);
  try {
    await updatePage(db, { slug: topicSlug, base: 5, append: "Ordinary writer again.", ...agent });
    expect((await readPage(db, topicSlug)).version).toBe(6);
    expect(await pageHistory(db, daySlug)).toEqual(history);
    expect(await f.dated.status()).toEqual(status);
    expect(await readFile(draftPath, "utf8")).toBe("Saved fictional journal draft.\r\n");
    await expect(updatePage(db, update(daySlug), "draft-must-survive")).rejects.toMatchObject({ code: "file-session" });
    await expect(observer`UPDATE public.page SET body = 'bypass' WHERE slug = ${daySlug}`).rejects.toMatchObject({ code: "55000" });
    await createPage(db, { slug: "days/2026-12-03", title: "Next date", body: "Journal still saves.", ...agent }, "after-topic-reverse");
    expect((await readPage(db, "days/2026-12-03")).body).toBe("Journal still saves.");
  } finally { detach(); }
});

it.each(["page:guard", "page:truncate", "page_version:guard", "page_version:truncate", "function"])("refuses an altered topic guard %s", async changed => {
  await bind();
  if (changed === "function") await observer.unsafe("CREATE OR REPLACE FUNCTION lor_topic_trial.guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$");
  else {
    const [table, suffix] = changed.split(":");
    await observer.unsafe(`ALTER TABLE public.${table} DISABLE TRIGGER lor_topic_${suffix}`);
  }
  const callback = vi.fn();
  await expect(trial!.writer.read(callback)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(callback).not.toHaveBeenCalled();
});

it("maps missing topic schema to storage refusal for mixed reads and new trials, keeping dated reads usable", async () => {
  const { getNotes } = await import("../../src/server/memory/notes.js");
  const { writer } = await bind();
  await f.topic.reverse();
  await f.topic.teardown();
  const refused = { code: "topic-writer-unavailable" };
  const reader = vi.fn();
  await expect(writer.read(reader)).rejects.toMatchObject(refused);
  expect(reader).not.toHaveBeenCalled();
  await expect(listPages(db)).rejects.toMatchObject(refused);
  expect(await getNotes(db, { slug: topicSlug })).toMatchObject({ page: null, unavailableGroups: { topics: [topicSlug], dated: false }, pages: [{ slug: daySlug }] });
  await expect(installMixedPageTrial(observer, f.options)).rejects.toMatchObject(refused);
  expect((await readPage(db, daySlug)).version).toBe(4);
});

it("refuses held read and write handles once closed without masking reader errors", async () => {
  const installed = await bind();
  const { writer } = installed;
  const failure = Object.assign(new Error("fictional reader error"), { code: "42P01" });
  await expect(writer.read(async () => { throw failure; })).rejects.toBe(failure);
  const before = await snapshot();
  await installed.close();
  const refused = { code: "topic-writer-unavailable" };
  await expect(writer.read(vi.fn())).rejects.toMatchObject(refused);
  for (const slug of [topicSlug, daySlug]) {
    await expect(writer.update(update(slug), "closed-trial")).rejects.toMatchObject(refused);
  }
  for (const slug of [topicSlug, "days/2026-12-04"]) {
    await expect(writer.create({ slug, title: "Unused", body: "Unused", ...agent }, "closed-create")).rejects.toMatchObject(refused);
  }
  expect(await snapshot()).toEqual(before);
});

it("refuses a missing topic trigger before returning a mixed read", async () => {
  await bind(); await observer`DROP TRIGGER lor_topic_guard ON public.page_version`;
  const callback = vi.fn();
  await expect(trial!.writer.read(callback)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(callback).not.toHaveBeenCalled();
});

it.each(["topic", "dated"] as const)("refuses a mismatched %s chain without publishing a partial result", async which => {
  await bind(); const before = await snapshot();
  await pending(which === "topic" ? "dated" : "topic");
  const repo = path.join(f.options[which].repository, ".git"), ref = which === "topic" ? TOPIC_REF : DATED_REF;
  const parent = (await archiveGit(repo, ["rev-parse", ref])).toString().trim();
  const tree = (await archiveGit(repo, ["rev-parse", parent + "^{tree}"])).toString().trim();
  const bad = (await archiveGit(repo, ["commit-tree", tree, "-p", parent], "Fictional mismatch\n")).toString().trim();
  await archiveGit(repo, ["update-ref", ref, bad]);
  const callback = vi.fn(); await expect(trial!.writer.read(callback)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(callback).not.toHaveBeenCalled(); expect(await snapshot()).toEqual(before);
});

it("refuses unrelated pools, duplicate repositories, overlap, changed markers and a foreign repository", async () => {
  const otherUrl = process.env.LOR_TOPIC_TARGET_URL!;
  await expect(installMixedPageTrial(db, { ...f.options, dated: { ...f.options.dated, databaseUrl: otherUrl } })).rejects.toThrow("same explicit");
  await expect(installMixedPageTrial(db, { ...f.options, topic: { ...f.options.topic, databaseUrl: otherUrl }, dated: { ...f.options.dated, databaseUrl: otherUrl } })).rejects.toThrow("identity mismatch");
  await expect(installMixedPageTrial(db, { ...f.options, topic: { ...f.options.topic, repository: f.options.dated.repository } })).rejects.toThrow("distinct");
  await observer`INSERT INTO lor_topic_trial.member (id, slug) VALUES (${dayId}, ${daySlug})`;
  await expect(bind()).rejects.toThrow("overlaps"); await observer`DELETE FROM lor_topic_trial.member WHERE id = ${dayId}`;
  await bind();
  const marker = path.join(f.options.topic.repository, ".git/lor-topic-rehearsal");
  await writeFile(marker, "foreign\n");
  await expect(trial!.writer.read(async () => {})).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  await expect(installMixedPageTrial(observer, f.options)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
});

it("recovers both pending repairs in a new process after death between them", async () => {
  const before = await snapshot(); await pending("topic"); await pending("dated");
  const worker = fork(path.resolve("tests/mixed-page-writer/worker.ts"), [], {
    execArgv: ["--import", import.meta.resolve("tsx")], stdio: ["ignore", "pipe", "pipe", "ipc"],
    env: { ...process.env, LOR_MIXED_TOPIC: f.options.topic.repository, LOR_MIXED_DATED: f.options.dated.repository, LOR_MIXED_STOP: "1" },
  });
  workers.push(worker); let diagnostic = ""; worker.stderr!.on("data", b => { diagnostic += b; });
  await new Promise<void>((resolve, reject) => {
    worker.once("message", () => resolve()); worker.once("error", reject);
    worker.once("exit", () => reject(Error(diagnostic || "worker exited before boundary")));
  });
  const exited = once(worker, "exit"); worker.kill("SIGKILL"); await exited;
  expect(await snapshot()).toEqual(before);
  const recovered = fork(path.resolve("tests/mixed-page-writer/worker.ts"), [], {
    execArgv: ["--import", import.meta.resolve("tsx")], stdio: ["ignore", "pipe", "pipe", "ipc"],
    env: { ...process.env, LOR_MIXED_TOPIC: f.options.topic.repository, LOR_MIXED_DATED: f.options.dated.repository, LOR_MIXED_STOP: "" },
  });
  workers.push(recovered);
  const message = once(recovered, "message"), finished = once(recovered, "exit");
  const [result] = await message; await finished;
  expect(result).toMatchObject({ versions: [5, 5] });
  await bind(); expect((await trial!.writer.read(tx => readSnapshot(tx as postgres.TransactionSql))).pages.map(p => p.head_version)).toEqual([5, 5]);
});
