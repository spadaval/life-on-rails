import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { fileDigest, type FileContext } from "../../scripts/dated-contract.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { archiveGit as git } from "../../scripts/page-archive.js";
import { topicPath } from "../../scripts/topic-admission.js";

// Count actual invocations, independent of the load on the test host.
vi.mock(import("../../scripts/page-archive.js"), async original => {
  const api = await original();
  return { ...api, archiveGit: vi.fn(api.archiveGit) };
});

const prefix = "Shelf/Wiki";
const tree = (name: string) => prefix + "/" + name;
const topics = tree("topics");
const authored = tree("authored");
const excludes = `/${topics}/\n/${authored}/\n`;
async function scan(size: number, run: (ctx: FileContext, verify: () => Promise<void>) => Promise<void>) {
  const repository = await mkdtemp(path.join(tmpdir(), "lor-scan-"));
  const dir = path.join(repository, ".git/lor-topic-files");
  try {
    await git(null, ["init", "-q", repository]);
    await writeFile(path.join(repository, ".git/info/exclude"), excludes);
    const date = "2026-01-02T04:05:06.654321Z";
    const pages = Array.from({ length: size }, (_, i) => {
      const slug = (i % 2 ? "notes/sky/" : "topics/science/") + i;
      return { id: randomUUID(), slug, title: slug, body: "Clouds " + i, entity_id: null,
        intent_id: null, in_digest: false, head_version: 1, created_at: date, updated_at: date };
    });
    const ctx: FileContext = { repository, prefix, revision: "a".repeat(40), parentRevision: null,
      previous: null, snapshot: { pages, versions: [] }, sessions: [], changed: [] };
    for (const page of pages) {
      const file = path.join(repository, topicPath(prefix, page.slug));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, page.body);
    }
    await mkdir(dir, { mode: 0o700 });
    const directories: Record<string, string> = {};
    for (const name of ["", ".git", ".git/lor-topic-files", "Shelf", prefix, topics, topics + "/science",
      authored, authored + "/notes", authored + "/notes/sky"]) {
      const { dev, ino } = await stat(path.join(repository, name), { bigint: true });
      directories[name] = `${dev}:${ino}`;
    }
    const synced = Object.fromEntries(pages.map(p => [p.slug, fileDigest(p.body)]));
    await writeFile(path.join(dir, "state.json"), JSON.stringify({
      format: 2, prefix, revision: ctx.revision, synced, directories,
    }));
    const adapter = createDatedFiles({ repository, prefix, group: "topic" });
    await run(ctx, () => adapter.verify(ctx));
  } finally { await rm(repository, { recursive: true, force: true }); }
}

it.each([2, 48])("holds the Git command count fixed for a read of %i private paths", async size => {
  await scan(size, async (ctx, verify) => {
    const calls = vi.mocked(git);
    calls.mockClear();
    await verify();
    expect(calls).toHaveBeenCalledTimes(6);
    const checks = calls.mock.calls.filter(([, args]) => args.includes("check-ignore"));
    expect(checks).toHaveLength(2);
    for (const [, , input] of checks) {
      const paths = [topics + "/", authored + "/", ...ctx.snapshot.pages.map(p => topicPath(prefix, p.slug))];
      expect(input).toEqual(Buffer.from(paths.join("\0") + "\0"));
    }
  });
});

it.each([0, 3])("refuses one newly visible or staged file at position %i after a healthy read", async position => {
  await scan(4, async (ctx, verify) => {
    const { repository } = ctx;
    const file = topicPath(prefix, ctx.snapshot.pages[position]!.slug);
    const subtree = position === 0 ? topics : authored;
    const ignore = path.join(repository, ".gitignore");
    await verify();
    // The root pattern still covers the directory and the other notes.
    // A partial match returns success from check-ignore --stdin.
    let rules = `!/${file}\n`;
    for (let dir = path.posix.dirname(file); dir.startsWith(subtree); dir = path.posix.dirname(dir)) {
      rules = `!/${dir}/\n/${dir}/*\n` + rules;
    }
    await writeFile(ignore, rules);
    const paths = [topics + "/", authored + "/", ...ctx.snapshot.pages.map(p => topicPath(prefix, p.slug))];
    const response = await git(path.join(repository, ".git"), ["--work-tree=" + repository, "check-ignore", "-z", "--stdin"],
      paths.join("\0") + "\0");
    expect(response.toString()).toEqual(paths.filter(p => p !== file).join("\0") + "\0");
    await expect(verify()).rejects.toMatchObject({ code: "file-unverified" });
    await rm(ignore);
    await verify();
    await git(null, ["-C", repository, "add", "-f", "--", file]);
    await expect(verify()).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  });
});
