// Notes are committed and pushed once they have been left alone for two minutes, whoever
// wrote them. Only note files: other work in the repository, staged or not, is untouched.
import { execFile } from "node:child_process";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { env } from "../env.js";
import { NOTE_FOLDERS, vaultRoot } from "./vault.js";

const QUIET_MS = 2 * 60_000;
const SUBJECT = "Save notes from LoR";

function git(root: string, args: string[], input = ""): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile("git", ["-C", root, ...args], { timeout: 60_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }, (err, stdout, stderr) => {
      if (err) reject(new Error(`git ${args[0]}: ${stderr.trim() || err.message}`));
      else resolve(stdout);
    });
    child.stdin!.on("error", () => {});
    child.stdin!.end(input);
  });
}

function folders(root: string): string[] {
  const notebook = env.LOR_NOTEBOOK_DIR.trim() && path.relative(root, env.LOR_NOTEBOOK_DIR.trim());
  return [...Object.keys(NOTE_FOLDERS), ...(notebook && !notebook.startsWith("..") ? [notebook] : [])];
}

export async function saveNotesToGit(now = Date.now()): Promise<{ committed: number; pushed: boolean }> {
  const root = vaultRoot();
  if (!root) return { committed: 0, pushed: false };
  const branch = (await git(root, ["branch", "--show-current"])).trim();
  if (branch !== "main") throw new Error(`${root} is on ${branch || "no branch"}, not main: notes are not being committed`);

  // --no-renames gives one path per entry.
  const status = await git(root, ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--", ...folders(root)]);
  const changed = status.split("\0").filter(Boolean).map((entry) => entry.slice(3)).filter((file) => !path.basename(file).startsWith("."));
  const times = await Promise.all(changed.map((file) => lstat(path.join(root, file)).then((s) => s.mtimeMs, () => 0)));
  let committed = 0;
  if (changed.length && times.every((t) => now - t >= QUIET_MS)) {
    const list = changed.join("\0") + "\0";
    const paths = ["--pathspec-from-file=-", "--pathspec-file-nul"];
    await git(root, ["--literal-pathspecs", "add", "-A", ...paths], list);
    await git(root, ["--literal-pathspecs", "commit", "--quiet", "--only", "-m", SUBJECT, ...paths], list);
    committed = changed.length;
  }

  // Also retries a push that failed earlier. Someone else's commits alone are theirs to push.
  if (!(await git(root, ["remote"])).trim()) return { committed, pushed: false };
  const ahead = await git(root, ["log", "--format=%s", "origin/main..main"]);
  if (!ahead.split("\n").includes(SUBJECT)) return { committed, pushed: false };
  await git(root, ["push", "--quiet", "origin", "main:main"]);
  return { committed, pushed: true };
}
