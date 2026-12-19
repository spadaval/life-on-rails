import { isUtf8 } from "node:buffer";
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat, open, readdir, readlink, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./env.js";

export type NotebookGitOutcome = "off" | "recorded" | "missing" | "conflict" | "unavailable";
const captureRef = "refs/lor/notebook-captures";

// No shell, inherited Git variables, user config, hooks, filters, signing,
// replacement objects, auto maintenance, index or working-tree commands.
function git(directory: string, args: string[], input?: Buffer) {
  return new Promise<{ code: number; out: Buffer }>((resolve, reject) => {
    const child = execFile("/usr/bin/git", [
      `--git-dir=${directory}`,
      "-c", "core.hooksPath=/dev/null", "-c", "core.logAllRefUpdates=false",
      "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "maintenance.auto=false", "-c", "protocol.allow=never", ...args,
    ], {
      env: {
        PATH: "/usr/bin:/bin", LANG: "C", GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_SYSTEM: "/dev/null", GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
        GIT_AUTHOR_NAME: "Notebook capture", GIT_AUTHOR_EMAIL: "notebook@example.invalid",
        GIT_COMMITTER_NAME: "Notebook capture", GIT_COMMITTER_EMAIL: "notebook@example.invalid",
      },
      encoding: "buffer", timeout: 5000, maxBuffer: 4 * 1024 * 1024,
    }, (error, out) => {
      if (error && typeof error.code !== "number") reject(new Error("Git unavailable"));
      else resolve({ code: error ? Number(error.code) : 0, out });
    });
    // A process killed before reading stdin may close its pipe first.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

type Git = (args: string[], input?: Buffer) => Promise<Buffer>;
type Entry = { mode: string; type: string; oid: string; name: string };

async function entries(run: Git, tree?: string): Promise<Entry[]> {
  if (!tree) return [];
  const result = await run(["ls-tree", "-z", tree]);
  if (!isUtf8(result)) throw Error("Invalid tree encoding");
  return result.toString("utf8").split("\0").filter(Boolean).map((line) => {
    const split = line.indexOf("\t");
    const [mode, type, oid] = line.slice(0, split).split(" ");
    if (split < 0 || !/^[0-9a-f]{40,64}$/.test(oid!)) throw Error("Invalid tree");
    return { mode: mode!, type: type!, oid: oid!, name: line.slice(split + 1) };
  });
}

async function tip(run: Git, directory: string) {
  // for-each-ref can silently omit a corrupt or dangling ref. Only a
  // confirmed absence permits the first commit or a "missing" result.
  const probe = await git(directory, ["show-ref", "--exists", captureRef]);
  if (probe.code === 2) return undefined;
  if (probe.code !== 0) throw Error("Unreadable ref");
  const refs = (await run(["for-each-ref", "--format=%(refname) %(objectname) %(symref)", captureRef])).toString("utf8").trim();
  const [ref, oid, symbolic] = refs.split(" ");
  if (symbolic || ref !== captureRef || !/^[0-9a-f]{40,64}$/.test(oid!)) throw Error("Ambiguous ref");
  if ((await run(["cat-file", "-t", oid!])).toString().trim() !== "commit") throw Error("Invalid ref");
  return oid!;
}

async function lookup(run: Git, tree: string | undefined, parts: string[]): Promise<Entry | undefined> {
  const entry = (await entries(run, tree)).find((entry) => entry.name === parts[0]);
  if (!entry || parts.length === 1) return entry;
  if (entry.mode !== "040000" || entry.type !== "tree") throw Error("Unsafe path");
  return lookup(run, entry.oid, parts.slice(1));
}

async function add(run: Git, tree: string | undefined, parts: string[], blob: string): Promise<string> {
  const list = await entries(run, tree);
  const previous = list.find((entry) => entry.name === parts[0]);
  if (previous && (previous.mode !== "040000" || previous.type !== "tree")) throw Error("Unsafe path");
  const entry = parts.length === 1
    ? { mode: "100644", type: "blob", oid: blob, name: parts[0]! }
    : { mode: "040000", type: "tree", oid: await add(run, previous?.oid, parts.slice(1), blob), name: parts[0]! };
  const next = [...list.filter((item) => item.name !== entry.name), entry];
  return (await run(["mktree", "-z"], Buffer.from(next.map((item) => `${item.mode} ${item.type} ${item.oid}\t${item.name}\0`).join("")))).toString().trim();
}

async function absentOrPlain(filename: string) {
  const stat = await lstat(filename).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink !== 1)) throw Error("Unsafe repository");
  return stat;
}

// The Notebook directory is already pinned by the file helper. Pin both Git
// directories too; child processes address our descriptors, not a reopened path.
// Linked worktrees, submodules, alternate object stores and bare repos are refused.
async function inRepository<T>(notebook: string, action: (run: Git, parts: string[], directory: string) => Promise<T>) {
  const configured = env.LOR_NOTEBOOK_GIT_ROOT;
  const root = path.resolve(configured);
  if (!path.isAbsolute(configured) || configured.split("/").includes("..") || root === "/"
      || root !== await realpath(configured)) throw Error("Unsafe root");
  // Vite moves this module into dist/server/assets. Do not assume a
  // fixed number of parents between the loaded module and the checkout.
  for (const location of [process.env.LOR_ROOT, process.cwd(), fileURLToPath(import.meta.url)]) {
    if (!location) continue;
    const relative = path.relative(root, await realpath(location));
    if (relative !== ".." && !relative.startsWith(".." + path.sep)) throw Error("Application checkout");
  }
  const relative = path.relative(root, await readlink(notebook));
  const parts = relative.split(path.sep);
  if (!relative || parts.some((part) => !part || part === ".." || part === ".git" || /[\p{Cc}\p{Cs}]/u.test(part))) throw Error("Unsafe path");
  const rootHandle = await open(root, constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const pinnedRoot = `/proc/${process.pid}/fd/${rootHandle.fd}`;
    if (await readlink(pinnedRoot) !== path.resolve(root)) throw Error("Moved root");
    const gitHandle = await open(`${pinnedRoot}/.git`, constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const directory = `/proc/${process.pid}/fd/${gitHandle.fd}`;
      if (await realpath(`${directory}/objects`) !== path.join(root, ".git/objects")
          || await realpath(`${directory}/refs`) !== path.join(root, ".git/refs")) throw Error("Unsafe repository");
      for (const name of ["config", "packed-refs", "refs/lor", captureRef, "objects/info", "objects/pack",
        "logs", "logs/refs", "logs/refs/lor", `logs/${captureRef}`]) {
        await absentOrPlain(`${directory}/${name}`);
      }
      for (const name of ["commondir", "objects/info/alternates", "shallow", "info/grafts"]) {
        if (await absentOrPlain(`${directory}/${name}`)) throw Error("Ambiguous repository");
      }
      // Git writes loose objects below their two-character fanout. Refuse a
      // redirected fanout before any object write; never walk the worktree.
      for (const entry of await readdir(`${directory}/objects`, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) throw Error("Unsafe object store");
      }
      const run: Git = async (args, input) => {
        const result = await git(directory, args, input);
        if (result.code) throw Error("Git unavailable");
        return result.out;
      };
      if ((await run(["rev-parse", "--is-bare-repository"])).toString().trim() !== "false") throw Error("Bare repository");
      return await action(run, parts, directory);
    } finally {
      await gitHandle.close();
    }
  } finally {
    await rootHandle.close();
  }
}

// Recording receives the submitted bytes, never a path to reread after an
// editor might have changed it. Checking calls only read-only Git plumbing.
export async function notebookGit(notebook: string, name: string, body: string, record: boolean): Promise<NotebookGitOutcome> {
  if (!env.LOR_NOTEBOOK_GIT_ROOT.trim()) return "off";
  try {
    return await inRepository(notebook, async (run, folder, directory) => {
      const parts = [...folder, name];
      let previous = await tip(run, directory);
      const blob = (await run(["hash-object", "--stdin", ...(record ? ["-w"] : [])], Buffer.from(body, "utf8"))).toString().trim();
      // CAS contention is the only retry: rebuild against the winning capture,
      // never retry file creation or overwrite an entry at the same path.
      for (let attempt = 0; attempt < (record ? 4 : 1); attempt++) {
        const existing = await lookup(run, previous, parts);
        if (existing) {
          if (existing.mode !== "100644" || existing.type !== "blob" || existing.oid !== blob) return "conflict";
          return (await run(["cat-file", "blob", existing.oid])).equals(Buffer.from(body, "utf8")) ? "recorded" : "unavailable";
        }
        if (!record) return "missing";
        const tree = await add(run, previous, parts, blob);
        const commit = (await run(["commit-tree", tree, ...(previous ? ["-p", previous] : [])], Buffer.from("Capture Markdown file\n"))).toString().trim();
        const result = await git(directory, ["update-ref", "--no-deref", captureRef, commit, previous ?? "0".repeat(blob.length)]);
        if (!result.code) return "recorded";
        // A lock failure, interrupt or IO failure is not evidence of contention.
        const winner = await tip(run, directory);
        if (winner === previous || !winner) return "unavailable";
        previous = winner;
      }
      return "unavailable";
    });
  } catch {
    // Git failure must not hide a successfully created ordinary file. Neither
    // diagnostics nor this result expose folder names, content or Git stderr.
    return "unavailable";
  }
}
