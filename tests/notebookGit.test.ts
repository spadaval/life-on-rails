import { execFileSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { env } from "../src/server/env.js";
import { checkNotebookFile, createNotebookFile } from "../src/server/notebookFiles.js";

const interception = vi.hoisted(() => ({
  calls: [] as string[][],
  before: undefined as ((args: string[]) => void) | undefined,
  started: undefined as ((args: string[], child: ChildProcess) => void) | undefined,
}));
vi.mock("../src/server/env.js", () => ({ env: { LOR_NOTEBOOK_DIR: "", LOR_NOTEBOOK_GIT_ROOT: "" } }));
vi.mock("node:child_process", async (original) => {
  const actual = await original<typeof import("node:child_process")>();
  return { ...actual, execFile: (...args: unknown[]) => {
    const command = args[1] as string[];
    interception.calls.push(command);
    interception.before?.(command);
    const child = Reflect.apply(actual.execFile, undefined, args) as ChildProcess;
    interception.started?.(command, child);
    return child;
  } };
});

let root: string;
let notebook: string;
const ref = "refs/lor/notebook-captures";
const draft = { name: "春 & summer.MD", body: "# 春\r\n\r\nPlant basil.  \n" };
const cleanEnv = { PATH: "/usr/bin:/bin", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_AUTHOR_NAME: "Fiction", GIT_AUTHOR_EMAIL: "fiction@example.invalid", GIT_COMMITTER_NAME: "Fiction", GIT_COMMITTER_EMAIL: "fiction@example.invalid" };
function git(...args: string[]) { return execFileSync("/usr/bin/git", ["-C", root, ...args], { env: cleanEnv }); }
function snapshot() {
  return { head: git("rev-parse", "HEAD").toString(), index: readFileSync(path.join(root, ".git/index")), refs: git("for-each-ref", "--format=%(refname) %(objectname)", "refs/heads", "refs/tags"), staged: git("diff", "--cached", "--binary"), work: readFileSync(path.join(root, "editor.txt")), config: readFileSync(path.join(root, ".git/config")) };
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "lor-capture-git-"));
  notebook = path.join(root, "Personal", "Notebook");
  await mkdir(notebook, { recursive: true });
  git("init", "--initial-branch=editor");
  await writeFile(path.join(root, "editor.txt"), "Editor base\n");
  git("add", "editor.txt");
  git("commit", "--no-verify", "-m", "Fictional editor base");
  git("tag", "editor-tag");
  await writeFile(path.join(root, "editor.txt"), "Unrelated staged text\n");
  git("add", "editor.txt");
  await writeFile(path.join(root, "editor.txt"), "Unrelated unstaged text\n");
  env.LOR_NOTEBOOK_DIR = notebook;
  env.LOR_NOTEBOOK_GIT_ROOT = root;
  interception.calls = [];
  interception.before = undefined;
  interception.started = undefined;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

test("the first tree contains only exact capture bytes; later trees preserve captures and leave the editor alone", async () => {
  await writeFile(path.join(notebook, "Untouched.md"), "Other editor note\n");
  const before = snapshot();
  const result = await createNotebookFile(draft);
  expect(result).toMatchObject({ id: expect.any(String), git: "recorded" });
  expect(git("ls-tree", "-rz", "--name-only", ref)).toEqual(Buffer.from(`Personal/Notebook/${draft.name}\0`));
  expect(git("show", `${ref}:Personal/Notebook/${draft.name}`)).toEqual(Buffer.from(draft.body));
  expect(await readFile(path.join(notebook, "Untouched.md"), "utf8")).toBe("Other editor note\n");
  expect(git("rev-list", "--count", ref).toString().trim()).toBe("1");
  expect(git("cat-file", "-p", ref).toString()).not.toContain("parent ");
  expect(await createNotebookFile({ name: "Next", body: "Next thought\n" })).toMatchObject({ git: "recorded" });
  expect(git("show", `${ref}:Personal/Notebook/${draft.name}`)).toEqual(Buffer.from(draft.body));
  expect(git("show", `${ref}:Personal/Notebook/Next.md`).toString()).toBe("Next thought\n");
  expect(snapshot()).toEqual(before);
  const tip = git("rev-parse", ref);
  interception.calls = [];
  expect(await checkNotebookFile(draft)).toEqual({ match: "match", id: (result as { id: string }).id, git: "recorded" });
  expect(interception.calls.flat()).not.toContain("-w");
  expect(interception.calls.flat()).not.toContain("update-ref");
  expect(git("rev-parse", ref)).toEqual(tip);
  expect(snapshot()).toEqual(before);
});

