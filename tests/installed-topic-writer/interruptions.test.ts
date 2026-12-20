import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, type TopicOptions } from "../../scripts/installed-topic-writer.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { agent, checkedDatabase, clean, daySlug, fixture, nestedSlug, topicSlug } from "./fixture.js";

const url = process.env.LOR_TOPIC_SOURCE_URL!;
let db: postgres.Sql, f: Awaited<ReturnType<typeof fixture>>;
beforeAll(async () => { db = await checkedDatabase(url); });
beforeEach(async () => {
  await clean(db);
  f = await fixture(db, url);
});
afterEach(async () => { await f?.close(); await clean(db); });
afterAll(async () => { await db?.end(); });

describe.each(["topic", "dated"] as const)("consecutive %s interruptions", group => {
  const topic = group === "topic";
  const slug = topic ? topicSlug : daySlug;
  const other = topic ? nestedSlug : "days/2026-12-02";
  const gitDir = () => path.join(f.options.repository, ".git");
  const file = (s: string) => path.join(f.options.repository, topic ? "Wiki" : "Journal", s + ".md");
  const marker = () => path.join(gitDir(), `lor-${group}-writer.json`);
  const ref = `refs/lor/${group}-pages`;
  const head = async () => (await git(gitDir(), ["rev-parse", "--verify", ref])).toString().trim();
  const open = (boundary?: TopicOptions["boundary"]) => topic
    ? Topic.open({ ...f.options, boundary })
    : DatedWriter.open({ ...f.datedOptions, boundary });
  beforeEach(async () => {
    if (topic) {
      const p = await Topic.inspect(f.options);
      const writer = await Topic.activate(f.options, p.members, p.pin, TOPIC_CONFIRMATION);
      await writer.close();
    } else {
      await f.dated.create({ ...agent, slug: other, title: "Second day", body: "A second note" }, "seed-day");
    }
  });

  for (const last of ["after-journal", "after-ref"]) {
    it.each([false, true])(`recovers both receipts when the second save stops ${last} (same page %s)`, async same => {
      const before = await db.begin(tx => readSnapshot(tx));
      const original = await head();
      const first = { ...agent, slug, base: 4, body: "First edit\r\n" };
      const second = { ...agent, slug: same ? slug : other, base: same ? 5 : topic ? 4 : 1, body: "Second edit 雪\r\n" };
      let stop = "";
      const w = await open(async point => {
        if (point === stop) { stop = ""; throw Error("Synthetic interruption"); }
      });
      try {
        stop = "after-ref";
        await expect(w.update(first, "first")).rejects.toMatchObject({ code: "publication-pending" });
        expect(stop).toBe("");
        const firstRef = await head();
        expect(firstRef).not.toBe(original);
        stop = last;
        await expect(w.update(second, "second")).rejects.toMatchObject({ code: "publication-pending" });
        expect(stop).toBe("");
        expect((await head()) === firstRef).toBe(last === "after-journal");
        expect(await db.begin(tx => readSnapshot(tx))).toEqual(before);
        expect(await readFile(file(slug), "utf8")).toBe(first.body);
      } finally { await w.close(); }

      // A draft on the first page is unrelated to installing the second page.
      const draft = "Keep this newer file edit\r\n";
      if (!same) await writeFile(file(slug), draft);
      const resumed = await open();
      try {
        for (const [request, id] of [[first, "first"], [second, "second"]] as const) {
          await expect(resumed.update(request, id)).rejects.toMatchObject({
            code: "already-published", detail: { version: request.base + 1 },
          });
          const rows = await db`SELECT v.body FROM public.page_version v JOIN public.page p ON p.id=v.page_id
            WHERE p.slug=${request.slug} AND v.version=${request.base + 1}`;
          expect([...rows]).toEqual([{ body: request.body }]);
        }
        expect(await readFile(file(slug), "utf8")).toBe(same ? second.body : draft);
        expect(await readFile(file(second.slug), "utf8")).toBe(second.body);
        const later = { ...second, base: second.base + 1, body: "Saved after recovery" };
        expect((await resumed.update(later, "later")).page.version).toBe(later.base + 1);
        expect(await readFile(file(second.slug), "utf8")).toBe(later.body);
        if (!same) expect(await readFile(file(slug), "utf8")).toBe(draft);
      } finally { await resumed.close(); }
    });
  }

  it("refuses a skipped parent, a rewound acknowledgement and an unrelated projection", async () => {
    const a = await head();
    const w = await open();
    let b: string;
    try {
      await w.update({ ...agent, slug, base: 4, body: "B" }, "b");
      b = await head();
      await w.update({ ...agent, slug, base: 5, body: "C" }, "c");
    } finally { await w.close(); }
    const c = await head();
    const metadata = JSON.parse(await readFile(marker(), "utf8"));
    const before = await db.begin(tx => readSnapshot(tx));
    async function refused(previous: string, candidate: string, current: string) {
      const text = JSON.stringify({ ...metadata, heads: [previous, candidate] });
      await writeFile(marker(), text);
      await expect(open()).rejects.toMatchObject({ code: "topic-writer-unavailable" });
      expect(await head()).toBe(current);
      expect(await readFile(marker(), "utf8")).toBe(text);
      expect(await readFile(file(slug), "utf8")).toBe("C");
      expect(await db.begin(tx => readSnapshot(tx))).toEqual(before);
    }
    await refused(a, c, c);
    await git(gitDir(), ["update-ref", ref, b, c]);
    await refused(b, c, b);
    await refused(a, b, b);
  });

  it.each(["after-journal", "after-ref"])("refuses an older marker and ref from %s over a newer file revision", async phase => {
    const state = path.join(gitDir(), `lor-${group}-files`, "state.json");
    const before = await db.begin(tx => readSnapshot(tx));
    let stop = "";
    const w = await open(async point => {
      // The preliminary repair also installs files. Arm only for the new edit.
      if (point === "after-ref" && stop === "wait-for-ref") stop = "after-files";
      if (point === stop) { stop = ""; throw Error("Synthetic interruption"); }
    });
    async function interrupt(base: number, body: string, point: string) {
      stop = point === "after-files" ? "wait-for-ref" : point;
      await expect(w.update({ ...agent, slug, base, body }, "request-" + base))
        .rejects.toMatchObject({ code: "publication-pending" });
      expect(stop).toBe("");
    }
    let recorded: Buffer, previous: string;
    try {
      await interrupt(4, "Keep this body", "after-ref");
      await interrupt(5, "", phase);
      recorded = await readFile(marker());
      previous = await head();
      // Identical to the first edit, but the last edit has its own receipt.
      await interrupt(6, "Keep this body", "after-files");
    } finally { await w.close(); }
    const newest = await head(), bytes = await readFile(state);
    expect(JSON.parse(bytes.toString()).revision).toBe(newest);
    expect(newest).not.toBe(previous);
    expect(await db.begin(tx => readSnapshot(tx))).toEqual(before);
    await writeFile(marker(), recorded);
    await git(gitDir(), ["update-ref", ref, previous, newest]);
    await expect(open()).rejects.toMatchObject({ code: "file-unverified" });
    expect(await head()).toBe(previous);
    expect(await readFile(marker())).toEqual(recorded);
    expect(await readFile(state)).toEqual(bytes);
    expect(await readFile(file(slug), "utf8")).toBe("Keep this body");
    expect(await db.begin(tx => readSnapshot(tx))).toEqual(before);
  });

  it("refuses a ref restored over a different synchronized inventory even when the revision matches", async () => {
    const state = path.join(gitDir(), `lor-${group}-files`, "state.json");
    const before = await db.begin(tx => readSnapshot(tx));
    const original = await readFile(file(slug), "utf8");
    let moved = 0, interrupted = false;
    const boundary = async (point: string) => {
      if (point === "after-ref" && ++moved === 1) throw Error("Interrupted first save");
    };
    const fileBoundary = async (point: string) => {
      if (moved === 2 && point === "after-file-state") {
        interrupted = true;
        throw Error("Interrupted second save");
      }
    };
    const w = topic ? await Topic.open({ ...f.options, boundary, fileBoundary })
      : await DatedWriter.open({ ...f.datedOptions, boundary, files: createDatedFiles(f.datedOptions, fileBoundary) });
    let recorded: Buffer, previous: string;
    try {
      await expect(w.update({ ...agent, slug, base: 4, body: "Intermediate edit" }, "intermediate"))
        .rejects.toMatchObject({ code: "publication-pending" });
      recorded = await readFile(marker());
      previous = await head();
      await expect(w.update({ ...agent, slug, base: 5, body: original }, "return-to-original"))
        .rejects.toMatchObject({ code: "publication-pending" });
      expect(interrupted).toBe(true);
    } finally { await w.close(); }
    const bytes = await readFile(state);
    expect(JSON.parse(bytes.toString()).revision).toBe(previous);
    await writeFile(marker(), recorded);
    await git(gitDir(), ["update-ref", ref, previous, await head()]);
    await expect(open()).rejects.toMatchObject({ code: "file-unverified" });
    expect(await readFile(file(slug), "utf8")).toBe(original);
    expect(await readFile(state)).toEqual(bytes);
    expect(await readFile(marker())).toEqual(recorded);
    expect(await head()).toBe(previous);
    expect(await db.begin(tx => readSnapshot(tx))).toEqual(before);
  });
});
