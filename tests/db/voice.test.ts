import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { createIntent } from "../../src/server/intents.js";
import { createPage } from "../../src/server/memory/pages.js";
import { vaultJob } from "../../src/server/memory/vault.js";
import { voiceNote, voiceSearch, voiceThread, voiceToday } from "../../src/server/voice.js";
import { dbDescribe } from "./helpers.js";

let root: string;
async function write(file: string, text: string) {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), text);
}
const paths = async (q: string) => (await voiceSearch(sql, q)).notes.map((n) => n.path);

dbDescribe("what LoRA reads", () => {
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "lor-voice-"));
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"]);
    execFileSync("git", ["-C", root, "remote", "add", "origin", "git@github.com:fiction/vault.git"]);
    env.LOR_VAULT_DIR = root;
    await vaultJob(sql);
    await write(".gitignore", "Private/\n");
    await write("Programs/Night boat.md", "# Night boat\n\nThe crossing moves to spring.\nWe chose the *Übersee* pier because the harbor silts up.\n");
    await write("Notebook/Harbor walk.md", "---\ntitle: 'Harbor walk'\n---\nThe harbor was quiet.\n");
    await write(".atelier/work/boat/body.md", "Decided: paint the hull cobalt.\n");
    await write(".trash/Old.md", "harbor harbor harbor\n");
    await write("Private/Diary.md", "harbor\n");
  });
  afterEach(async () => {
    env.LOR_VAULT_DIR = "";
    await rm(root, { recursive: true, force: true });
  });

  it("finds notes in any folder by remembered words, with the lines that match", async () => {
    const found = await voiceSearch(sql, "why did we choose the ubersee pier over the harbor?");
    expect(found.notes[0]).toMatchObject({
      path: "Programs/Night boat.md", title: "Night boat",
      excerpt: "We chose the *Übersee* pier because the harbor silts up.",
      url: "https://github.com/fiction/vault/blob/main/Programs/Night%20boat.md",
    });
    expect(found.notes).toContainEqual(expect.objectContaining({ path: "Notebook/Harbor walk.md", title: "Harbor walk" }));
    expect((await paths("harbors"))[0]).toBe("Notebook/Harbor walk.md");
    expect(await paths("arbor")).toEqual([]);
    expect(await paths("cobalt")).toEqual([".atelier/work/boat/body.md"]);
    expect(await paths("zeppelin")).toEqual([]);
    await expect(voiceSearch(sql, " ")).rejects.toThrow(/required/);
  });

  it("adds briefs, tasks and people, and lists a page with a file once", async () => {
    await createPage(sql, { slug: "topics/harbor", title: "Harbor", body: "Dredging.\n", via: "agent" });
    await createPage(sql, { slug: "briefs/2026-12-01", title: "Brief", body: "Harbor meeting at ten.\n", via: "agent" });
    await createIntent(sql, { type: "task", title: "Call the harbor office" }, { via: "ui" });
    const found = await voiceSearch(sql, "harbor");
    expect(found.notes.map((n) => n.path).sort()).toEqual(["Notebook/Harbor walk.md", "Programs/Night boat.md", "Wiki/topics/harbor.md", "briefs/2026-12-01"]);
    expect(found.notes.find((n) => n.path.startsWith("briefs/"))!.url).toBe("/notes?slug=briefs%2F2026-12-01");
    expect(found.others).toContainEqual(expect.objectContaining({ kind: "intent", title: "Call the harbor office" }));
    expect((await voiceNote(sql, "briefs/2026-12-01", null)).text).toContain("at ten");
  });

  it("reads a long note in parts, and nothing outside the listing", async () => {
    await write("Projects/Long.md", "x".repeat(16_000) + "end");
    const first = await voiceNote(sql, "Projects/Long.md", null);
    expect(first.next).toBe(16_000);
    expect(await voiceNote(sql, "Projects/Long.md", String(first.next))).toMatchObject({ text: "end", next: null });
    const outside = await mkdtemp(path.join(tmpdir(), "lor-outside-"));
    await writeFile(path.join(outside, "secret.md"), "harbor");
    await symlink(path.join(outside, "secret.md"), path.join(root, "Linked.md"));
    for (const bad of ["../secret.md", `${outside}/secret.md`, "Linked.md", ".trash/Old.md", "Private/Diary.md", "Missing.md"]) {
      await expect(voiceNote(sql, bad, null), bad).rejects.toThrow(/no note/);
    }
    await expect(voiceNote(sql, "Projects/Long.md", "-1")).rejects.toThrow(/expected/);
    expect(await paths("harbor")).not.toContain("Linked.md");
    await rm(outside, { recursive: true });
  });

  it("falls back to pages without a vault, and tells today without the agent's instructions", async () => {
    env.LOR_VAULT_DIR = "";
    await createPage(sql, { slug: "topics/harbor", title: "Harbor", body: "Dredging.\n", via: "agent" });
    expect(await paths("harbor")).toEqual(["topics/harbor"]);
    const today = await voiceToday(sql);
    expect(today.markdown).toContain("## Today");
    expect(today.markdown).not.toContain("## The one rule");
    const before = env.LOR_CHANNEL_THREAD;
    env.LOR_CHANNEL_THREAD = "";
    expect(voiceThread()).toEqual({ thread: null });
    env.LOR_CHANNEL_THREAD = before;
  });
});
