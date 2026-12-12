// One next action for a free stretch, and the running project's context, on Today and /device/home (lor-4s3y).
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { recategorizeBlock, startManualBlock, stopRunningBlock } from "../../src/server/attribution/blocks.js";
import { lockBlocks, syncCalendarFill } from "../../src/server/attribution/fill.js";
import { withClock } from "../../src/server/clock.js";
import { deviceHome } from "../../src/server/device.js";
import { getGraph } from "../../src/server/graph.js";
import { createIntent } from "../../src/server/intents.js";
import { createPage } from "../../src/server/memory/pages.js";
import { dayNext } from "../../src/server/nextAction.js";
import { addPlace } from "../../src/server/places.js";
import { getToday } from "../../src/server/today.js";
import { uuidv7 } from "../../src/shared/ids.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
// Local hours on Wed 2026-10-14 (PDT = UTC-7).
const at = (hour: number, minute = 0, day = 14) => new Date(Date.UTC(2026, 9, day, hour + 7, minute));
const DATE = "2026-10-14";
const HOME = { lat: 37.77, lon: -122.42 };

async function read(now: Date) {
  const today = await getToday(sql, DATE, now);
  return dayNext(sql, today, await getGraph(sql, now), now);
}

async function world() {
  const lor = await createIntent(sql, { type: "goal", title: "Ship LoR", weeklyHourTarget: 10 }, ui);
  const house = await createIntent(sql, { type: "goal", title: "Home life" }, ui);
  const maps = await createIntent(sql, { type: "project", title: "Offline maps", parentId: lor.id }, ui);
  await createPage(sql, { slug: "projects/offline-maps", title: "Offline maps", body: "# Offline maps\n\nDownload a region before a hike.\n", intentId: maps.id, via: "ui" });
  const spec = await createIntent(sql, { type: "task", title: "Draft the spec", parentId: maps.id, estimateHours: 0.5, description: "Cover regions and storage." }, ui);
  const bench = await createIntent(sql, { type: "task", title: "Benchmark a download", parentId: maps.id }, ui);
  const tiles = await createIntent(sql, { type: "task", title: "Research tile providers", parentId: maps.id, assignee: "agent", threadRef: "thread-7" }, ui);
  const plants = await createIntent(sql, { type: "task", title: "Water the plants", parentId: house.id }, ui);
  // Due today but three hours long: it does not fit the hour before the meeting.
  await createIntent(sql, { type: "task", title: "Write the report", estimateHours: 3, dueAt: at(23) }, ui);
  // The agent's own and waiting tasks are never offered.
  await createIntent(sql, { type: "task", title: "Agent errand", assignee: "agent" }, ui);
  await addPlace(sql, { name: "Home", ...HOME, intentId: house.id });

  await sql`INSERT INTO google_sync_state (calendar_id, summary) VALUES ('cal', 'cal') ON CONFLICT DO NOTHING`;
  await sql`INSERT INTO google_event ${sql({ calendar_id: "cal", event_id: "sync", title: "Sync", t_start: at(13), t_end: at(14) })}`;
  await sql.begin(async (tx) => { await lockBlocks(tx); await syncCalendarFill(tx, at(0), at(24)); });

  // An hour on the benchmark this morning.
  const early = await startManualBlock(sql, { intentId: bench.id }, ui, at(9));
  await stopRunningBlock(sql, ui, at(10));
  return { lor, maps, spec, bench, tiles, plants, early };
}

const fixAt = (when: Date) =>
  sql`INSERT INTO observation (id, t_start, source, device, payload) VALUES (${uuidv7()}, ${when}, 'android', 'pixel', ${sql.json({ kind: "location", lat: HOME.lat, lon: HOME.lon, accuracy_m: 10 })})`;

