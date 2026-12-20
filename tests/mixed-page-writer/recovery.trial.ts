import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { archiveGit as git, checkConnection, localDatabase, readSnapshot } from "../../scripts/page-archive.js";
import { TopicWriter } from "../../scripts/topic-writer.js";
import { DatedWriter, validDatedSlug } from "../../scripts/dated-writer.js";
import { captureDatedVault, datedFileStatus } from "../../scripts/dated-files.js";
import { captureMatched, restoreMatched, verifyMatched } from "./recovery-fixture.js";
import { agent, checkedDatabase, clean, fixture, topicSlug, daySlug } from "./fixture.js";
const optionalIndex = (repository: string) => readFile(path.join(repository, ".git/index")).catch((err: NodeJS.ErrnoException) => { if (err.code !== "ENOENT") throw err; return null; });
const url = process.env.LOR_TOPIC_SOURCE_URL ?? "", backup = process.env.LOR_DATED_BACKUP_URL ?? "";
let source: Awaited<ReturnType<typeof checkedDatabase>>, target: typeof source;
beforeAll(async () => {
  source = await checkedDatabase(url);
  const opts = localDatabase(backup);
  if (!opts.database.endsWith("_test") || opts.host !== process.env.PGHOST || backup === url) throw Error("distinct explicit backup database required");
  target = postgres({ ...opts, max: 1, onnotice: () => {} });
  await target.begin(tx => checkConnection(tx, opts));
});
afterAll(async () => { await clean(source); await clean(target); await source?.end(); await target?.end(); });
it("restores both matched histories, receipts and saved draft without either source, then reverses topics only", async () => {
  await clean(source); await clean(target);
  const f = await fixture(source, url, {}, undefined, true);
  const { installMixedPageTrial } = await import("../../scripts/mixed-page-trial.js");
  const { registerPageWriter } = await import("../../src/server/memory/client.js");
  const { createPage, updatePage, readPage, pageHistory } = await import("../../src/server/memory/pages.js");
  const trial = await installMixedPageTrial(source, f.options);
  const restoredRoot = await mkdtemp(path.join(tmpdir(), "lor-mixed-trial-restored-"));
  let restored: Awaited<ReturnType<typeof installMixedPageTrial>> | undefined, tw: TopicWriter | undefined, dw: Awaited<ReturnType<typeof DatedWriter.open>> | undefined;
  try {
    for (const repository of [f.options.topic.repository, f.options.dated.repository]) await writeFile(path.join(repository, "unrelated.txt"), "Keep fictional unrelated writing.\r\n雪");
    const original = await source.begin(tx => readSnapshot(tx));
    expect(original.pages.every(p => Buffer.byteLength(p.body) > 128 * 1024)).toBe(true);
    expect(original.versions.filter(v => v.version === 1).every(v => Buffer.byteLength(v.body) > 128 * 1024)).toBe(true);
    const edits = [topicSlug, daySlug].map(slug => ({ slug, base: 4, append: "Identified pre-capture edit 雪\r\n", ...agent }));
    for (const [i, input] of edits.entries()) await updatePage(source, input, `matched-save-${i}`);
    await updatePage(source, { slug: topicSlug, base: 5, append: "Later topic edit.\r\n", ...agent }, "later-topic-save");
    await f.dated.beginSession(daySlug, 5, "matched-saved-session");
    const draft = "Saved dated draft\r\n雪 café 🛤️\r\n";
    await writeFile(path.join(f.options.dated.repository, "Journal", daySlug + ".md"), draft);
    const session = await f.dated.status(), files = await datedFileStatus(f.options.dated);
    const sql = await source.begin(tx => readSnapshot(tx));
    const capture = path.join(f.root, "matched-capture");
    const indexes = await Promise.all([f.options.topic.repository, f.options.dated.repository].map(optionalIndex));
    const pin = await captureMatched(source, f.options, capture);
    expect(await Promise.all([f.options.topic.repository, f.options.dated.repository].map(optionalIndex))).toEqual(indexes);
    for (const repository of [f.options.topic.repository, f.options.dated.repository]) expect(await readFile(path.join(repository, "unrelated.txt"), "utf8")).toBe("Keep fictional unrelated writing.\r\n雪");
    await verifyMatched(capture, pin);
    for (const name of ["database.dump", "topic.bundle", "dated.bundle", "files.json", "topic-marker", "COMPLETE.json", "MATCHED.json"]) {
      await rename(path.join(capture, name), path.join(capture, name + "-missing"));
      await expect(verifyMatched(capture, pin)).rejects.toThrow();
      await rename(path.join(capture, name + "-missing"), path.join(capture, name));
    }
    const marker = await readFile(path.join(capture, "topic-marker"));
    await writeFile(path.join(capture, "topic-marker"), "Changed capture");
    await expect(verifyMatched(capture, pin)).rejects.toThrow("differs");
    await writeFile(path.join(capture, "topic-marker"), marker);
    const sourceFiles = await captureDatedVault(f.options.dated);
    await trial.close(); await f.topic.close(); await f.dated.close();
    // Make both publishers inaccessible before the first restore or verification read.
    await rm(f.options.topic.repository, { recursive: true }); await rm(f.options.dated.repository, { recursive: true });
    const options = await restoreMatched(capture, pin, backup, restoredRoot);
    expect(await target.begin(tx => readSnapshot(tx))).toEqual(sql);
    await target`UPDATE lor_topic_trial.control SET repository = ${options.topic.repository}`;
    await target`UPDATE lor_dated_writer.control SET repository = ${options.dated.repository}`;
    expect(await datedFileStatus(options.dated)).toEqual(files);
    const restoredFiles = await captureDatedVault(options.dated);
    expect([...restoredFiles.files]).toEqual([...sourceFiles.files]);
    restored = await installMixedPageTrial(target, options);
    tw = await TopicWriter.open(options.topic); dw = await DatedWriter.open(options.dated);
    expect((await dw.status()).sessions).toEqual(session.sessions);
    for (const [i, input] of edits.entries()) await expect(updatePage(target, input, `matched-save-${i}`)).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
    expect(await target.begin(tx => readSnapshot(tx))).toEqual(sql);
    const topicHistory = await pageHistory(target, topicSlug), dayHistory = await pageHistory(target, daySlug);
    expect(topicHistory.map(v => v.version)).toEqual([6, 5, 4, 1]);
    expect(dayHistory.map(v => v.version)).toEqual([5, 4, 1]);
    for (const slug of [topicSlug, daySlug]) await expect(target`UPDATE page SET body='bypass' WHERE slug=${slug}`).rejects.toMatchObject({ code: "55000" });
    const topicRef = (await git(path.join(options.topic.repository, ".git"), ["rev-parse", "refs/lor/topic-pages"])).toString().trim();
    const beforeReversal = await captureDatedVault(options.dated);
    await tw.reverse();
    expect([...(await captureDatedVault(options.dated)).files]).toEqual([...beforeReversal.files]);
    expect(await pageHistory(target, daySlug)).toEqual(dayHistory);
    await expect(restored.writer.update({ slug: topicSlug, base: 6, body: "Stale writer", ...agent }, "stale-after-reverse")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(tw.update({ slug: topicSlug, base: 6, body: "Stale topic handle", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    restored.detach();
    const detach = registerPageWriter(target, dw, validDatedSlug);
    try {
      expect(await pageHistory(target, topicSlug)).toEqual(topicHistory);
      await updatePage(target, { slug: topicSlug, base: 6, append: "Ordinary SQL again.", ...agent });
      expect((await readPage(target, topicSlug)).version).toBe(7);
      expect((await dw.status()).sessions).toEqual(session.sessions);
      expect(await readFile(path.join(options.dated.repository, "Journal", daySlug + ".md"), "utf8")).toBe(draft);
      expect(await pageHistory(target, daySlug)).toEqual(dayHistory);
      await expect(target`UPDATE page SET body='bypass' WHERE slug=${daySlug}`).rejects.toMatchObject({ code: "55000" });
      await expect(updatePage(target, { slug: daySlug, base: 5, body: "Draft must survive", ...agent }, "refused-draft-save")).rejects.toMatchObject({ code: "file-session" });
      await createPage(target, { slug: "days/2026-12-02", title: "Next date", body: "Journal still writes.\r\n雪", ...agent }, "restored-next-date");
      expect(await readFile(path.join(options.dated.repository, "Journal/days/2026-12-02.md"), "utf8")).toBe("Journal still writes.\r\n雪");
      expect((await git(path.join(options.topic.repository, ".git"), ["rev-parse", "refs/lor/topic-pages"])).toString().trim()).toBe(topicRef);
    } finally { detach(); }
  } finally {
    await restored?.close(); await tw?.close(); await dw?.close(); await trial.close(); await f.close(); await rm(restoredRoot, { recursive: true, force: true });
  }
});
