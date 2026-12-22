import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const env = vi.hoisted(() => ({ LOR_VAULT_DIR: "", LOR_NOTEBOOK_DIR: "", DATABASE_URL: "postgres:///fiction_test?host=/nowhere" }));
vi.mock("../src/server/env.js", () => ({ env }));
const { saveNotesToGit } = await import("../src/server/memory/vaultGit.js");

let dir: string, root: string, bare: string;
const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
async function put(file: string, text: string, ageS = 300) {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), text);
  const t = Date.now() / 1000 - ageS;
  await utimes(path.join(root, file), t, t);
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "lor-vault-git-"));
  root = path.join(dir, "notes");
  bare = path.join(dir, "remote.git");
  await mkdir(root);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Fiction");
  git("config", "user.email", "fiction@example.invalid");
  git("remote", "add", "origin", bare);
  await put("README.md", "base\n");
  await put("Wiki/old.md", "old\n");
  git("add", "-A");
  git("commit", "-qm", "Base");
  git("push", "-q", "origin", "main");
  env.LOR_VAULT_DIR = root;
  env.LOR_NOTEBOOK_DIR = path.join(root, "Notebook");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test("commits and pushes new, changed and deleted notes, and nothing else", async () => {
  await put("Wiki/[odd] naïve name.md", "x\n");
  await put("Notebook/Idea.md", "y\n");
  await put("Journal/days/2026-12-01.md", "z\n");
  await put("Journal/2023-01-01.md", "the owner's own journal\n");
  await put("Wiki/.trash/gone.md", "hidden\n");
  await put("Wiki/photo.png", "not a note\n");
  await rm(path.join(root, "Wiki/old.md"));
  await utimes(path.join(root, "Wiki"), Date.now() / 1000 - 300, Date.now() / 1000 - 300);
  await put("README.md", "staged by someone else\n");
  git("add", "README.md");
  expect(await saveNotesToGit()).toEqual({ committed: 4, pushed: true });
  expect(git("-c", "core.quotepath=off", "show", "--format=", "--name-only", "--no-renames", "origin/main").trim().split("\n").sort())
    .toEqual(["Journal/days/2026-12-01.md", "Notebook/Idea.md", "Wiki/[odd] naïve name.md", "Wiki/old.md"]);
  expect(git("diff", "--cached", "--name-only").trim()).toBe("README.md");
  expect(git("status", "--porcelain", "Journal/2023-01-01.md")).toMatch(/^\?\?/);
  expect(await saveNotesToGit()).toEqual({ committed: 0, pushed: false });
});

test("waits until the notes have been left alone", async () => {
  await put("Wiki/a.md", "still typing\n", 10);
  expect(await saveNotesToGit()).toEqual({ committed: 0, pushed: false });
  expect((await saveNotesToGit(Date.now() + 200_000)).committed).toBe(1);
  await rm(path.join(root, "Wiki/a.md"));
  expect((await saveNotesToGit()).committed).toBe(0);
  expect((await saveNotesToGit(Date.now() + 200_000)).committed).toBe(1);
});

test("a refused push fails, keeps the commit, and is retried", async () => {
  git("remote", "set-url", "origin", path.join(dir, "missing.git"));
  await put("Wiki/a.md", "x\n");
  await expect(saveNotesToGit()).rejects.toThrow(/git push/);
  git("remote", "set-url", "origin", bare);
  expect(await saveNotesToGit()).toEqual({ committed: 0, pushed: true });
});

test("leaves someone else's unpushed commits, and other branches, alone", async () => {
  await put("README.md", "local work\n");
  git("commit", "-qam", "Not ready");
  expect(await saveNotesToGit()).toEqual({ committed: 0, pushed: false });
  git("switch", "-qc", "other");
  await put("Wiki/a.md", "x\n");
  await expect(saveNotesToGit()).rejects.toThrow(/not main/);
  expect(await readFile(path.join(root, "Wiki/a.md"), "utf8")).toBe("x\n");
});
