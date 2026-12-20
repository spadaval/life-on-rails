import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { applyArchive, archiveGit, compareArchive, makeTree, pageGroup, restoreArchive } from "../../scripts/page-archive.js";
import { archive, approvedDigest, approvedRole, changedRole, competingRole, dispose, git, id, ids, operational, prepare, reset, snapshot, urls, wiki, type Db, type Fixture } from "./remaining-wiki.fixture.js";

let f: Fixture;
const now = new Date("2026-12-19T12:00:00Z");
beforeAll(async () => { f = await prepare(); });
beforeEach(async () => {
  vi.stubGlobal("fetch", () => { throw new Error("network disabled in remaining-wiki rehearsal"); });
  await reset(f);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => { await dispose(f); });

async function contexts(db: Db) {
  // Even the clock imports the installation environment. Only load application
  // modules inside a test after prepare() has proved all three destinations.
  const { withClock } = await import("../../src/server/clock.js");
  const { getContext } = await import("../../src/server/memory/context.js");
  const { taskContextMarkdown } = await import("../../src/server/graph.js");
  return withClock(now, async () => ({ digest: await getContext(db), task: await taskContextMarkdown(db, ids.task) }));
}
// A test-only necessary condition for adoption, not an activation mechanism.
async function matchesRolePin(db: Db) {
  const copy = await snapshot(db);
  return copy.pages.find((p) => p.slug === "agent")?.body === approvedRole &&
    JSON.stringify(copy.pages.filter((p) => p.in_digest).map((p) => p.slug)) === JSON.stringify(approvedDigest);
}

describe("remaining wiki recovery without transferring authority", () => {
  it("compares all 14 heads and 28 sparse retained versions with original SQL and pins role bytes and membership", async () => {
    const original = await snapshot(f.source);
    expect(original.pages).toEqual(wiki().pages.sort((a, b) => a.slug.localeCompare(b.slug, "en")));
    expect(original.versions).toEqual(wiki().versions);
    const srcOps = await operational(f.source), targetOps = await operational(f.target);
    const { repo, baseline } = await archive(f, "approved.git");
    expect(await compareArchive(urls.source, repo, baseline)).toEqual({ pages: 14, versions: 28 });
    expect(await restoreArchive(urls.target, repo, baseline)).toEqual({ pages: 14, versions: 28 });
    expect(await snapshot(f.target)).toEqual(original);
    expect(await compareArchive(urls.target, repo, baseline)).toEqual({ pages: 14, versions: 28 });
    expect(await operational(f.source)).toEqual(srcOps);
    expect(await operational(f.target)).toEqual(targetOps);
    expect(await matchesRolePin(f.source)).toBe(true);
    expect(await matchesRolePin(f.target)).toBe(true);
    expect((await git(repo, "show", `${baseline}:pages/agent.md`))).toBe(approvedRole.trim());
    expect(pageGroup("briefs/2026-12-19")).toBe("brief");
    for (const slug of ["future/unclassified", "generated/unclassified"]) expect(pageGroup(slug)).toBe("unknown");
    const originalContext = await contexts(f.source), restored = await contexts(f.target);
    expect(restored).toEqual(originalContext);
    expect(restored.digest.pages.map((p) => p.slug)).toEqual(["agent", "me", "messaging-rules", "notes/digest"]);
    expect(restored.digest.pages[0]?.body).toBe(approvedRole);
    expect(restored.digest.markdown).not.toContain(competingRole);
    expect(restored.task).toContain(approvedRole.trim());
    expect(restored.task).toContain("## Page: projects/fiction");
    expect(restored.task).toContain("## Page: people/fiction");
    expect(restored.task).not.toContain(competingRole);
    expect(restored.task).not.toContain("## Page: notes/digest");
  });

  it("an altered imported agent reaches BOTH readers: selecting a slug does not authenticate its body; adoption refuses", async () => {
    const { repo, baseline } = await archive(f, "altered-role.git");
    await restoreArchive(urls.target, repo, baseline);
    await restoreArchive(urls.backup, repo, baseline);
    const manifest = (await archiveGit(repo, ["show", `${baseline}:manifest.json`])).toString();
    const files = new Map(wiki().pages.map((p) => [`pages/${p.slug}.md`, p.slug === "agent" ? changedRole : p.body]));
    files.set("manifest.json", manifest);
    const tree = await makeTree(repo, files);
    const revision = (await archiveGit(repo, ["commit-tree", tree, "-p", baseline], "Alter fictional role in a separate copy\n")).toString().trim();
    await applyArchive(urls.backup, repo, baseline, revision);
    const altered = await contexts(f.backup);
    expect(altered.digest.pages[0]).toMatchObject({ slug: "agent", body: changedRole, last_via: "git-import", last_source_ref: null });
    expect(altered.digest.markdown).toContain(changedRole.trim());
    expect(altered.task).toContain(changedRole.trim());
    expect(altered.task).not.toContain(approvedRole.trim());
    expect(altered.digest.pages.map((p) => p.slug)).toEqual(approvedDigest);
    const adoption = await matchesRolePin(f.backup) ? "requires remaining checks" : "refused";
    expect(adoption).toBe("refused"); // A successful import cannot approve its changed instructions.
    expect(await matchesRolePin(f.target)).toBe(true);
    expect(await snapshot(f.target)).toEqual(await snapshot(f.source));
    const versions = (await snapshot(f.backup)).versions.filter((v) => v.page_id === id(100));
    expect(versions.map((v) => v.version)).toEqual([1, 7, 8]);
    expect(versions[2]).toMatchObject({ via: "git-import", source_ref: null });
    expect(versions[2]?.note).toContain(baseline);
    expect(versions[2]?.note).toContain(revision);
  });

  it("digest inclusion and the task reader's explicit agent lookup are independent", async () => {
    await f.source`UPDATE page SET in_digest=false WHERE slug='agent'`;
    const c = await contexts(f.source);
    expect(c.digest.pages.map((p) => p.slug)).not.toContain("agent");
    expect(c.digest.markdown).not.toContain(approvedRole.trim());
    expect(c.task).toContain(approvedRole.trim());
    expect(await matchesRolePin(f.source)).toBe(false);
  });

  it.each(["missing-entity", "missing-intent", "wrong-table-entity", "wrong-table-intent", "dual", "duplicate-entity", "duplicate-intent"])("refuses %s binding without any partial page or operational changes", async (damage) => {
    const { repo, baseline } = await archive(f, `${damage}.git`);
    const meta = JSON.parse((await archiveGit(repo, ["show", `${baseline}:manifest.json`])).toString());
    const person = meta.pages.find((p: { slug: string }) => p.slug === "people/fiction");
    const project = meta.pages.find((p: { slug: string }) => p.slug === "projects/fiction");
    const other = meta.pages.find((p: { slug: string }) => p.slug === "topics/outer/inner");
    if (damage === "missing-entity") person.entity_id = id(999);
    else if (damage === "missing-intent") project.intent_id = id(999);
    else if (damage === "wrong-table-entity") person.entity_id = ids.project;
    else if (damage === "wrong-table-intent") project.intent_id = ids.person;
    else if (damage === "dual") person.intent_id = ids.project;
    else if (damage === "duplicate-entity") other.entity_id = ids.person;
    else other.intent_id = ids.project;
    const files = new Map(wiki().pages.map((p) => [`pages/${p.slug}.md`, p.body]));
    files.set("manifest.json", JSON.stringify(meta));
    const tree = await makeTree(repo, files);
    const root = (await archiveGit(repo, ["commit-tree", tree], "Invalid fictional bindings\n")).toString().trim();
    const before = await snapshot(f.target), ops = await operational(f.target);
    const attempt = restoreArchive(urls.target, repo, root);
    if (damage === "dual") await expect(attempt).rejects.toThrow("ambiguous page subject");
    else if (damage.startsWith("duplicate")) await expect(attempt).rejects.toThrow("duplicate page subject");
    else await expect(attempt).rejects.toMatchObject({ code: "23503" });
    expect(await snapshot(f.target)).toEqual(before);
    expect(await operational(f.target)).toEqual(ops);
    // Refusal of the damaged root does not contaminate the separately pinned baseline.
    await restoreArchive(urls.target, repo, baseline);
    expect(await snapshot(f.target)).toEqual(await snapshot(f.source));
  });

  it("accepts existing UUIDs with the wrong semantic kinds: exact recovery alone cannot authorize adoption", async () => {
    const { repo, baseline } = await archive(f, "wrong-kind.git");
    await f.target`UPDATE entity SET kind='org' WHERE id=${ids.person}`;
    await f.target`UPDATE intent SET type='task' WHERE id=${ids.project}`;
    const ops = await operational(f.target);
    await restoreArchive(urls.target, repo, baseline);
    expect(await snapshot(f.target)).toEqual(await snapshot(f.source));
    expect(await operational(f.target)).toEqual(ops);
    expect(await f.target`SELECT kind FROM entity WHERE id=${ids.person}`).toEqual([{ kind: "org" }]);
    expect(await f.target`SELECT type FROM intent WHERE id=${ids.project}`).toEqual([{ type: "task" }]);
    const c = await contexts(f.target);
    expect(c.task).toContain("## Page: people/fiction");
    expect(c.task).toContain("## Page: projects/fiction");
    expect(c.task).toContain("Fictional Project (task,");
    // Byte/membership approval is necessary, but insufficient for subject semantics.
    expect(await matchesRolePin(f.target)).toBe(true);
  });
});