dbDescribe("the next action and the running project", () => {
  it("offers one startable thing for the next free stretch, with why, its length as known, and another or a break", async () => {
    const w = await world();
    let s = (await read(at(12))).suggestion!;
    expect(s.stretch).toMatchObject({ minutes: 60, starts_now: true });
    // Ship LoR has 1h of its 10h: the spec is behind a goal short of its week, and its 30m estimate fits.
    expect(s.pick).toMatchObject({ title: "Draft the spec", intent_id: w.spec.id, project: { title: "Offline maps" }, length: { minutes: 30, source: "estimate" }, fits: true });
    expect(s.pick!.reason).toBe("Ship LoR has 1h of its 10h this week. You worked on Offline maps earlier today.");
    // The alternative is from somewhere else; no break is needed after a pause, in an hour, with another thing open.
    expect(s.alternative).toMatchObject({ title: "Water the plants", length: null, fits: null });
    expect(s.rest).toBeNull();
    const offered = [s.pick!.title, s.alternative!.title];
    expect(offered).not.toContain("Write the report");
    expect(offered).not.toContain("Agent errand");

    // At home, the place's goal comes first, said as the reason; a guess is never said to fit.
    await fixAt(at(11, 50));
    s = (await read(at(12))).suggestion!;
    expect(s.pick).toMatchObject({ title: "Water the plants", reason: "You're at Home.", fits: null });
    expect(s.alternative?.title).toBe("Draft the spec");

    // Inside the meeting the stretch is the next one, after it.
    s = (await read(at(13, 30))).suggestion!;
    expect(s.stretch).toMatchObject({ t_start: at(14).toISOString(), starts_now: false });

    // The waking day over: nothing to start, and why.
    expect((await read(at(22, 30))).suggestion).toMatchObject({ stretch: null, pick: null, note: "No free stretch of 15 minutes is left today." });
    // Another day: no suggestion at all.
    const yesterday = await getToday(sql, "2026-10-13", at(12));
    expect(await dayNext(sql, yesterday, await getGraph(sql, at(12)), at(12))).toEqual({ suggestion: null, running: null });
  });

  it("while a task runs, keeps its project's last change, next action, open work, notes, time and threads close; stopping brings the suggestion back", async () => {
    const w = await world();
    await startManualBlock(sql, { intentId: w.spec.id }, ui, at(12));
    const now = at(12, 20);
    let n = await read(now);
    expect(n.suggestion).toBeNull();
    const c = n.running!;
    expect(c).toMatchObject({
      intent_id: w.spec.id,
      project: { id: w.maps.id, title: "Offline maps" },
      task: { id: w.spec.id, title: "Draft the spec" },
      last_change: { text: "Worked 1h on Benchmark a download", from: "time" },
      // The next step is the task already running, so the one after it.
      next_step: { text: "Benchmark a download", from: "task", task_id: w.bench.id },
      notes: { page: "projects/offline-maps", outcome: "Download a region before a hike.", project: null, description: "Cover regions and storage." },
      today_s: 3600,
      open_count: 3,
      threads: [{ id: "thread-7", label: "Research tile providers" }],
    });
    expect(c.open.map((t) => [t.title, t.agent, t.thread])).toEqual([
      ["Draft the spec", false, null], ["Benchmark a download", false, null], ["Research tile providers", true, "thread-7"],
    ]);
    expect(c.week_hours).toBeCloseTo(1, 5);

    // The phone reads the same, inside `focus`.
    const home = await withClock(now, () => deviceHome(now, { read: async () => null } as never));
    expect(home.focus.context).toEqual(c);
    expect(home.focus.suggestion).toBeNull();

    // Switch to the project itself: the same context, with no task.
    await stopRunningBlock(sql, ui, at(12, 25));
    await startManualBlock(sql, { intentId: w.maps.id }, ui, at(12, 25));
    n = await read(at(12, 30));
    expect(n.running).toMatchObject({ intent_id: w.maps.id, task: null, next_step: { text: "Draft the spec" }, today_s: 3600 + 25 * 60 });

    // A category is not a project: nothing to keep close.
    await stopRunningBlock(sql, ui, at(12, 31));
    const admin = (await sql<{ id: string }[]>`SELECT id FROM intent WHERE system AND title = 'Admin'`)[0]!;
    const block = await startManualBlock(sql, { intentId: admin.id }, ui, at(12, 31));
    expect((await read(at(12, 35))).running).toBeNull();

    // Stopped: the suggestion is back, and the long run is not (the work just done was short).
    await stopRunningBlock(sql, ui, at(12, 40));
    await recategorizeBlock(sql, block.id, admin.id, ui);
    n = await read(at(12, 41));
    expect(n.running).toBeNull();
    expect(n.suggestion?.pick).not.toBeNull();
  });

  it("keeps a project's own Notes beside it with no page, and never takes the project's estimate as its written step's", async () => {
    const garden = await createIntent(sql, { type: "project", title: "Garden", description: "Order native seeds before planting.", estimateHours: 20 }, ui);
    await sql`UPDATE intent SET next_step_summary = 'Choose seeds' WHERE id = ${garden.id}`;
    // An hour free: the 20-hour estimate is the project's, so the step is offered with its length unknown.
    const s = (await read(at(12))).suggestion!;
    expect(s.pick).toMatchObject({ title: "Choose seeds", kind: "project", intent_id: garden.id, length: null, fits: null });

    await startManualBlock(sql, { intentId: garden.id }, ui, at(12));
    expect((await read(at(12, 10))).running?.notes).toEqual({ page: null, outcome: null, project: "Order native seeds before planting.", description: null });
    // A task under it keeps the project's Notes and adds its own.
    const seeds = await createIntent(sql, { type: "task", title: "Order seeds", parentId: garden.id, description: "From the native nursery." }, ui);
    await stopRunningBlock(sql, ui, at(12, 15));
    await startManualBlock(sql, { intentId: seeds.id }, ui, at(12, 15));
    expect((await read(at(12, 20))).running?.notes).toEqual({ page: null, outcome: null, project: "Order native seeds before planting.", description: "From the native nursery." });
  });

  it("offers a break after a long run of work", async () => {
    const w = await world();
    await startManualBlock(sql, { intentId: w.bench.id }, ui, at(10));
    await stopRunningBlock(sql, ui, at(11, 55));
    const s = (await read(at(12))).suggestion!;
    expect(s.rest).toEqual({ minutes: 15, reason: "2h 55m of work with no break" });
  });
});
