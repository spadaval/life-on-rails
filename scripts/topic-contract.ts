// Installed topic contracts. No configuration loading or database defaults.
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import path from "node:path";
import { ArchiveRefusal, archiveGit as git, localDatabase } from "./page-archive.js";
import { topicPath, validInstalledTopicSlug } from "./topic-admission.js";
import { Refused } from "../src/server/errors.js";

export const TOPIC_CONFIRMATION = "enroll all inspected topics beside this journal";
export const validTopicSlug = (slug: string) => /^topics\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(slug) &&
  slug.length <= 3500 && slug.split("/").every(s => s.length <= 240);
export const topicDatabase = localDatabase; // Production accepts ordinary names; test reset helpers do not.
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new Refused("topic-writer-unavailable", message); }
export const topicExclusion = (prefix: string) => `/${prefix}/topics/`;

/** Verify the real local exclude, actual index and effective ignores with ambient overrides disabled. */
export async function verifyTopicProtection(repository: string, prefix: string, slugs: string[] = [], expanded = false) {
  expanded ||= slugs.some(s => !validTopicSlug(s));
  check(path.isAbsolute(repository) && await realpath(repository) === repository &&
    /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix), "canonical checkout and clean topic prefix required");
  const root = await open(path.join(repository, ".git"), constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const repo = `/proc/${process.pid}/fd/${root.fd}`;
    try { await lstat(`${repo}/commondir`); check(false, "linked or redirected Git directory refused"); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    check((await git(repo, ["rev-parse", "--is-bare-repository"])).toString().trim() === "false", "regular Git checkout required");
    const info = await open(`${repo}/info`, constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const exclude = await open(`/proc/${process.pid}/fd/${info.fd}/exclude`, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try { const stat = await exclude.stat(); check(stat.isFile() && stat.nlink === 1, "ordinary local exclude required");
        const lines = (await exclude.readFile("utf8")).split(/\r?\n/);
        check(lines.includes(topicExclusion(prefix)) && (!expanded || lines.includes(`/${prefix}/authored/`)), "literal anchored topic exclusions required in .git/info/exclude");
      } finally { await exclude.close(); }
    } finally { await info.close(); }
    // A successful check-ignore means at least one path was ignored.
    // Require one exact NUL-delimited match for every tree and note.
    const subtrees = [`${prefix}/topics`, ...(expanded ? [`${prefix}/authored`] : [])];
    const args = ["--work-tree=" + repository, "-c", "core.excludesFile=/dev/null", "-c", "core.ignoreCase=false"];
    check((await git(repo, [...args, "ls-files", "-z", "--", ...subtrees])).length === 0, "topic subtree contains tracked or staged files");
    const paths = [...subtrees.map(tree => tree + "/"), ...slugs.map(slug => {
      check(validInstalledTopicSlug(slug), "unsupported topic path");
      return topicPath(prefix, slug);
    })];
    for (const relative of paths) {
      let current = repository;
      const pieces = relative.replace(/\/$/, "").split("/");
      for (let i = 0; i < pieces.length; i++) {
        current = path.join(current, pieces[i]!);
        let stat;
        try { stat = await lstat(current); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") break; throw e; }
        const dir = i < pieces.length - 1 || relative.endsWith("/");
        check(dir ? stat.isDirectory() : stat.isFile(), "ordinary non-aliased topic path required");
        if (dir) {
          try { await lstat(path.join(current, ".git")); check(false, "nested Git directory refused"); }
          catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
        }
      }
    }
    const request = Buffer.from(paths.join("\0") + "\0");
    const ignored = await git(repo, [...args, "check-ignore", "-z", "--stdin"], request);
    // Keep the same refusal as a failed single-path Git probe.
    if (!ignored.equals(request)) throw new ArchiveRefusal("private topic path is not ignored");
  } finally { await root.close(); }
}
