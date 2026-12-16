// The loop between a thread's work and what Sumeet reads (lor-i6wd). A thread records a project's
// milestone and next step with `lor intent set`, and the project's card on /goals shows exactly those.
// Each `lor` here is the real cli/lor.mjs: it runs with fetch replaced by one that prints the request
// it would have made, and the test hands that request to the API. So the words travel the whole way:
// the command line, the request, the database, the card.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import { getGraph, getProjectCards } from "../../src/server/graph.js";
import { completeTask, createIntent } from "../../src/server/intents.js";
import { createPage, readPage, updatePage } from "../../src/server/memory/pages.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
const dir = mkdtempSync(path.join(tmpdir(), "lor-loop-"));
const envFile = path.join(dir, "env");
const capture = path.join(dir, "capture.mjs");
writeFileSync(envFile, "LOR_AGENT_TOKEN=unused\n");
writeFileSync(capture, 'globalThis.fetch = async (url, init) => { process.stderr.write(`CALL ${JSON.stringify({ url, method: init?.method ?? "GET", body: init?.body ?? null })}\\n`); return new Response("{}"); };\n');

/** Run `lor <args>` in a thread, and answer the request it makes from the API. */
async function lor(args: string[], input = ""): Promise<{ status: number; json: unknown }> {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("LOR_") && k !== "T3CODE_THREAD_ID"));
  const r = spawnSync(process.execPath, ["--import", capture, path.resolve("cli/lor.mjs"), ...args], {
    encoding: "utf8", input, env: { ...clean, LOR_ENV_FILE: envFile, LOR_PORT: "3857", T3CODE_THREAD_ID: "thread-coding-1" },
  });
  const line = r.stderr.split("\n").find((l) => l.startsWith("CALL "));
  if (!line) throw new Error(`lor ${args.join(" ")} made no request (exit ${r.status}): ${r.stderr}`);
  const call = JSON.parse(line.slice(5)) as { url: string; method: string; body: string | null };
  const res = await handleApi(new Request(call.url.replace(":3857", ":3847"), {
    method: call.method,
    headers: { authorization: "Bearer test-agent-token-000", ...(call.body ? { "content-type": "application/json" } : {}) },
    body: call.body ?? undefined,
  }));
  return { status: res.status, json: await res.json() };
}

/** What /goals reads for its cards (getGraphFn in src/server/functions/graph.ts). */
const cardOf = async (id: string) => {
  const graph = await getGraph(sql);
  return (await getProjectCards(sql, graph))[id]!;
};

dbDescribe("a thread's milestone reaches the project's card", () => {
  it("shows the recorded last change and next step, not an older task or a page edit", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Ship the app" }, ui);
    const project = await createIntent(sql, { type: "project", title: "Offline maps", parentId: goal.id }, ui);
    await createPage(sql, { slug: "projects/offline-maps", title: "Offline maps", body: "Download a region before a hike.\n", intentId: project.id, via: "ui" });
    const finished = await createIntent(sql, { type: "task", title: "Pick the tile provider", parentId: project.id }, ui);
    const open = await createIntent(sql, { type: "task", title: "Draft the spec", parentId: project.id }, ui);
    await completeTask(sql, finished.id, ui);

    // Before anyone says anything, the card can only guess from the tasks.
    let card = await cardOf(project.id);
    expect(card.last_change).toMatchObject({ text: "Done: Pick the tile provider", from: "task" });
    expect(card.next_step).toEqual({ text: "Draft the spec", from: "task", task_id: open.id });

    const milestone = "Tiles render offline on the Pixel";
    const step = "Benchmark a region download on cellular";
    const set = await lor(["intent", "set", project.id, "--last-change", milestone, "--next-step", step]);
    expect(set.status).toBe(200);

    card = await cardOf(project.id);
    expect(card.last_change).toMatchObject({ text: milestone, from: "summary" });
    expect(card.next_step).toEqual({ text: step, from: "summary", task_id: null });
    // The open task is still there to do; it is just no longer what the card leads with.
    expect(card.tasks).toEqual([open.id]);

    // Later routine activity does not displace it: a page edit, a new task, another task finished.
    const page = await readPage(sql, "projects/offline-maps");
    const edit = await lor(["page", "update", "projects/offline-maps", "--base", String(page.version), "--note", "tidy"], "Download a region before a hike.\n\n## Notes\n- Reworded.\n");
    expect(edit).toMatchObject({ status: 200, json: { changed: true } });
    const later = await createIntent(sql, { type: "task", title: "Rename the settings screen", parentId: project.id }, ui);
    card = await cardOf(project.id);
    expect(card.last_change).toMatchObject({ text: milestone, from: "summary" });
    expect(card.next_step).toEqual({ text: step, from: "summary", task_id: null });

    // `lor done` on a task closes the task, with its memo; the written milestone stays the card's last change.
    expect((await lor(["done", later.id, "--memo", "Renamed"])).status).toBe(200);
    card = await cardOf(project.id);
    expect(card.last_change).toMatchObject({ text: milestone, from: "summary" });
    expect(card.tasks).toEqual([open.id]);

    // The next milestone replaces the first, and `off` hands the next step back to the open task.
    expect((await lor(["intent", "set", project.id, "--last-change", "A region downloads in 40 s on cellular", "--next-step", "off"])).status).toBe(200);
    card = await cardOf(project.id);
    expect(card.last_change).toMatchObject({ text: "A region downloads in 40 s on cellular", from: "summary" });
    expect(card.next_step).toEqual({ text: "Draft the spec", from: "task", task_id: open.id });
  });
});