test("off performs no Git operation, even for an exact check", async () => {
  env.LOR_NOTEBOOK_GIT_ROOT = "";
  const before = snapshot();
  expect(await createNotebookFile(draft)).toMatchObject({ git: "off" });
  expect(await checkNotebookFile(draft)).toMatchObject({ match: "match", git: "off" });
  expect(interception.calls).toEqual([]);
  expect(snapshot()).toEqual(before);
});

test("hostile inherited Git overrides, repository hooks and filters cannot reach other work or run", async () => {
  const other = path.join(root, "hostile");
  await mkdir(other);
  const marker = path.join(other, "hook-ran");
  const script = path.join(other, "hook");
  await writeFile(script, `#!/bin/sh\ntouch '${marker}'\nexit 1\n`, { mode: 0o700 });
  git("config", "core.hooksPath", other);
  await writeFile(path.join(other, "reference-transaction"), await readFile(script), { mode: 0o700 });
  git("config", "filter.hostile.clean", script);
  git("config", "filter.hostile.required", "true");
  git("config", "commit.gpgsign", "true");
  git("config", "gpg.program", script);
  await writeFile(path.join(root, ".gitattributes"), "*.MD filter=hostile text eol=crlf\n");
  const poisonedIndex = path.join(other, "index");
  await writeFile(poisonedIndex, "Do not change\n");
  for (const [key, value] of Object.entries({ GIT_DIR: other, GIT_WORK_TREE: other, GIT_INDEX_FILE: poisonedIndex, GIT_OBJECT_DIRECTORY: other, GIT_ALTERNATE_OBJECT_DIRECTORIES: other, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.hooksPath", GIT_CONFIG_VALUE_0: other, GIT_CONFIG_GLOBAL: script, GIT_COMMON_DIR: other, GIT_NAMESPACE: "hostile" })) vi.stubEnv(key, value);
  const before = snapshot();
  expect(await createNotebookFile(draft)).toMatchObject({ git: "recorded" });
  expect(await checkNotebookFile(draft)).toMatchObject({ git: "recorded" });
  expect(git("show", `${ref}:Personal/Notebook/${draft.name}`)).toEqual(Buffer.from(draft.body));
  expect(existsSync(marker)).toBe(false);
  expect(await readFile(poisonedIndex, "utf8")).toBe("Do not change\n");
  expect(snapshot()).toEqual(before);
});

test("records submitted text even if an editor changes its body and name before Git runs", async () => {
  const before = snapshot();
  interception.before = () => {
    interception.before = undefined;
    renameSync(path.join(notebook, draft.name), path.join(notebook, "Editor.md"));
    writeFileSync(path.join(notebook, "Editor.md"), "Later editor bytes\n");
  };
  expect(await createNotebookFile(draft)).toMatchObject({ git: "recorded" });
  expect(git("show", `${ref}:Personal/Notebook/${draft.name}`)).toEqual(Buffer.from(draft.body));
  expect(await readFile(path.join(notebook, "Editor.md"), "utf8")).toBe("Later editor bytes\n");
  expect(await checkNotebookFile(draft)).toEqual({ match: "missing" });
  expect(await checkNotebookFile({ name: "Editor", body: draft.body })).toEqual({ match: "mismatch" });
  expect(snapshot()).toEqual(before);
});

test("concurrent captures on disjoint paths retain each successful snapshot", async () => {
  const before = snapshot();
  const attempts = ["One", "Two", "Three"].map((name) => ({ name, body: `${name}\r\n` }));
  const results = await Promise.all(attempts.map(createNotebookFile));
  for (const [index, result] of results.entries()) {
    expect(result).toMatchObject({ id: expect.any(String) });
    const check = await checkNotebookFile(attempts[index]!);
    if ("git" in result && result.git === "recorded") expect(check).toMatchObject({ git: "recorded" });
    expect(await readFile(path.join(notebook, `${attempts[index]!.name}.md`), "utf8")).toBe(attempts[index]!.body);
  }
  expect(results.filter((result) => "git" in result && result.git === "recorded").length).toBeGreaterThan(0);
  expect(snapshot()).toEqual(before);
});

test("a reused filename cannot replace its earlier Git copy; identical bytes need no new commit", async () => {
  const before = snapshot();
  await createNotebookFile(draft);
  const tip = git("rev-parse", ref);
  await rm(path.join(notebook, draft.name));
  expect(await createNotebookFile(draft)).toMatchObject({ git: "recorded" });
  expect(git("rev-parse", ref)).toEqual(tip);
  await rm(path.join(notebook, draft.name));
  const next = { ...draft, body: "Different thought\n" };
  expect(await createNotebookFile(next)).toMatchObject({ id: expect.any(String), git: "conflict" });
  expect(await checkNotebookFile(next)).toMatchObject({ match: "match", git: "conflict" });
  expect(git("rev-parse", ref)).toEqual(tip);
  expect(git("show", `${ref}:Personal/Notebook/${draft.name}`)).toEqual(Buffer.from(draft.body));
  expect(await readFile(path.join(notebook, draft.name), "utf8")).toBe(next.body);
  expect(snapshot()).toEqual(before);
});

test("a locked ref after file creation keeps the file and ID, and checking cannot repair it", async () => {
  await createNotebookFile({ name: "Earlier", body: "Earlier capture\n" });
  const tip = git("rev-parse", ref);
  const before = snapshot();
  const lock = path.join(root, ".git", `${ref}.lock`);
  await writeFile(lock, "Held by another writer\n");
  const result = await createNotebookFile(draft);
  expect(result).toMatchObject({ id: expect.any(String), git: "unavailable" });
  await rm(lock);
  expect(await checkNotebookFile(draft)).toEqual({ match: "match", id: (result as { id: string }).id, git: "missing" });
  expect(await createNotebookFile(draft)).toEqual({ error: "conflict" });
  expect(await readFile(path.join(notebook, draft.name), "utf8")).toBe(draft.body);
  expect(git("rev-parse", ref)).toEqual(tip);
  expect(git("show", `${ref}:Personal/Notebook/Earlier.md`).toString()).toBe("Earlier capture\n");
  expect(snapshot()).toEqual(before);
});

test("interrupting Git never rolls back the file or changes the editor's index or branches", async () => {
  const before = snapshot();
  interception.started = (args, child) => {
    if (args.includes("commit-tree")) child.kill("SIGKILL");
  };
  expect(await createNotebookFile(draft)).toMatchObject({ id: expect.any(String), git: "unavailable" });
  expect(await checkNotebookFile(draft)).toMatchObject({ match: "match", git: "missing" });
  expect(await readFile(path.join(notebook, draft.name), "utf8")).toBe(draft.body);
  expect(snapshot()).toEqual(before);
});

test("refuses unsafe roots and linked or ambiguous repositories without undoing creation", async () => {
  const before = snapshot();
  const alias = path.join(root, "alias");
  await symlink(root, alias);
  for (const [index, bad] of ["relative", "/", root + "/..", alias, notebook, process.cwd()].entries()) {
    env.LOR_NOTEBOOK_GIT_ROOT = bad;
    expect(await createNotebookFile({ ...draft, name: `Unsafe ${index}` })).toMatchObject({ git: "unavailable" });
  }
  env.LOR_NOTEBOOK_GIT_ROOT = root;
  await writeFile(path.join(root, ".git/objects/info/alternates"), "/fictional/objects\n");
  expect(await createNotebookFile(draft)).toMatchObject({ git: "unavailable" });
  await rm(path.join(root, ".git/objects/info/alternates"));
  expect(snapshot()).toEqual(before);
});

test.each(["checkout", "compiled chunk", "cwd"])("rejects the application root with a real nested Notebook (%s)", async (kind) => {
  const nested = path.join(root, "dist/server/assets");
  await mkdir(nested, { recursive: true });
  if (kind === "cwd") vi.spyOn(process, "cwd").mockReturnValue(nested);
  else vi.stubEnv("LOR_ROOT", kind === "checkout" ? root : nested);
  try {
    expect(await createNotebookFile(draft)).toMatchObject({ id: expect.any(String), git: "unavailable" });
    expect(await checkNotebookFile(draft)).toMatchObject({ match: "match", git: "unavailable" });
    expect(interception.calls).toEqual([]);
    expect(await readFile(path.join(notebook, draft.name), "utf8")).toBe(draft.body);
  } finally {
    vi.restoreAllMocks();
  }
});

test.each(["dangling", "broken", "bare"])("refuses a %s repository state before writing any Git object", async (kind) => {
  if (kind === "dangling") git("symbolic-ref", ref, "refs/heads/unborn");
  if (kind === "broken") {
    await mkdir(path.join(root, ".git/refs/lor"), { recursive: true });
    await writeFile(path.join(root, ".git", ref), "broken reference\n");
  }
  if (kind === "bare") git("config", "core.bare", "true");
  const result = await createNotebookFile(draft);
  const check = await checkNotebookFile(draft);
  expect(check).toMatchObject({ match: "match", git: "unavailable" });
  expect(result).toMatchObject({ id: expect.any(String), git: "unavailable" });
  expect(interception.calls.flat()).not.toContain("-w");
  expect(interception.calls.flat()).not.toContain("update-ref");
  expect(await readFile(path.join(notebook, draft.name), "utf8")).toBe(draft.body);
});

function winnerCommit(name: string, body: string) {
  const run = (args: string[], input: string) => execFileSync("/usr/bin/git", ["-C", root, ...args], { env: cleanEnv, input }).toString().trim();
  const blob = run(["hash-object", "-w", "--stdin"], body);
  const leaf = run(["mktree"], `100644 blob ${blob}\t${name}\n`);
  const folder = run(["mktree"], `040000 tree ${leaf}\tNotebook\n`);
  const tree = run(["mktree"], `040000 tree ${folder}\tPersonal\n`);
  return run(["commit-tree", tree], "Concurrent capture\n");
}

test("a lost CAS rebuilds on a disjoint winner and preserves both captures", async () => {
  const before = snapshot();
  const winner = winnerCommit("Concurrent.md", "Another capture\n");
  await writeFile(path.join(notebook, "Concurrent.md"), "Another capture\n");
  interception.before = (args) => {
    if (!args.includes("update-ref")) return;
    interception.before = undefined;
    git("update-ref", ref, winner);
  };
  expect(await createNotebookFile(draft)).toMatchObject({ git: "recorded" });
  expect(git("show", `${ref}:Personal/Notebook/Concurrent.md`).toString()).toBe("Another capture\n");
  expect(git("show", `${ref}:Personal/Notebook/${draft.name}`)).toEqual(Buffer.from(draft.body));
  expect(git("rev-parse", `${ref}^`).toString().trim()).toBe(winner);
  expect(interception.calls.filter((args) => args.includes("update-ref"))).toHaveLength(2);
  expect(snapshot()).toEqual(before);
});

test("a competing private entry is never replaced with this save's bytes", async () => {
  const before = snapshot();
  const winner = winnerCommit(draft.name, "Competing Git copy\n");
  interception.before = (args) => {
    if (!args.includes("update-ref")) return;
    interception.before = undefined;
    git("update-ref", ref, winner);
  };
  expect(await createNotebookFile(draft)).toMatchObject({ git: "conflict" });
  expect(await checkNotebookFile(draft)).toMatchObject({ match: "match", git: "conflict" });
  expect(git("show", `${ref}:Personal/Notebook/${draft.name}`).toString()).toBe("Competing Git copy\n");
  expect(await readFile(path.join(notebook, draft.name), "utf8")).toBe(draft.body);
  expect(snapshot()).toEqual(before);
});

test("symbolic refs and linked directories are unavailable without touching their targets", async () => {
  const before = snapshot();
  git("symbolic-ref", ref, "refs/heads/editor");
  expect(await createNotebookFile(draft)).toMatchObject({ git: "unavailable" });
  expect(await checkNotebookFile(draft)).toMatchObject({ match: "match", git: "unavailable" });
  expect(git("symbolic-ref", ref).toString().trim()).toBe("refs/heads/editor");
  git("symbolic-ref", "--delete", ref);
  await rm(path.join(root, ".git/refs/lor"), { recursive: true });
  await symlink(path.join(root, ".git/refs/heads"), path.join(root, ".git/refs/lor"));
  expect(await createNotebookFile({ name: "Another", body: "Another\n" })).toMatchObject({ git: "unavailable" });
  expect(snapshot()).toEqual(before);
});

test("checking a missing Git blob reports unavailable without writing a repair", async () => {
  await createNotebookFile(draft);
  const before = snapshot();
  const tip = git("rev-parse", ref);
  const blob = git("rev-parse", `${ref}:Personal/Notebook/${draft.name}`).toString().trim();
  const object = path.join(root, ".git/objects", blob.slice(0, 2), blob.slice(2));
  await rm(object);
  interception.calls = [];
  expect(await checkNotebookFile(draft)).toMatchObject({ match: "match", git: "unavailable" });
  expect(existsSync(object)).toBe(false);
  expect(interception.calls.flat()).not.toContain("-w");
  expect(git("rev-parse", ref)).toEqual(tip);
  expect(snapshot()).toEqual(before);
});

test("a redirected Git object fanout cannot write outside the object store", async () => {
  const before = snapshot();
  const outside = path.join(root, "outside-objects");
  await mkdir(outside);
  await symlink(outside, path.join(root, ".git/objects/ab"));
  expect(await createNotebookFile(draft)).toMatchObject({ id: expect.any(String), git: "unavailable" });
  expect(interception.calls).toEqual([]);
  expect(await readdir(outside)).toEqual([]);
  expect(snapshot()).toEqual(before);
});

test("a linked private reflog cannot append to an unrelated file", async () => {
  const before = snapshot();
  const outside = path.join(root, "unrelated-log");
  await writeFile(outside, "Leave this alone\n");
  await mkdir(path.join(root, ".git/logs/refs/lor"), { recursive: true });
  await symlink(outside, path.join(root, ".git/logs", ref));
  expect(await createNotebookFile(draft)).toMatchObject({ git: "unavailable" });
  expect(await checkNotebookFile(draft)).toMatchObject({ match: "match", git: "unavailable" });
  expect(await readFile(outside, "utf8")).toBe("Leave this alone\n");
  expect(snapshot()).toEqual(before);
});
