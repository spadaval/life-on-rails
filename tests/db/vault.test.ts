import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { createIntent, deleteIntent } from "../../src/server/intents.js";
import { mergeEntities, showEntity, updateEntity, upsertEntity } from "../../src/server/memory/entities.js";
import { appendInbox, createPage, pageHistory, readPage, searchPages, setInDigest, updatePage } from "../../src/server/memory/pages.js";
import { exportPages, freshVault, syncVault, vaultJob, vaultRoot } from "../../src/server/memory/vault.js";
import { hasDb } from "./setup.js";

const ui = { via: "ui" as const };
const agent = { via: "agent" as const, sourceRef: "fictional-thread" };
let root: string;
const at = (file: string) => path.join(root, file);
const read = (file: string) => readFile(at(file), "utf8");
async function write(file: string, text: string) {
  await mkdir(path.dirname(at(file)), { recursive: true });
  await writeFile(at(file), text);
}

describe.skipIf(!hasDb)("notes as files", () => {
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "lor-vault-"));
    env.LOR_VAULT_DIR = root;
    await vaultJob(sql);
  });
  afterEach(async () => {
    env.LOR_VAULT_DIR = "";
    await rm(root, { recursive: true, force: true });
  });

  it("never uses a real folder from the test database", () => {
    env.LOR_VAULT_DIR = "/home/fiction/notes";
    expect(vaultRoot()).toBeNull();
  });

  it("gives every page a file, except briefs and the inbox", async () => {
    expect((await readdir(at("Wiki"))).sort()).toEqual(["agent.md", "me.md", "messaging-rules.md"]);
    expect(await read("Wiki/me.md")).toMatch(/^---\ntitle: .+\ndigest: true\n---\n/);
    await createPage(sql, { slug: "topics/boats", title: "Boats: a list", body: "# Boats\n", ...agent });
    await createPage(sql, { slug: "days/2026-12-01", title: "Tuesday", body: "Calm.\n", ...agent });
    await createPage(sql, { slug: "briefs/2026-12-01", title: "Brief", body: "Rest.\n", ...agent });
    expect(await read("Wiki/topics/boats.md")).toBe('---\ntitle: "Boats: a list"\n---\n# Boats\n');
    expect(await read("Journal/days/2026-12-01.md")).toBe("---\ntitle: Tuesday\n---\nCalm.\n");
    expect(await readdir(at("Wiki"))).not.toContain("briefs");
    await sql.begin((tx) => appendInbox(tx, "milk", "phone"));
    expect(await readdir(at("Wiki"))).not.toContain("inbox.md");
    expect((await readPage(sql, "topics/boats")).file).toBe("Wiki/topics/boats.md");
  });

  it("shows an edit made in another program, in search and in the history", async () => {
    await createPage(sql, { slug: "topics/boats", title: "Boats", body: "Oak.\n", ...agent });
    await write("Wiki/topics/boats.md", "---\ntitle: Boats\n---\nOak and walnut.\n");
    await freshVault(sql);
    expect(await readPage(sql, "topics/boats")).toMatchObject({ body: "Oak and walnut.\n", version: 2, via: "file" });
    expect((await searchPages(sql, "walnut")).map((h) => h.slug)).toEqual(["topics/boats"]);
    // A run of saves in an editor is one version.
    await write("Wiki/topics/boats.md", "---\ntitle: Boats\n---\nOak, walnut and teak.\n");
    await syncVault(sql);
    expect((await pageHistory(sql, "topics/boats")).map((v) => [v.version, v.via])).toEqual([[3, "file"], [1, "agent"]]);
    expect(await syncVault(sql)).toBe(0);
  });

  it("takes in any file with any name, and says what it is about", async () => {
    const ada = await upsertEntity(sql, { kind: "person", name: "Ada Example" });
    const project = await createIntent(sql, { type: "project", title: "Build a boat" }, ui);
    await write("Wiki/Trip ideas (été).md", "# Where to go\n\nThe sea.\n");
    await write("Wiki/people/ada.md", "---\nperson: ada example\n---\nLikes boats.\n");
    await write("Wiki/boat.md", "---\nproject: Build a boat\ndigest: true\ntags: [sea]\n---\nHull first.\n");
    await syncVault(sql);
    expect(await readPage(sql, "trip-ideas-ete")).toMatchObject({ title: "Where to go", file: "Wiki/Trip ideas (été).md" });
    expect((await showEntity(sql, ada.id)).page).toBe("people/ada");
    expect(await readPage(sql, "boat")).toMatchObject({ intent_id: project.id, in_digest: true });
    // LoR's own save keeps the lines it does not use.
    await updatePage(sql, { slug: "boat", base: 1, body: "Keel first.\n", ...ui });
    expect(await read("Wiki/boat.md")).toBe("---\nproject: Build a boat\ndigest: true\ntags: [sea]\ntitle: boat\n---\nKeel first.\n");
    await setInDigest(sql, "boat", false);
    expect(await read("Wiki/boat.md")).not.toContain("digest");
  });

  it("refuses a save based on text the file no longer has, and keeps the file", async () => {
    await createPage(sql, { slug: "topics/boats", title: "Boats", body: "Oak.\n", ...ui });
    const edited = "---\ntitle: Boats\n---\nWalnut.\n";
    await write("Wiki/topics/boats.md", edited);
    await expect(updatePage(sql, { slug: "topics/boats", base: 1, body: "Teak.\n", ...ui })).rejects.toMatchObject({ code: "stale-base" });
    expect(await read("Wiki/topics/boats.md")).toBe(edited);
    // The refusal rolled the import back too; the next read has it.
    await syncVault(sql);
    const now = await readPage(sql, "topics/boats");
    expect(now.body).toBe("Walnut.\n");
    // An append needs no base: it lands under the outside edit.
    await write("Wiki/topics/boats.md", "---\ntitle: Boats\n---\nElm.\n");
    await updatePage(sql, { slug: "topics/boats", append: "Teak.", ...agent });
    expect(await read("Wiki/topics/boats.md")).toBe("---\ntitle: Boats\n---\nElm.\n\nTeak.\n");
  });

  it("does not make a page over a file that is already there", async () => {
    await write("Wiki/topics/boats.md", "Mine.\n");
    await expect(createPage(sql, { slug: "topics/boats", title: "Boats", body: "Theirs.\n", ...agent })).rejects.toMatchObject({ code: "page-exists" });
    expect(await read("Wiki/topics/boats.md")).toBe("Mine.\n");
    await expect(createPage(sql, { slug: "topics/-boats", title: "Boats", body: "x", ...agent })).rejects.toThrow(/bad slug/);
  });

  it("changes nothing in Postgres when the file cannot be written", async () => {
    await createPage(sql, { slug: "topics/boats", title: "Boats", body: "Oak.\n", ...ui });
    await chmod(at("Wiki/topics"), 0o500);
    try {
      await expect(updatePage(sql, { slug: "topics/boats", base: 1, body: "Teak.\n", ...ui })).rejects.toThrow();
    } finally {
      await chmod(at("Wiki/topics"), 0o700);
    }
    expect(await readPage(sql, "topics/boats")).toMatchObject({ body: "Oak.\n", head_version: 1 });
    expect(await readdir(at("Wiki/topics"))).toEqual(["boats.md"]);
  });

  it("keeps the history of a renamed file", async () => {
    await createPage(sql, { slug: "topics/boats", title: "Boats", body: "Oak.\n", ...ui });
    await rename(at("Wiki/topics/boats.md"), at("Wiki/ships.md"));
    await syncVault(sql);
    expect(await readPage(sql, "ships")).toMatchObject({ version: 1, title: "Boats", file: "Wiki/ships.md" });
    await expect(readPage(sql, "topics/boats")).rejects.toThrow(/no page/);
  });

  it("removes a page only when its file stays gone, and never most of them at once", async () => {
    for (const n of [1, 2, 3, 4]) await createPage(sql, { slug: `topics/t${n}`, title: `T${n}`, body: `${n}\n`, ...ui });
    const text = await read("Wiki/topics/t1.md");
    await rm(at("Wiki/topics/t1.md"));
    expect((await vaultJob(sql)).removed).toBe(0);
    await write("Wiki/topics/t1.md", text);
    expect((await vaultJob(sql)).removed).toBe(0);
    await rm(at("Wiki/topics/t1.md"));
    await vaultJob(sql);
    expect((await vaultJob(sql)).removed).toBe(1);
    await expect(readPage(sql, "topics/t1")).rejects.toThrow(/no page/);
    await rename(at("Wiki"), at("Elsewhere"));
    await expect(vaultJob(sql)).rejects.toThrow(/nothing was removed/);
    await expect(vaultJob(sql)).rejects.toThrow(/nothing was removed/);
    expect((await readPage(sql, "topics/t2")).body).toBe("2\n");
  });

  it("reports a file it cannot use, by name, and still reads the others", async () => {
    await write("Wiki/a.md", "---\nperson: Nobody Known\n---\nText.\n");
    await writeFile(at("Wiki/b.md"), Buffer.from([0xff, 0xfe, 0x41]));
    await write("Wiki/c d.md", "one\n");
    await write("Wiki/c-d.md", "two\n");
    await write("Wiki/e.md", "Fine.\n");
    await expect(vaultJob(sql)).rejects.toThrow(/Wiki\/a\.md: no person is called "Nobody Known".*Wiki\/b\.md: not plain UTF-8/s);
    expect((await readPage(sql, "a")).body).toBe("Text.\n");
    expect((await readPage(sql, "e")).body).toBe("Fine.\n");
    await upsertEntity(sql, { kind: "person", name: "Nobody Known" });
    await rm(at("Wiki/b.md"));
    await rm(at("Wiki/c d.md"));
    await vaultJob(sql);
    expect((await readPage(sql, "a")).entity_id).not.toBeNull();
    expect((await readPage(sql, "c-d")).body).toBe("two\n");
  });

  it("rewrites the subject line when contacts merge or a project goes", async () => {
    const a = await upsertEntity(sql, { kind: "person", name: "Ada Example" });
    const b = await upsertEntity(sql, { kind: "person", name: "A. Example" });
    const p = await createIntent(sql, { type: "project", title: "Boat" }, ui);
    await createPage(sql, { slug: "people/a", title: "A", body: "one\n", entityId: a.id, ...agent });
    await createPage(sql, { slug: "people/b", title: "B", body: "two\n", entityId: b.id, ...agent });
    await createPage(sql, { slug: "projects/boat", title: "Boat", body: "x\n", intentId: p.id, ...agent });
    expect(await read("Wiki/projects/boat.md")).toBe("---\ntitle: Boat\nproject: Boat\n---\nx\n");
    await mergeEntities(sql, a.id, b.id, "fictional-thread");
    await deleteIntent(sql, p.id);
    expect(await read("Wiki/people/b.md")).toBe("---\ntitle: B\n---\ntwo\n");
    expect(await read("Wiki/projects/boat.md")).toBe("---\ntitle: Boat\n---\nx\n");
    await vaultJob(sql);
    expect(await showEntity(sql, a.id)).toMatchObject({ page: "people/a" });
    expect((await readPage(sql, "people/b")).entity_id).toBeNull();
  });

  it("uses the id when two people share a name", async () => {
    const a = await upsertEntity(sql, { kind: "person", name: "Sam Example" });
    const b = await upsertEntity(sql, { kind: "person", name: "Samuel" });
    await updateEntity(sql, b.id, { name: "Sam Example" });
    expect(await sql`SELECT 1 FROM entity WHERE name = 'Sam Example'`).toHaveLength(2);
    await createPage(sql, { slug: "people/sam", title: "Sam", body: "x\n", entityId: a.id, ...agent });
    expect(await read("Wiki/people/sam.md")).toContain(`person: ${a.id}\n`);
    await sql`DELETE FROM page WHERE slug = 'people/sam'`;
    await vaultJob(sql);
    expect((await readPage(sql, "people/sam")).entity_id).toBe(a.id);
  });

  it("rebuilds an empty index from the files", async () => {
    const ada = await upsertEntity(sql, { kind: "person", name: "Ada Example" });
    await createPage(sql, { slug: "people/ada", title: "Ada E.", body: "Likes boats.\n", entityId: ada.id, ...agent });
    const columns = () => sql`SELECT slug, title, body, file, entity_id, in_digest FROM page WHERE file IS NOT NULL ORDER BY slug`;
    const before = [...(await columns())];
    await sql`DELETE FROM page WHERE slug <> 'inbox'`;
    await vaultJob(sql);
    expect([...(await columns())]).toEqual(before);
    expect(await exportPages(sql)).toBe(0);
  });

  it("drops what a removed line said, and restores lines a rewrite lost", async () => {
    const ada = await upsertEntity(sql, { kind: "person", name: "Ada Example" });
    await createPage(sql, { slug: "people/ada", title: "Ada E.", body: "one\n", entityId: ada.id, ...agent });
    await setInDigest(sql, "people/ada", true);
    // The whole file replaced: still about Ada, still loaded, and the file says so again.
    await write("Wiki/people/ada.md", "two\n");
    await syncVault(sql);
    expect(await readPage(sql, "people/ada")).toMatchObject({ body: "two\n", title: "Ada E.", entity_id: ada.id, in_digest: true });
    expect(await read("Wiki/people/ada.md")).toBe("---\ntitle: Ada E.\nperson: Ada Example\ndigest: true\n---\ntwo\n");
    await write("Wiki/people/ada.md", "---\ntitle: Ada E.\n---\ntwo\n");
    await syncVault(sql);
    expect(await readPage(sql, "people/ada")).toMatchObject({ entity_id: null, in_digest: false });
    await updatePage(sql, { slug: "people/ada", append: "three", ...agent });
    expect(await read("Wiki/people/ada.md")).toBe("---\ntitle: Ada E.\n---\ntwo\n\nthree\n");
  });

  it("puts a renamed person's new name in the file", async () => {
    const ada = await upsertEntity(sql, { kind: "person", name: "Ada Example" });
    await createPage(sql, { slug: "people/ada", title: "Ada", body: "x\n", entityId: ada.id, ...agent });
    await updateEntity(sql, ada.id, { name: "Ada Sample" });
    await vaultJob(sql);
    expect(await read("Wiki/people/ada.md")).toContain("person: Ada Sample\n");
    expect((await readPage(sql, "people/ada")).entity_id).toBe(ada.id);
  });

  it("removes nothing on another branch or when a small vault's folder is missing", async () => {
    await createPage(sql, { slug: "topics/a", title: "A", body: "a\n", ...ui });
    execFileSync("git", ["-C", root, "init", "-q", "-b", "other"]);
    await rm(at("Wiki/topics/a.md"));
    for (let i = 0; i < 3; i++) await expect(vaultJob(sql)).rejects.toThrow(/is on other, not main: nothing was removed/);
    execFileSync("git", ["-C", root, "symbolic-ref", "HEAD", "refs/heads/main"]);
    await rm(at("Wiki"), { recursive: true });
    for (let i = 0; i < 3; i++) await expect(vaultJob(sql)).rejects.toThrow(/folder Wiki is missing/);
    expect((await readPage(sql, "topics/a")).body).toBe("a\n");
  });

  it("serializes two saves of one page", async () => {
    await createPage(sql, { slug: "topics/boats", title: "Boats", body: "Oak.\n", ...agent });
    const results = await Promise.allSettled(["Teak.\n", "Elm.\n"].map((body) => updatePage(sql, { slug: "topics/boats", base: 1, body, ...ui })));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await read("Wiki/topics/boats.md")).toBe(`---\ntitle: Boats\n---\n${(await readPage(sql, "topics/boats")).body}`);
  });
});