dbDescribe("the morning brief's first sentence", () => {
  const good = "Give Hawthorne written notice. Due Friday, two days left.\n\n- 09:30 standup\n";
  const long = "Give Hawthorne Property Management written notice of the move-out before Friday. Two days left.\n";

  it("is refused past 60 characters when the agent writes it, on create and on update, and says what to do", async () => {
    const refused = await lor(["page", "create", "briefs/2026-12-05", "--title", "Brief"], long);
    expect(refused.status).toBe(409);
    expect(refused.json).toMatchObject({ error: { code: "brief-lead-too-long", detail: { length: 80, max: 60 } } });
    expect(JSON.stringify(refused.json)).toMatch(/60 characters at most.*Shorten it/);
    expect(await sql`SELECT 1 FROM page WHERE slug = 'briefs/2026-12-05'`).toHaveLength(0);

    expect((await lor(["page", "create", "briefs/2026-12-05", "--title", "Brief"], good)).status).toBe(200);
    expect((await lor(["page", "update", "briefs/2026-12-05", "--base", "1"], long)).status).toBe(409);
    expect((await lor(["page", "update", "briefs/2026-12-05", "--base", "1", "--dry-run"], long)).status).toBe(409);
    expect((await readPage(sql, "briefs/2026-12-05")).body).toBe(good);
    // A long line further down is the brief's business; only the first sentence is the one thing.
    expect((await lor(["page", "update", "briefs/2026-12-05", "--base", "1"], `${good}\n${long}`)).status).toBe(200);
    // A short complete action followed by a longer explanation on the same line is accepted and splits cleanly.
    const shortAction = "Call Mom. She needs your answer before she books her train ticket tomorrow.\n";
    expect((await lor(["page", "update", "briefs/2026-12-05", "--base", "2"], shortAction)).status).toBe(200);
    const saved = (await readPage(sql, "briefs/2026-12-05")).body;
    expect(saved).toBe(shortAction);
    const { splitBrief } = await import("../../src/components/format.js");
    expect(splitBrief(saved)).toEqual({
      lead: "Call Mom.",
      rest: "She needs your answer before she books her train ticket tomorrow.",
    });
  });

  it("is not a rule for other pages, or for the owner's own edit", async () => {
    expect((await lor(["page", "create", "topics/moving", "--title", "Moving"], long)).status).toBe(200);
    await createPage(sql, { slug: "briefs/2026-12-06", title: "Brief", body: good, via: "agent" });
    const edited = await updatePage(sql, { slug: "briefs/2026-12-06", base: 1, body: long, via: "ui" });
    expect(edited.changed).toBe(true);
  });
});

dbDescribe("nightly handoff through the CLI", () => {
  it("keeps a proposal out of the runner and includes the source in memory", async () => {
    const args = ["work", "capture", "--source", "source-one", "--key", "compare", "--title", "Compare timelines", "--why", "Unconfirmed idea"];
    const first = await lor(args);
    expect(first.json).toMatchObject({state:"proposed", source_thread:"source-one"});
    const again = await lor([...args,"--state","ready","--basis","requested"]);
    expect(again.json).toMatchObject({state:"proposed"});
    expect((await lor(["work","reserve"])).json).toEqual({work:null});
    expect((await lor(["work","list"])).json).toMatchObject({work:[{title:"Compare timelines"}]});
    expect(JSON.stringify((await lor(["context"])).json)).toContain("Compare timelines");
  });
  it("saves briefing text without a WhatsApp recipient and finds it after compaction", async () => {
    const sent = await lor(["message","Inspect the prepared comparison"]);
    expect(sent.status).toBeLessThan(300);
    expect((await lor(["message","history"])).json).toMatchObject({results:[{text:"Inspect the prepared comparison",direction:"out"}]});
  });
});
