import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import { link, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { env } from "../src/server/env.js";
import { checkNotebookFile, createNotebookFile, getNotebookFiles, notebookFilesEnabled } from "../src/server/notebookFiles.js";

vi.mock("node:fs/promises", async (original) => ({ ...await original<typeof fs>() }));
vi.mock("../src/server/env.js", () => ({ env: { LOR_NOTEBOOK_DIR: "", LOR_NOTEBOOK_GIT_ROOT: "" } }));

let fixture: string;
let dir: string;
const draft = { name: "Garden", body: "# Garden\n\nPlant basil.\n" };

beforeEach(async () => {
  fixture = await mkdtemp(path.join(tmpdir(), "lor-notebook-"));
  dir = path.join(fixture, "Notebook");
  await mkdir(dir);
  env.LOR_NOTEBOOK_DIR = dir;
});

afterEach(async () => {
  await rm(fixture, { recursive: true, force: true });
});

test("off by default, and never creates or falls back from a missing folder", async () => {
  env.LOR_NOTEBOOK_DIR = "";
  expect(notebookFilesEnabled()).toBe(false);
  expect(await getNotebookFiles()).toEqual({ error: "disabled" });
  expect(await createNotebookFile(draft)).toEqual({ error: "disabled" });
  for (const bad of [path.join(dir, "missing"), "relative", "/", dir + "/.."]) {
    env.LOR_NOTEBOOK_DIR = bad;
    expect(await getNotebookFiles()).toEqual({ error: "unavailable" });
    expect(await createNotebookFile(draft)).toEqual({ error: "unavailable" });
  }
  expect(await readdir(dir)).toEqual([]);
});

test("index contains names only, and a stable link reads exactly one Markdown body", async () => {
  env.LOR_NOTEBOOK_DIR += "/";
  expect(notebookFilesEnabled()).toBe(true);
  expect(await getNotebookFiles()).toEqual({ files: [], note: null });
  const body = "  # 春\n\n<img src='https://example.invalid'>\n[[a page]]\n";
  const created = await createNotebookFile({ name: "春 & summer.MD", body });
  if ("error" in created) throw Error(created.error);
  expect(await readFile(path.join(dir, "春 & summer.MD"), "utf8")).toBe(body);
  expect((await stat(path.join(dir, "春 & summer.MD"))).mode & 0o777).toBe(0o600);
  const modified = expect.any(String);
  const file = { id: created.id, name: "春 & summer.MD", modified };
  expect(await getNotebookFiles()).toEqual({ files: [file], note: null });
  expect(await getNotebookFiles(created.id)).toEqual({ files: [file], note: { ...file, body } });
  await writeFile(path.join(dir, "春 & summer.MD"), "Edited outside LoR");
  expect(await getNotebookFiles(created.id)).toMatchObject({ note: { body: "Edited outside LoR" } });
});

test("a short write never exposes a partial note or blocks a retry with the intact draft", async () => {
  const open = fs.open;
  const spy = vi.spyOn(fs, "open").mockImplementation(async (filename, flags, mode) => {
    const file = await open(filename, flags, mode);
    if (flags === "wx") {
      const write = file.writeFile.bind(file);
      vi.spyOn(file, "writeFile").mockImplementationOnce(async () => {
        await write(draft.body.slice(0, 4));
        expect(await getNotebookFiles()).toEqual({ files: [], note: null });
        throw Object.assign(new Error("out of space"), { code: "ENOSPC" });
      });
    }
    return file;
  });
  try {
    expect(await createNotebookFile(draft)).toEqual({ error: "unavailable" });
  } finally {
    spy.mockRestore();
  }
  expect(await readdir(dir)).toEqual([]);
  expect(await createNotebookFile(draft)).toHaveProperty("id");
  expect(await readFile(path.join(dir, "Garden.md"), "utf8")).toBe(draft.body);
});

test("only one simultaneous capture wins and an existing file cannot be replaced", async () => {
  const results = await Promise.all([draft.body, "Other"].map((body) => createNotebookFile({ name: draft.name, body })));
  expect(results.filter((result) => "id" in result)).toHaveLength(1);
  expect(results).toContainEqual({ error: "conflict" });
  expect(await createNotebookFile({ ...draft, name: "Garden.md" })).toEqual({ error: "conflict" });
  expect(await readFile(path.join(dir, "Garden.md"), "utf8")).toBe("id" in results[0]! ? draft.body : "Other");
  expect(await readdir(dir)).toEqual(["Garden.md"]);
  expect((await stat(path.join(dir, "Garden.md"))).nlink).toBe(1);
});

test("rejects traversal, absolute, hidden, ambiguous and malformed names", async () => {
  for (const name of ["", "   ", "../escape", path.join(fixture, "escape"), "a/b", "a\\b", ".secret", "a\0b", "a\nb", "a\u202eb", "a\ud800", "春".repeat(85)]) {
    expect(await createNotebookFile({ ...draft, name })).toEqual({ error: "name" });
    expect(await getNotebookFiles(name)).toMatchObject({ files: [] });
  }
  expect(await readdir(fixture)).toEqual(["Notebook"]);
});

test("omits nested, hidden, non-Markdown and linked files, even for a forged id", async () => {
  const outside = path.join(fixture, "outside.md");
  await writeFile(outside, "private");
  await mkdir(path.join(dir, "sub.md"));
  await writeFile(path.join(dir, "sub.md", "nested.md"), "nested");
  await writeFile(path.join(dir, ".hidden.md"), "hidden");
  await writeFile(path.join(dir, "other.txt"), "other");
  await link(outside, path.join(dir, "hard.md"));
  await symlink(outside, path.join(dir, "Garden.md"));
  await symlink(path.join(fixture, "missing"), path.join(dir, "dangling.md"));
  for (const name of ["Garden.md", "hard.md", "dangling.md", "../outside.md", "sub.md/nested.md"]) {
    const id = createHash("sha256").update(name).digest("base64url");
    expect(await getNotebookFiles(id)).toEqual({ files: [], note: { error: "missing" } });
  }
  expect(await createNotebookFile(draft)).toEqual({ error: "conflict" });
  expect(await createNotebookFile({ ...draft, name: "dangling" })).toEqual({ error: "conflict" });
  expect(await readFile(outside, "utf8")).toBe("private");
  expect(existsSync(path.join(fixture, "missing"))).toBe(false);
});

test("refuses symlinks anywhere in the configured path", async () => {
  await symlink(dir, path.join(fixture, "alias"));
  await symlink(fixture, path.join(fixture, "parent"));
  for (const alias of ["alias/", "parent/Notebook"]) {
    env.LOR_NOTEBOOK_DIR = path.join(fixture, alias);
    expect(await getNotebookFiles()).toEqual({ error: "unavailable" });
    expect(await createNotebookFile(draft)).toEqual({ error: "unavailable" });
  }
  expect(await readdir(dir)).toEqual([]);
});

test("refuses empty or oversized capture and reports unreadable files separately", async () => {
  const large = "春".repeat(350000);
  expect(await createNotebookFile({ ...draft, body: "  " })).toEqual({ error: "body" });
  expect(await createNotebookFile({ ...draft, body: large })).toEqual({ error: "large" });
  const created = await createNotebookFile(draft);
  if ("error" in created) throw Error(created.error);
  const filename = path.join(dir, "Garden.md");
  await writeFile(filename, large);
  expect(await getNotebookFiles(created.id)).toMatchObject({ note: { error: "large" } });
  await writeFile(filename, Buffer.from([0xff]));
  expect(await getNotebookFiles(created.id)).toMatchObject({ note: { error: "encoding" } });
  await rm(filename);
  expect(await getNotebookFiles(created.id)).toEqual({ files: [], note: { error: "missing" } });
});

test("an exact check confirms bytes without creating, retrying, echoing or attributing a file", async () => {
  expect(await checkNotebookFile(draft)).toEqual({ match: "missing" });
  const created = await createNotebookFile(draft);
  expect(created).toMatchObject({ git: "off" });
  expect(await checkNotebookFile({ ...draft, name: "  Garden.md  " })).toEqual({ match: "match", id: (created as { id: string }).id, git: "off" });
  expect(await createNotebookFile(draft)).toEqual({ error: "conflict" });
  expect(await checkNotebookFile({ ...draft, body: draft.body.replaceAll("\n", "\r\n") })).toEqual({ match: "mismatch" });
  await fs.rename(path.join(dir, "Garden.md"), path.join(dir, "Renamed.md"));
  expect(await checkNotebookFile(draft)).toEqual({ match: "missing" });
  expect(await readdir(dir)).toEqual(["Renamed.md"]);
});

test("exact checks refuse links, hidden paths and unreadable or malformed bodies", async () => {
  const outside = path.join(fixture, "outside.md");
  await writeFile(outside, draft.body);
  await symlink(outside, path.join(dir, "Garden.md"));
  expect(await checkNotebookFile(draft)).toEqual({ match: "uncertain" });
  await rm(path.join(dir, "Garden.md"));
  await link(outside, path.join(dir, "Garden.md"));
  expect(await checkNotebookFile(draft)).toEqual({ match: "uncertain" });
  await rm(path.join(dir, "Garden.md"));
  await symlink(path.join(fixture, "missing"), path.join(dir, "Garden.md"));
  expect(await checkNotebookFile(draft)).toEqual({ match: "uncertain" });
  for (const name of ["../outside", ".hidden", "/absolute", "a\\b"]) {
    expect(await checkNotebookFile({ ...draft, name })).toEqual({ error: "name" });
  }
  await rm(path.join(dir, "Garden.md"));
  for (const bytes of [Buffer.from([0xff]), Buffer.alloc(1024 * 1024 + 1, "a")]) {
    await writeFile(path.join(dir, "Garden.md"), bytes);
    expect(await checkNotebookFile(draft)).toEqual({ match: "uncertain" });
  }
  expect(await readFile(outside, "utf8")).toBe(draft.body);
});
