// Notes are committed and pushed once they have been left alone for two minutes, whoever
// wrote them. Only note files: other work in the repository, staged or not, is untouched.
import { lstat } from "node:fs/promises";
import path from "node:path";
import { env } from "../env.js";
import { git } from "../git.js";
import { NOTE_FOLDERS, vaultRoot } from "./vault.js";

const QUIET_MS = 2 * 60_000;
const SUBJECT = "Save notes from LoR";

function folders(root: string): string[] {
  const notebook = env.LOR_NOTEBOOK_DIR.trim() && path.relative(root, env.LOR_NOTEBOOK_DIR.trim());
  return [...Object.keys(NOTE_FOLDERS), ...(notebook && !notebook.startsWith("..") ? [notebook] : [])];
}

/** When a file was last saved, or, once it is gone, when something last left its folder. */
async function changedAt(root: string, file: string): Promise<number> {
  try {
    return (await lstat(path.join(root, file))).mtimeMs;
  } catch (err) {
    if (!["ENOENT", "ENOTDIR"].includes((err as NodeJS.ErrnoException).code ?? "") || file === ".") throw err;
    return changedAt(root, path.dirname(file));
  }
}

export async function saveNotesToGit(now = Date.now()): Promise<{ committed: number; pushed: boolean }> {
  const root = vaultRoot();
  if (!root) return { committed: 0, pushed: false };
  const branch = (await git(root, ["branch", "--show-current"])).trim();
  if (branch !== "main") throw new Error(`${root} is on ${branch || "no branch"}, not main: notes are not being committed`);

  // --no-renames gives one path per entry.
  const status = await git(root, ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--", ...folders(root)]);
  const changed = status.split("\0").filter(Boolean).map((entry) => entry.slice(3))
    .filter((file) => file.endsWith(".md") && !file.split("/").some((part) => part.startsWith(".")));
  const times = await Promise.all(changed.map((file) => changedAt(root, file)));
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
