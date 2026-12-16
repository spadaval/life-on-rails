import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { beginWork, captureWork, decideWork, reportWork, reserveWork, workList } from "../../src/server/work.js";
import { assignTask, completeTask, createIntent, deleteIntent, getIntent, queueTask } from "../../src/server/intents.js";
import { dbDescribe } from "./helpers.js";

const input = {
  source_thread: "post-1",
  thread: "nightly",
  title: "Test the new version",
  why: "Requested yesterday",
  key: "verify",
};
const ready = { ...input, state: "ready", basis: "verification" };
dbDescribe("assistant work", () => {
  it("deduplicates two sweeps and preserves an owner's decision on replay", async () => {
    const [a, b] = await Promise.all([captureWork(sql, input), captureWork(sql, input)]);
    expect(a.id).toEqual(b.id);
    expect(await reserveWork(sql)).toBeNull();
    await decideWork(sql, { id: a.id, version: a.version, action: "dismiss" });
    await expect(decideWork(sql, { id: a.id, version: a.version, action: "approve" })).rejects.toMatchObject({
      code: "work-changed",
    });
    expect(await captureWork(sql, ready)).toMatchObject({ state: "dismissed" });
    expect(await reserveWork(sql)).toBeNull();
  });
  it("keeps unanswered questions off workers even through Later, then sends the answer with the assignment", async () => {
    const w = await captureWork(sql, { ...input, state: "needs_you" });
    const act = (action: string, version: number) =>
      decideWork(sql, { id: w.id, version, action, text: "Yes, test it" });
    await expect(act("approve", 1)).rejects.toMatchObject({ code: "work-changed" });
    await act("later", 1);
    await act("approve", 2);
    expect(await reserveWork(sql)).toBeNull();
    await act("answer", 3);
    const ticket = await reserveWork(sql);
    const job = await beginWork(sql, { ...ticket, thread: "runner" });
    expect(job.history.at(-2)).toMatchObject({ text: "Yes, test it" });
    await expect(
      reportWork(sql, { ...ticket, thread: "stranger", action: "finish", text: "wrong" }),
    ).rejects.toMatchObject({ code: "work-changed" });
    await reportWork(sql, { ...ticket, thread: "runner", action: "finish", text: "Verified" });
    await reportWork(sql, { ...ticket, thread: "system", action: "interrupted", text: "lost connection" });
    expect((await workList(sql))[0]).toMatchObject({ state: "done", result: "Verified" });
  });
  it("reserves once, binds one worker, recovers a lost turn without replay", async () => {
    await captureWork(sql, ready);
    const tickets = (await Promise.all([reserveWork(sql), reserveWork(sql)])).filter(Boolean);
    expect(tickets).toHaveLength(1);
    const [t] = tickets;
    await beginWork(sql, { ...t, thread: "one" });
    await expect(beginWork(sql, { ...t, thread: "two" })).rejects.toMatchObject({ code: "work-changed" });
    await reportWork(sql, { ...t, thread: "runner", action: "interrupted", text: "Check partial work" });
    expect((await workList(sql))[0]).toMatchObject({ state: "needs_you" });
    expect(await reserveWork(sql)).toBeNull();
  });
  it("prioritizes work, limits automatic starts, and leaves room for owner requests", async () => {
    await expect(captureWork(sql, { ...input, state: "ready" })).rejects.toThrow();
    for (let i = 0; i < 4; i++) await captureWork(sql, { ...ready, key: "task-" + i });
    const [first] = await workList(sql);
    await decideWork(sql, { id: first!.id, version: 1, action: "priority", priority: "low" });
    for (let i = 0; i < 3; i++) expect((await reserveWork(sql))?.id).not.toEqual(first!.id);
    expect(await reserveWork(sql)).toBeNull();
    const p = await captureWork(sql, { ...input, key: "bonus" });
    await decideWork(sql, { id: p.id, version: 1, action: "approve" });
    expect(await reserveWork(sql)).toMatchObject({ id: p.id });
  });
  it.each(["before reserve", "after reserve"])("revokes the handoff on deletion %s", async (timing) => {
    const task = await createIntent(sql, { type: "task", title: "Cancel this handoff" }, { via: "ui" });
    await queueTask(sql, task.id);
    const ticket = timing === "after reserve" ? await reserveWork(sql) : null;
    if (timing === "after reserve") expect(ticket?.id).toBe(task.id);
    expect(await deleteIntent(sql, task.id)).toEqual({ removed: "deleted" });
    expect(await reserveWork(sql)).toBeNull();
    if (ticket) {
      await expect(beginWork(sql, { ...ticket, thread: "late" })).rejects.toMatchObject({ code: "work-changed" });
    }
    const [entry] = await workList(sql);
    expect(entry?.state).toBe("dismissed");
    expect(entry?.history.at(-1)?.action).toBe("task-deleted");
  });
  it("closes a question when the owner completes the original task", async () => {
    const task = await createIntent(sql, { type: "task", title: "Check delivery" }, { via: "ui" });
    await queueTask(sql, task.id);
    const ticket = await reserveWork(sql);
    await beginWork(sql, { ...ticket, thread: "worker" });
    await reportWork(sql, { ...ticket, thread: "worker", action: "ask", text: "Which date?" });
    await completeTask(sql, task.id, { via: "ui", memo: "Already delivered" });
    expect((await workList(sql))[0]).toMatchObject({ state: "done", result: "Already delivered" });
  });
  it("projects queued tasks, respects take-back and updates the original task exactly once", async () => {
    const t = await createIntent(sql, { type: "task", title: "Old queue" }, { via: "ui" });
    await queueTask(sql, t.id);
    await assignTask(sql, t.id, "owner");
    expect(await reserveWork(sql)).toBeNull();
    await queueTask(sql, t.id);
    const ticket = await reserveWork(sql);
    expect(ticket?.id).toEqual(t.id);
    await beginWork(sql, { ...ticket, thread: "one" });
    await reportWork(sql, { ...ticket, thread: "one", action: "finish", text: "Task delivered" });
    expect((await getIntent(sql, t.id)).status).toBe("done");
    expect((await workList(sql))[0]).toMatchObject({ state: "done", result: "Task delivered" });
    expect(await sql`SELECT id FROM commitment WHERE intent_id=${t.id}`).toHaveLength(1);
  });
});
