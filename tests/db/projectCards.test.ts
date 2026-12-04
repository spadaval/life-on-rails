// A project's card (lor-rn0a): the two sentences on the intent win; unset, the card reads the last
// change from the tasks and the committed time, and the next step from the open tasks.
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import { recategorizeBlock, startManualBlock, stopRunningBlock } from "../../src/server/attribution/blocks.js";
import { getGraph, getProjectCards } from "../../src/server/graph.js";
import { completeNextStep, completeTask, createIntent, getIntent, updateIntent } from "../../src/server/intents.js";
import { createPage } from "../../src/server/memory/pages.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
const H = 3600_000;

const api = (method: string, path: string, body?: unknown) =>
  handleApi(
    new Request(`http://127.0.0.1:3847/api/v1${path}`, {
      method,
      headers: { authorization: "Bearer test-agent-token-000", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

const cardOf = async (id: string, now?: Date) => {
  const graph = await getGraph(sql, now);
  return (await getProjectCards(sql, graph, now))[id]!;
};

dbDescribe("project cards", () => {
  it("reads the outcome from the page, the last change from tasks and time, and the next step from the open tasks", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Ship the app" }, ui);
    const project = await createIntent(sql, { type: "project", title: "Offline maps", parentId: goal.id }, ui);
    const bare = await createIntent(sql, { type: "project", title: "Public beta", parentId: goal.id }, ui);
    await createPage(sql, { slug: "projects/offline-maps", title: "Offline maps", body: "# Offline maps\n\nDownload a region before a hike.\n\n## Decisions\n- Regions.\n", intentId: project.id, via: "ui" });
    const later = await createIntent(sql, { type: "task", title: "Benchmark a download", parentId: project.id }, ui);
    const sooner = await createIntent(sql, { type: "task", title: "Draft the spec", parentId: project.id, dueAt: new Date("2026-12-10T08:00:00Z") }, ui);
    const finished = await createIntent(sql, { type: "task", title: "Pick the tile provider", parentId: project.id }, ui);
    await createIntent(sql, { type: "task", title: "Loose errand" }, ui);

    // A project with nothing under it and no page: every part is empty, and it still has a card.
    expect(await cardOf(bare.id)).toEqual({ page: null, outcome: null, last_change: null, next_step: null, tasks: [] });

    let card = await cardOf(project.id);
    expect(card).toMatchObject({ page: "projects/offline-maps", outcome: "Download a region before a hike.", last_change: null });
    expect(card.next_step).toEqual({ text: "Draft the spec", from: "task", task_id: sooner.id });
    expect(card.tasks).toEqual([sooner.id, later.id, finished.id]);

    await completeTask(sql, finished.id, ui);
    card = await cardOf(project.id);
    expect(card.last_change).toMatchObject({ text: "Done: Pick the tile provider", from: "task" });
    expect(card.tasks).toEqual([sooner.id, later.id]);

    // Committed time after the finished task is the newer change; time on the project itself names no task.
    const start = new Date(Date.now() + H);
    await startManualBlock(sql, { intentId: sooner.id }, ui, start);
    await stopRunningBlock(sql, ui, new Date(start.getTime() + 1.5 * H));
    const now = new Date(start.getTime() + 2 * H);
    card = await cardOf(project.id, now);
    expect(card.last_change).toMatchObject({ text: "Worked 1h 30m on Draft the spec", from: "time", at: new Date(start.getTime() + 1.5 * H).toISOString() });

    // An uncommitted block is a guess and says nothing.
    const [guess] = await sql<{ id: string }[]>`
      INSERT INTO time_block (id, t_start, t_end, origin, intent_id) VALUES (gen_random_uuid(), ${new Date(now.getTime() + H)}, ${new Date(now.getTime() + 2 * H)}, 'auto_activity', ${project.id}) RETURNING id`;
    const after = new Date(now.getTime() + 3 * H);
    expect((await cardOf(project.id, after)).last_change).toMatchObject({ from: "time", text: "Worked 1h 30m on Draft the spec" });
    await recategorizeBlock(sql, guess!.id, project.id, ui, {}, after);
    expect((await cardOf(project.id, after)).last_change).toMatchObject({ from: "time", text: "Worked 1h" });
  });

  it("the written sentences win, stamp when they were said, and clear back to the fallbacks", async () => {
    const project = await createIntent(sql, { type: "project", title: "Offline maps" }, ui);
    const task = await createIntent(sql, { type: "task", title: "Draft the spec", parentId: project.id }, ui);
    expect(project).toMatchObject({ last_change_summary: null, last_change_at: null, next_step_summary: null });

    const set = await updateIntent(sql, project.id, { lastChangeSummary: "  Tiles render offline on the Pixel.  ", nextStepSummary: "Benchmark a region download" });
    expect(set).toMatchObject({ last_change_summary: "Tiles render offline on the Pixel.", next_step_summary: "Benchmark a region download" });
    expect(set.last_change_at).not.toBeNull();
    let card = await cardOf(project.id);
    expect(card.last_change).toEqual({ text: "Tiles render offline on the Pixel.", at: set.last_change_at, from: "summary" });
    expect(card.next_step).toEqual({ text: "Benchmark a region download", from: "summary", task_id: null });
    expect(card.tasks).toEqual([task.id]);

    // An edit elsewhere, or the same sentence again, keeps the stamp; a new sentence moves it.
    await sql`UPDATE intent SET last_change_at = ${new Date("2026-11-01T00:00:00Z")} WHERE id = ${project.id}`;
    expect((await updateIntent(sql, project.id, { title: "Offline maps v2", lastChangeSummary: "Tiles render offline on the Pixel." })).last_change_at).toBe("2026-11-01T00:00:00.000Z");
    expect((await updateIntent(sql, project.id, { lastChangeSummary: "Region picker built." })).last_change_at).not.toBe("2026-11-01T00:00:00.000Z");

    // The written step done: it is the last change now, and the next step falls back to the open task.
    const stepped = await completeNextStep(sql, project.id);
    expect(stepped).toMatchObject({ last_change_summary: "Benchmark a region download", next_step_summary: null });
    card = await cardOf(project.id);
    expect(card.next_step).toEqual({ text: "Draft the spec", from: "task", task_id: task.id });
    await expect(completeNextStep(sql, project.id)).rejects.toThrow(/no written next step/);

    await updateIntent(sql, project.id, { lastChangeSummary: "" });
    expect(await getIntent(sql, project.id)).toMatchObject({ last_change_summary: null, last_change_at: null });
    expect((await cardOf(project.id)).last_change).toBeNull();
  });

  it("the API sets one sentence without touching the other, clears with null, and shows both in the graph", async () => {
    const project = await createIntent(sql, { type: "project", title: "Offline maps" }, ui);
    const first = await api("POST", `/intents/${project.id}/set`, { last_change: "Tiles render offline.", next_step: "Benchmark a download", thread: "t-1" });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ last_change_summary: "Tiles render offline.", next_step_summary: "Benchmark a download" });

    const second = await api("POST", `/intents/${project.id}/set`, { next_step: null, thread: "t-1" });
    expect(await second.json()).toMatchObject({ last_change_summary: "Tiles render offline.", next_step_summary: null });

    expect((await api("POST", `/intents/${project.id}/set`, { thread: "t-1" })).status).toBe(400);
    expect((await api("POST", `/intents/${project.id}/set`, { next_step: "x" })).status).toBe(400);

    const graph = (await (await api("GET", "/graph")).json()) as { markdown: string; cards: Record<string, { last_change: { text: string; from: string } }> };
    expect(graph.cards[project.id]!.last_change).toMatchObject({ text: "Tiles render offline.", from: "summary" });
    expect(graph.markdown).toMatch(/Offline maps — .*\n {2}- last change: Tiles render offline\., \d{4}-\d\d-\d\d\n/);
    const detail = (await (await api("GET", `/intents/${project.id}`)).json()) as { intent: { last_change_summary: string } };
    expect(detail.intent.last_change_summary).toBe("Tiles render offline.");
  });

  it("ignores waiting tasks for next_step fallback, refuses stale completeNextStep, and preserves concurrent summary edits", async () => {
    const project = await createIntent(sql, { type: "project", title: "Permit" }, ui);
    const waiting = await createIntent(sql, { type: "task", title: "Waiting for the reply", parentId: project.id, status: "waiting" }, ui);

    // Waiting task stays in card.tasks, but is NOT offered as next_step.
    const cardWaitingOnly = await cardOf(project.id);
    expect(cardWaitingOnly.tasks).toEqual([waiting.id]);
    expect(cardWaitingOnly.next_step).toBeNull();

    // Stale completeNextStep refuses when next_step_summary changed to B, leaving both Last and Next intact.
    await updateIntent(sql, project.id, { lastChangeSummary: "Submitted form", nextStepSummary: "Step B" });
    await expect(completeNextStep(sql, project.id, "Step A")).rejects.toThrow(/changed since/);
    expect(await getIntent(sql, project.id)).toMatchObject({ last_change_summary: "Submitted form", next_step_summary: "Step B" });

    // Matching expectedText succeeds atomically.
    const done = await completeNextStep(sql, project.id, "Step B");
    expect(done).toMatchObject({ last_change_summary: "Step B", next_step_summary: null });

    // Updating only Last preserves an independent Next written concurrently.
    await updateIntent(sql, project.id, { nextStepSummary: "Agent wrote Next" });
    await updateIntent(sql, project.id, { lastChangeSummary: "Owner edited Last" });
    expect(await getIntent(sql, project.id)).toMatchObject({ last_change_summary: "Owner edited Last", next_step_summary: "Agent wrote Next" });
  });
});
