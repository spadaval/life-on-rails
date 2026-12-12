// Reconstruction (lor-qo0o): the nightly agent writes a completed day's supported time as inferred
// blocks, inside fill blocks and in empty time, and never over protected time. Repeat runs are stable,
// changed evidence revises only untouched inferences, owner corrections survive, and evidence that
// arrives late queues its day at any age.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import { type BlockSnapshot, deleteBlock, editBlock, recategorizeBlock, splitBlock, uncommitBlock, undoBlockChange } from "../../src/server/attribution/blocks.js";
import { type Evidence, type EvidenceInput, type SliceInput, excludeTime, pendingDays, reconstructDay, releaseExclusion } from "../../src/server/attribution/reconstruct.js";
import { ingest } from "../../src/server/device.js";
import { env } from "../../src/server/env.js";
import { BadInput, Refused } from "../../src/server/errors.js";
import { blockSnapshotSchema } from "../../src/server/functions/today.js";
import { syncCalendars } from "../../src/server/google/calendarSync.js";
import { GCalendar, GEvent } from "../../src/server/google/client.js";
import { createIntent, deleteIntent } from "../../src/server/intents.js";
import { recordObservation } from "../../src/server/observations.js";
import { addPlace } from "../../src/server/places.js";
import { getToday } from "../../src/server/today.js";
import { uuidv7 } from "../../src/shared/ids.js";
import { type Ymd, addDays, localDayBounds, localTimeOnDay, localYmd } from "../../src/shared/localTime.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
const tz = env.LOR_TZ;
const today = localYmd(tz, new Date());
const D = addDays(today, -2);
const on = (date: Ymd, hm: string) => localTimeOnDay(tz, date, hm);
let n = 0;
const msg = (date: Ymd, hm: string): Evidence => ({ kind: "t3_message", thread: "t3-lor", message: `m${++n}`, at: on(date, hm).toISOString() });
const msgs = (date: Ymd, ...hms: string[]) => hms.map((h) => msg(date, h));
const slice = (date: Ymd, from: string, to: string, intentId: string, evidence: EvidenceInput[], reason = "Sumeet wrote in the life-on-rails threads"): SliceInput => ({
  t_start: on(date, from), t_end: on(date, to), intent_id: intentId, source: "T3 messages", reason, evidence,
});

const fix = (when: Date) => ({
  id: uuidv7(), t_start: when.toISOString(), t_end: null, device: "pixel", source: "android", app: null,
  calendar_id: null, title: null, url: null, payload: { kind: "location", lat: 35.8553, lon: -78.8752, accuracy_m: 12 }, intent_hint: null,
});
const app = (from: Date, to: Date, id = uuidv7()) => ({
  id, t_start: from.toISOString(), t_end: to.toISOString(), device: "pixel", source: "android", app: "pkg.reader",
  calendar_id: null, title: "Reader", url: null, payload: { kind: "app" }, intent_hint: null,
});

/** A timer the owner ran and stopped: a manual block, committed by the owner. */
async function timer(from: Date, to: Date, intentId: string): Promise<string> {
  const id = uuidv7();
  await sql`INSERT INTO time_block (id, t_start, t_end, origin) VALUES (${id}, ${from}, ${to}, 'manual')`;
  await recategorizeBlock(sql, id, intentId, ui);
  return id;
}

const rev = async (date: Ymd) => (await getToday(sql, date)).reconstruction.revision;
const run = async (date: Ymd, slices: SliceInput[]) => reconstructDay(sql, { date, base: await rev(date), slices, thread: "nightly-1" });

/** Every committed block on a day: what counts. */
async function counted(date: Ymd) {
  const { start, end } = localDayBounds(tz, date);
  return sql<{ id: string; origin: string; t_start: Date; t_end: Date; intent: string; via: string; commitment_id: string }[]>`
    SELECT b.id, b.origin, b.t_start, b.t_end, i.title AS intent, c.via, c.id AS commitment_id
    FROM time_block b JOIN commitment c ON c.id = b.commitment_id JOIN intent i ON i.id = c.intent_id
    WHERE b.t_start < ${end} AND b.t_end > ${start} ORDER BY b.t_start`;
}
const lines = async (date: Ymd) =>
  (await counted(date)).map((b) => `${b.origin} ${localHm(b.t_start)}-${localHm(b.t_end)} ${b.intent} ${b.via}`);
const localHm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/** No two blocks share a second, anywhere. */
async function noOverlap() {
  const clash = await sql`
    SELECT a.id, b.id FROM time_block a JOIN time_block b ON a.id < b.id
    AND a.t_start < coalesce(b.t_end, 'infinity') AND b.t_start < coalesce(a.t_end, 'infinity')`;
  expect(clash).toEqual([]);
}

async function project(title = "Life on Rails") {
  return createIntent(sql, { type: "project", title }, ui);
}

// ---- the agent's own interface: the real cli/lor.mjs, answered by the API ----

const dir = mkdtempSync(path.join(tmpdir(), "lor-reconstruct-"));
const envFile = path.join(dir, "env");
const capture = path.join(dir, "capture.mjs");
writeFileSync(envFile, "LOR_AGENT_TOKEN=unused\n");
writeFileSync(capture, 'globalThis.fetch = async (url, init) => { process.stderr.write(`CALL ${JSON.stringify({ url, method: init?.method ?? "GET", body: init?.body ?? null })}\\n`); return new Response("{}"); };\n');

async function lor(args: string[], input = ""): Promise<{ status: number; json: Record<string, unknown> }> {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("LOR_") && k !== "T3CODE_THREAD_ID"));
  const r = spawnSync(process.execPath, ["--import", capture, path.resolve("cli/lor.mjs"), ...args], {
    encoding: "utf8", input, env: { ...clean, LOR_ENV_FILE: envFile, LOR_PORT: "3857", T3CODE_THREAD_ID: "nightly-thread" },
  });
  const line = r.stderr.split("\n").find((l) => l.startsWith("CALL "));
  if (!line) throw new Error(`lor ${args.join(" ")} made no request (exit ${r.status}): ${r.stderr}`);
  const call = JSON.parse(line.slice(5)) as { url: string; method: string; body: string | null };
  const res = await handleApi(new Request(call.url.replace(":3857", ":3847"), {
    method: call.method,
    headers: { authorization: "Bearer test-agent-token-000", ...(call.body ? { "content-type": "application/json" } : {}) },
    body: call.body ?? undefined,
  }));
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

dbDescribe("reconstructing a day", () => {
  it("through lor: a supported slice inside a place block and one in empty time count; the timer keeps its ten minutes; unknown time stays uncounted", async () => {
    const lorProject = await project();
    const reading = await createIntent(sql, { type: "goal", title: "Reading" }, ui);
    await addPlace(sql, { name: "Home", lat: 35.8553, lon: -78.8752 });
    await ingest({ device: "pixel", observations: [0, 10, 20, 30, 40, 50, 60].map((m) => fix(new Date(on(D, "09:00").getTime() + m * 60_000))) });
    const timerId = await timer(on(D, "09:25"), on(D, "09:35"), reading.id);
    const before = await getToday(sql, D);
    expect(before.actual.some((b) => b.origin === "place" && !b.committed)).toBe(true);

    const day = await lor(["day", D, "--md"]);
    expect(day.status).toBe(200);
    const revision = /Revision: (\w+)/.exec(String(day.json.markdown))![1]!;
    const slices = [
      // Inside the place block, around the timer: the timer is protected.
      { ...slice(D, "09:10", "09:20", lorProject.id, msgs(D, "09:10", "09:15", "09:20")) },
      { ...slice(D, "09:20", "09:30", lorProject.id, msgs(D, "09:20", "09:30")), reason: "tries to cover the timer" },
      // Empty time, after the place block.
      { ...slice(D, "10:10", "10:20", lorProject.id, msgs(D, "10:10", "10:20")) },
      // A 30-minute silence: unsupported, stays unknown.
      { ...slice(D, "10:20", "10:50", lorProject.id, msgs(D, "10:20", "10:50")), reason: "a gap too long to bridge" },
    ].map((s) => ({ ...s, t_start: s.t_start.toISOString(), t_end: s.t_end.toISOString() }));
    const wrote = await lor(["reconstruct", D, "--base", revision], JSON.stringify(slices));
    expect(wrote.status).toBe(200);
    expect(wrote.json).toMatchObject({ added: 3, withdrawn: 0, kept: 0, inferred_s: 1500 });
    expect(wrote.json.protected).toEqual([{ slice: 1, t_start: on(D, "09:25").toISOString(), t_end: on(D, "09:30").toISOString() }]);
    expect(wrote.json.unsupported).toEqual([{ slice: 3, t_start: on(D, "10:20").toISOString(), t_end: on(D, "10:50").toISOString() }]);

    expect(await lines(D)).toEqual([
      "inferred 09:10-09:20 Life on Rails agent",
      "inferred 09:20-09:25 Life on Rails agent",
      "manual 09:25-09:35 Reading ui",
      "inferred 10:10-10:20 Life on Rails agent",
    ]);
    // The timer is exactly as it was.
    expect((await counted(D)).find((b) => b.id === timerId)).toMatchObject({ via: "ui", t_start: on(D, "09:25"), t_end: on(D, "09:35") });
    await noOverlap();

    const read = await lor(["day", D, "--md"]);
    const md = String(read.json.markdown);
    expect(md).toContain("09:10:00–09:20:00, inferred from T3 messages: Sumeet wrote in the life-on-rails threads");
    expect(md).toContain("10:10:00–10:20:00, inferred from T3 messages");
    expect(md).toMatch(/- Life on Rails: 0h 25m/);
    expect(md).toMatch(/- Reading: 0h 10m/);
    // What remains of the place block is shown, and counts for nothing.
    expect(md).toMatch(/\[place\] unlabelled — At Home \(not counted/);
    expect(md).not.toContain(`Revision: ${revision}\n`);

    const pending = await lor(["reconstruct", "pending"]);
    expect((pending.json.routine as { date: string }[]).map((r) => r.date)).toEqual([1, 2, 3, 4, 5, 6, 7].map((i) => addDays(today, -i)));
  });

  it("a repeat run with the same evidence changes nothing; changed evidence revises and withdraws only untouched inferences", async () => {
    const a = await project("A");
    const b = await project("B");
    const first = [slice(D, "09:10", "09:20", a.id, msgs(D, "09:10", "09:20")), slice(D, "10:10", "10:20", a.id, msgs(D, "10:10", "10:20"))];
    await run(D, first);
    const once = await counted(D);
    const r1 = await rev(D);

    const again = await run(D, first);
    expect(again).toMatchObject({ added: 0, withdrawn: 0, kept: 2 });
    expect(await counted(D)).toEqual(once);
    expect(await rev(D)).toBe(r1);

    // Partial reassignment: half of the first slice was B.
    const revised = await run(D, [
      slice(D, "09:10", "09:15", a.id, msgs(D, "09:10", "09:15")),
      slice(D, "09:15", "09:20", b.id, msgs(D, "09:15", "09:20")),
      first[1]!,
    ]);
    expect(revised).toMatchObject({ added: 2, withdrawn: 1, kept: 1 });
    expect(await lines(D)).toEqual(["inferred 09:10-09:15 A agent", "inferred 09:15-09:20 B agent", "inferred 10:10-10:20 A agent"]);
    // The untouched 10:10 block kept its identity.
    expect((await counted(D)).find((x) => localHm(x.t_start) === "10:10")!.commitment_id).toBe(once[1]!.commitment_id);

    // Withdrawal: the evidence no longer supports anything.
    expect(await run(D, [])).toMatchObject({ added: 0, withdrawn: 3, kept: 0, inferred_s: 0 });
    expect(await counted(D)).toEqual([]);
    expect(await sql`SELECT 1 FROM time_inference`).toHaveLength(0);
  });

  it("the same replay after owner corrections leaves every correction alone", async () => {
    const a = await project("A");
    const leisure = await createIntent(sql, { type: "goal", title: "Leisure" }, ui);
    const slices = [
      slice(D, "09:00", "09:30", a.id, msgs(D, "09:00", "09:10", "09:20", "09:30")),
      slice(D, "11:00", "11:30", a.id, msgs(D, "11:00", "11:10", "11:20", "11:30")),
      slice(D, "13:00", "13:30", a.id, msgs(D, "13:00", "13:10", "13:20", "13:30")),
      slice(D, "15:00", "15:30", a.id, msgs(D, "15:00", "15:10", "15:20", "15:30")),
    ];
    await run(D, slices);
    const blocks = await counted(D);
    const id = (hm: string) => blocks.find((b) => localHm(b.t_start) === hm)!.id;

    await recategorizeBlock(sql, id("09:00"), leisure.id, ui); // relabelled
    await uncommitBlock(sql, id("11:00")); // "don't count it"
    await editBlock(sql, id("13:00"), { tEnd: on(D, "13:20") }); // trimmed
    const undo = await deleteBlock(sql, id("15:00")); // deleted...
    await undoBlockChange(sql, undo); // ...and put back

    const day = await getToday(sql, D);
    expect(day.reconstruction.exclusions.map((x) => [localHm(new Date(x.t_start)), localHm(new Date(x.t_end))])).toEqual([["11:00", "11:30"], ["13:20", "13:30"]]);
    expect(day.actual.find((b) => b.id === id("09:00"))!.inference).toMatchObject({ owned: false, source: "T3 messages" });
    expect(day.actual.find((b) => b.id === id("15:00"))!.inference).toMatchObject({ owned: true });

    const replay = await run(D, slices);
    expect(replay).toMatchObject({ added: 0, withdrawn: 0, kept: 1 });
    expect(await lines(D)).toEqual([
      "inferred 09:00-09:30 Leisure ui",
      "inferred 13:00-13:20 A agent",
      "inferred 15:00-15:30 A agent",
    ]);
    // The trimmed block is the owner's now: a replay that drops it does not take it back.
    expect(await run(D, [])).toMatchObject({ withdrawn: 1 });
    expect(await lines(D)).toEqual(["inferred 09:00-09:30 Leisure ui", "inferred 13:00-13:20 A agent"]);
    await noOverlap();
  });

  it("refuses a stale read, and writes nothing over a running or paused timer", async () => {
    const a = await project("A");
    const base = await rev(D);
    await timer(on(D, "08:00"), on(D, "08:30"), a.id); // the owner labels something in between
    await expect(reconstructDay(sql, { date: D, base, slices: [slice(D, "09:00", "09:10", a.id, msgs(D, "09:00", "09:10"))], thread: "t" })).rejects.toThrow(Refused);
    expect(await sql`SELECT 1 FROM time_inference`).toHaveLength(0);

    // A timer still running since late on D: from its start on, the day is the owner's.
    const open = uuidv7();
    await sql`INSERT INTO time_block (id, t_start, origin, intent_id) VALUES (${open}, ${on(D, "23:30")}, 'manual', ${a.id})`;
    const r = await run(D, [slice(D, "23:00", "23:59", a.id, msgs(D, "23:00", "23:10", "23:20", "23:30", "23:40", "23:50", "23:59"))]);
    expect(r.inferred_s).toBe(1800);
    await sql`UPDATE time_block SET paused_at = ${on(D, "23:45")} WHERE id = ${open}`;
    expect((await run(D, [slice(D, "23:00", "23:59", a.id, msgs(D, "23:00", "23:10", "23:20", "23:30", "23:40", "23:50", "23:59"))])).kept).toBe(1);
    expect((await sql<{ t_end: Date | null }[]>`SELECT t_end FROM time_block WHERE id = ${open}`)[0]!.t_end).toBeNull();
    await noOverlap();
  });

  it("keeps to the local day: midnight, a 25-hour day, today, and conflicting slices", async () => {
    const a = await project("A");
    const b = await project("B");
    await expect(run(D, [{ ...slice(D, "23:50", "23:59", a.id, msgs(D, "23:50", "23:59")), t_end: on(addDays(D, 1), "00:10") }])).rejects.toThrow(BadInput);
    await expect(run(today, [])).rejects.toThrow(BadInput);

    // 2026-11-01 in Los Angeles has 25 hours: 00:30 to 02:30 local is three real hours.
    const dst: Ymd = "2026-11-01";
    const start = on(dst, "00:30").getTime();
    const every10 = Array.from({ length: 19 }, (_, i) => ({ kind: "t3_message" as const, thread: "t", message: `d${i}`, at: new Date(start + i * 600_000).toISOString() }));
    const r = await run(dst, [{ t_start: new Date(start), t_end: new Date(start + 3 * 3_600_000), intent_id: a.id, source: "T3 messages", reason: "late night", evidence: every10 }]);
    expect(r.inferred_s).toBe(3 * 3600);
    // The last hour of that day ends at its own midnight, 25 hours after the first.
    const { start: s0, end: e0 } = localDayBounds(tz, dst);
    expect(e0.getTime() - s0.getTime()).toBe(25 * 3_600_000);

    // Two labels for the same ten minutes: that ten minutes stays unknown.
    const c = await run(D, [slice(D, "09:00", "09:30", a.id, msgs(D, "09:00", "09:10", "09:20", "09:30")), slice(D, "09:20", "09:40", b.id, msgs(D, "09:20", "09:30", "09:40"))]);
    expect(c.conflicts).toEqual([{ t_start: on(D, "09:20").toISOString(), t_end: on(D, "09:30").toISOString() }]);
    expect(await lines(D)).toEqual(["inferred 09:00-09:20 A agent", "inferred 09:30-09:40 B agent"]);
  });

  it("takes only the owner's own doing as evidence, and late fill never overlaps what was inferred", async () => {
    const a = await project("A");
    const logged = await lor(["log", "worked on A"]);
    const logId = String(logged.json.id);
    await expect(run(D, [slice(D, "09:00", "09:10", a.id, [{ kind: "observation", id: logId }])])).rejects.toThrow(BadInput);
    const incoming = uuidv7();
    await sql`INSERT INTO observation (id, t_start, t_end, device, source, payload) VALUES (${incoming}, ${on(D, "09:00")}, ${on(D, "09:00")}, 'pixel', 'android',
      ${sql.json({ kind: "sms", direction: "in", phone: "+14155550100", text: "hi" })})`;
    expect((await sql<{ author: string | null }[]>`SELECT author FROM observation WHERE id = ${incoming}`)[0]!.author).toBe("phone:+14155550100");
    await expect(run(D, [slice(D, "09:00", "09:10", a.id, [{ kind: "observation", id: incoming }])])).rejects.toThrow(BadInput);

    // An app session is interval evidence: it supports exactly its own span.
    const session = app(on(D, "14:00"), on(D, "14:40"));
    await ingest({ device: "pixel", observations: [session] });
    const r = await run(D, [slice(D, "14:00", "15:00", a.id, [{ kind: "observation", id: session.id }])]);
    expect(r.inferred_s).toBe(40 * 60);
    // A phone block or a calendar block from the day read can be cited as it stands; it is kept as what it was filled from.
    await ingest({ device: "pixel", observations: [app(on(D, "16:00"), on(D, "16:20"))] });
    await sql`INSERT INTO google_sync_state (calendar_id, summary) VALUES ('cal', 'cal') ON CONFLICT DO NOTHING`;
    await sql`INSERT INTO google_event ${sql({ calendar_id: "cal", event_id: "review", title: "Design review", t_start: on(D, "17:00"), t_end: on(D, "17:30") })}`;
    await run(D, []); // any block write re-syncs fill: the event's block appears
    const fill = (await getToday(sql, D)).actual;
    const phone = fill.find((b) => b.origin === "auto_activity" && localHm(new Date(b.t_start)) === "16:00")!;
    const meeting = fill.find((b) => b.origin === "calendar")!;
    const cited = await run(D, [
      slice(D, "14:00", "14:40", a.id, [{ kind: "observation", id: session.id }]),
      slice(D, "16:00", "16:30", a.id, [{ kind: "block", id: phone.id }]),
      slice(D, "17:00", "17:30", a.id, [{ kind: "block", id: meeting.id }]),
    ]);
    expect(cited.inferred_s).toBe((40 + 20 + 30) * 60);
    const inferred = (await getToday(sql, D)).actual.filter((b) => b.inference);
    expect(inferred.map((b) => b.inference!.evidence[0]!.kind)).toEqual(["observation", "observation", "calendar_event"]);
    // The next run cites what the day read now shows for those blocks, and nothing changes.
    expect(await run(D, inferred.map((b) => ({ t_start: new Date(b.t_start), t_end: new Date(b.t_end!), intent_id: a.id, source: "T3 messages", reason: "Sumeet wrote in the life-on-rails threads", evidence: b.inference!.evidence })))).toMatchObject({ kept: 3, added: 0, withdrawn: 0 });
    await expect(run(D, [slice(D, "14:00", "14:10", a.id, [{ kind: "block", id: inferred[0]!.id }])])).rejects.toThrow(BadInput);
    await run(D, [slice(D, "14:00", "14:40", a.id, [{ kind: "observation", id: session.id }])]);
    // Phone use that arrives later over the same time is fill: it yields.
    await ingest({ device: "pixel", observations: [app(on(D, "13:50"), on(D, "14:30"))] });
    expect(await lines(D)).toEqual(["inferred 14:00-14:40 A agent"]);
    await noOverlap();
  });

  it("queues changed evidence for its day at any age, and works the queue off in bounded runs without losing a change", async () => {
    const a = await project("A");
    const day8 = addDays(today, -8);
    const session = app(on(day8, "10:00"), on(day8, "10:30"));
    await ingest({ device: "pixel", observations: [session] });
    let p = await pendingDays(sql);
    expect(p.routine.map((r) => r.date)).not.toContain(day8);
    expect(p.routine).toHaveLength(7);
    expect(p.older).toEqual([{ date: day8, queued_at: expect.any(String) }]);

    // The run reads the day, then the phone extends the same session before the run writes: refused, read again.
    const base = await rev(day8);
    await ingest({ device: "pixel", observations: [{ ...session, t_end: on(day8, "10:45").toISOString() }] });
    await expect(reconstructDay(sql, { date: day8, base, slices: [], thread: "t" })).rejects.toThrow(Refused);
    expect((await pendingDays(sql)).older.map((o) => o.date)).toEqual([day8]);
    const r = await run(day8, [slice(day8, "10:00", "10:45", a.id, [{ kind: "observation", id: session.id }])]);
    expect(r.inferred_s).toBe(45 * 60);
    expect((await pendingDays(sql)).older).toEqual([]);

    // The same upload again changes nothing and queues nothing; an extension queues the day again.
    await ingest({ device: "pixel", observations: [{ ...session, t_end: on(day8, "10:45").toISOString() }] });
    expect((await pendingDays(sql)).older).toEqual([]);
    await ingest({ device: "pixel", observations: [{ ...session, t_end: on(day8, "10:50").toISOString() }] });
    expect((await pendingDays(sql)).older.map((o) => o.date)).toEqual([day8]);

    // Ten more old days: seven a run, oldest first. A run that fails leaves its day queued.
    for (let i = 20; i < 30; i++) await ingest({ device: "pixel", observations: [app(on(addDays(today, -i), "12:00"), on(addDays(today, -i), "12:10"))] });
    p = await pendingDays(sql);
    expect(p.older.map((o) => o.date)).toEqual([29, 28, 27, 26, 25, 24, 23].map((i) => addDays(today, -i)));
    expect(p.older_remaining).toBe(4);
    await expect(run(addDays(today, -29), [slice(addDays(today, -29), "12:00", "12:10", uuidv7(), msgs(addDays(today, -29), "12:00", "12:10"))])).rejects.toThrow();
    for (const o of p.older.slice(1)) await run(o.date, []);
    p = await pendingDays(sql);
    expect(p.older.map((o) => o.date)).toEqual([addDays(today, -29), addDays(today, -22), addDays(today, -21), addDays(today, -20), day8]);
    expect(p.older_remaining).toBe(0);
  });

  it("an exclusion cuts back an untouched inference at once, and releasing it queues the day", async () => {
    const a = await project("A");
    await run(D, [slice(D, "09:00", "09:30", a.id, msgs(D, "09:00", "09:10", "09:20", "09:30"))]);
    const x = await lor(["time", "exclude", on(D, "09:00").toISOString(), on(D, "09:10").toISOString(), "--note", "that was lunch"]);
    expect(x.status).toBe(200);
    expect(await lines(D)).toEqual(["inferred 09:10-09:30 A agent"]);
    expect(await run(D, [slice(D, "09:00", "09:30", a.id, msgs(D, "09:00", "09:10", "09:20", "09:30"))])).toMatchObject({ kept: 1, added: 0 });
    expect(String((await lor(["day", D, "--md"])).json.markdown)).toMatch(/Left unknown: 09:00:00–09:10:00 \(that was lunch\)/);

    const released = await lor(["time", "release", String(x.json.id)]);
    expect(released.status).toBe(200);
    expect((await pendingDays(sql)).routine.find((r) => r.date === D)!.queued_at).not.toBeNull();
    expect(await run(D, [slice(D, "09:00", "09:30", a.id, msgs(D, "09:00", "09:10", "09:20", "09:30"))])).toMatchObject({ added: 1, withdrawn: 1 });
    expect(await lines(D)).toEqual(["inferred 09:00-09:30 A agent"]);
    expect((await pendingDays(sql)).routine.find((r) => r.date === D)!.queued_at).toBeNull();
    // excludeTime refuses a backwards span.
    await expect(excludeTime(sql, { tStart: on(D, "10:00"), tEnd: on(D, "09:00") }, ui)).rejects.toThrow(BadInput);
    await expect(releaseExclusion(sql, uuidv7())).rejects.toThrow();
  });

  it("a day queued again after a run gets a new revision, so a run that read the old one cannot clear it", async () => {
    const day8 = addDays(today, -8);
    await ingest({ device: "pixel", observations: [app(on(day8, "10:00"), on(day8, "10:30"))] });
    const old = await rev(day8);
    await reconstructDay(sql, { date: day8, base: old, slices: [], thread: "first" });
    expect((await pendingDays(sql)).older).toEqual([]);
    await ingest({ device: "pixel", observations: [app(on(day8, "14:00"), on(day8, "14:30"))] });
    expect(await rev(day8)).not.toBe(old);
    await expect(reconstructDay(sql, { date: day8, base: old, slices: [], thread: "stale" })).rejects.toThrow(Refused);
    expect((await pendingDays(sql)).older.map((o) => o.date)).toEqual([day8]);
  });

  it("every writer of admitted evidence queues its days: messages the owner sent, and calendar events that change or go", async () => {
    const day9 = addDays(today, -9);
    const day10 = addDays(today, -10);
    const older = async () => (await pendingDays(sql)).older.map((o) => o.date);
    // A WhatsApp message he sent nine days ago, as the importer records it; one he received, and the agent's own log, queue nothing.
    const sent = { tStart: on(day9, "20:00"), tEnd: on(day9, "20:00"), device: "pixel", source: "android" as const, payload: { kind: "whatsapp", direction: "out", phone: "+14155550100", text: "on my way" } };
    await recordObservation(sql, { ...sent, payload: { ...sent.payload, direction: "in" }, tStart: on(day10, "08:00"), tEnd: on(day10, "08:00") });
    await recordObservation(sql, { tStart: on(day10, "09:00"), tEnd: on(day10, "09:00"), device: "buildbot", source: "agent", title: "did a thing" });
    expect(await older()).toEqual([]);
    await recordObservation(sql, sent);
    expect(await older()).toEqual([day9]);
    await sql`DELETE FROM reconstruct_queue`;

    // An event from ten days ago moves to yesterday: both days' evidence changed.
    const yesterday = addDays(today, -1);
    await sql`INSERT INTO google_sync_state (calendar_id, summary) VALUES ('owner@example.com', 'me') ON CONFLICT DO NOTHING`;
    await sql`INSERT INTO google_event ${sql({ calendar_id: "owner@example.com", event_id: "e1", title: "Review", t_start: on(day10, "10:00"), t_end: on(day10, "11:00") })}`;
    const port = (events: Record<string, unknown>[]) => ({
      listCalendars: async () => [GCalendar.parse({ id: "owner@example.com", summary: "me", primary: true, selected: true, accessRole: "owner" })],
      listEvents: async () => events.map((e) => GEvent.parse(e)),
    });
    const moved = { id: "e1", summary: "Review", start: { dateTime: on(yesterday, "10:00").toISOString() }, end: { dateTime: on(yesterday, "11:00").toISOString() } };
    await syncCalendars(sql, port([moved]), new Date());
    expect(await older()).toEqual([day10]);
    expect((await pendingDays(sql)).routine.find((r) => r.date === yesterday)!.queued_at).not.toBeNull();
    await sql`DELETE FROM reconstruct_queue`;
    // The same poll again changes nothing; the event gone from the calendar queues its day.
    await syncCalendars(sql, port([moved]), new Date());
    expect(await sql`SELECT day FROM reconstruct_queue`).toEqual([]);
    await syncCalendars(sql, port([]), new Date());
    expect((await sql<{ day: string }[]>`SELECT day FROM reconstruct_queue`).map((r) => r.day)).toEqual([yesterday]);
  });

  it("an archived project keeps its inferred time on replay but gets no new time, while the rest of the day is revised", async () => {
    const done = await project("Finished");
    const live = await project("Live");
    const slices = [slice(D, "09:00", "09:10", done.id, msgs(D, "09:00", "09:10")), slice(D, "10:00", "10:10", live.id, msgs(D, "10:00", "10:10"))];
    await run(D, slices);
    // It has history, so deleting it archives it.
    expect(await deleteIntent(sql, done.id)).toEqual({ removed: "archived" });
    const r = await run(D, [slices[0]!, slice(D, "10:00", "10:20", live.id, msgs(D, "10:00", "10:10", "10:20")), slice(D, "11:00", "11:10", done.id, msgs(D, "11:00", "11:10"))]);
    expect(r).toMatchObject({ kept: 1, added: 1, withdrawn: 1, archived: [{ slice: 2, t_start: on(D, "11:00").toISOString(), t_end: on(D, "11:10").toISOString() }] });
    expect(await lines(D)).toEqual(["inferred 09:00-09:10 Finished agent", "inferred 10:00-10:20 Live agent"]);
  });

  it("an archived project's time survives being regrouped or extended; only the seconds it never had are refused", async () => {
    const done = await project("Finished");
    const live = await project("Live");
    await run(D, [slice(D, "09:00", "09:10", done.id, msgs(D, "09:00", "09:05", "09:10")), slice(D, "10:00", "10:10", live.id, msgs(D, "10:00", "10:10"))]);
    await deleteIntent(sql, done.id);

    // Regrouped into two halves, while another project's evidence changes on the same day.
    const regrouped = await run(D, [
      slice(D, "09:00", "09:05", done.id, msgs(D, "09:00", "09:05")),
      slice(D, "09:05", "09:10", done.id, msgs(D, "09:05", "09:10")),
      slice(D, "10:00", "10:20", live.id, msgs(D, "10:00", "10:10", "10:20")),
    ]);
    expect(regrouped.archived).toEqual([]);
    expect(await lines(D)).toEqual(["inferred 09:00-09:05 Finished agent", "inferred 09:05-09:10 Finished agent", "inferred 10:00-10:20 Live agent"]);

    // Extended to 09:20: the ten minutes it had stay, the ten new ones are refused.
    const extended = await run(D, [slice(D, "09:00", "09:20", done.id, msgs(D, "09:00", "09:05", "09:10", "09:20")), slice(D, "10:00", "10:20", live.id, msgs(D, "10:00", "10:10", "10:20"))]);
    expect(extended.archived).toEqual([{ slice: 0, t_start: on(D, "09:10").toISOString(), t_end: on(D, "09:20").toISOString() }]);
    expect(await lines(D)).toEqual(["inferred 09:00-09:10 Finished agent", "inferred 10:00-10:20 Live agent"]);

    // Evidence that now supports only part of it withdraws the rest, as for any project.
    await run(D, [slice(D, "09:00", "09:05", done.id, msgs(D, "09:00", "09:05")), slice(D, "10:00", "10:20", live.id, msgs(D, "10:00", "10:10", "10:20"))]);
    expect(await lines(D)).toEqual(["inferred 09:00-09:05 Finished agent", "inferred 10:00-10:20 Live agent"]);
  });

  it("an unchanged replay rewrites nothing, not even the inference rows", async () => {
    const a = await project("A");
    const session = app(on(D, "14:00"), on(D, "14:40"));
    await ingest({ device: "pixel", observations: [session] });
    const s = [slice(D, "09:00", "09:10", a.id, msgs(D, "09:00", "09:10")), slice(D, "14:00", "14:40", a.id, [{ kind: "observation", id: session.id }])];
    await run(D, s);
    const snapshot = async () => ({
      inference: await sql`SELECT * FROM time_inference ORDER BY block_id`,
      blocks: await sql`SELECT * FROM time_block ORDER BY id`,
      links: await sql`SELECT * FROM time_block_observation ORDER BY block_id, observation_id`,
    });
    const before = await snapshot();
    await reconstructDay(sql, { date: D, base: await rev(D), slices: s, thread: "another-night" });
    expect(await snapshot()).toEqual(before);
  });

  it("splitting an inferred block keeps the explanation on both halves, and both are the owner's", async () => {
    const a = await project("A");
    const s = [slice(D, "09:00", "09:10", a.id, msgs(D, "09:00", "09:05", "09:10"))];
    await run(D, s);
    const [whole] = await counted(D);
    const { rightId } = await splitBlock(sql, whole!.id, on(D, "09:05"));
    let day = await getToday(sql, D);
    for (const id of [whole!.id, rightId]) {
      expect(day.actual.find((b) => b.id === id)!.inference).toMatchObject({ source: "T3 messages", owned: false, t_start: on(D, "09:00").toISOString(), t_end: on(D, "09:10").toISOString() });
    }
    expect(await run(D, [])).toMatchObject({ withdrawn: 0 });
    expect(await run(D, s)).toMatchObject({ added: 0, withdrawn: 0, kept: 0 });
    expect(await lines(D)).toEqual(["inferred 09:00-09:05 A agent", "inferred 09:05-09:10 A agent"]);

    // Deleted and put back through the dashboard's own Undo boundary: the explanation and the time come back, the exclusion goes.
    const undo = await deleteBlock(sql, rightId);
    expect((await getToday(sql, D)).reconstruction.exclusions).toHaveLength(1);
    const sent = blockSnapshotSchema.parse(JSON.parse(JSON.stringify(undo))) as BlockSnapshot;
    expect(sent.exclusions).toEqual(undo.exclusions);
    await undoBlockChange(sql, sent);
    day = await getToday(sql, D);
    expect(day.reconstruction.exclusions).toEqual([]);
    expect(day.actual.find((b) => b.id === rightId)!.inference).toMatchObject({ source: "T3 messages", owned: false });
  });

  it("an untouched inference deleted and restored through the dashboard's Undo is reconstruction's again", async () => {
    const a = await project("A");
    await run(D, [slice(D, "09:00", "09:10", a.id, msgs(D, "09:00", "09:10"))]);
    const [b] = await counted(D);
    const undo = await deleteBlock(sql, b!.id);
    await undoBlockChange(sql, blockSnapshotSchema.parse(JSON.parse(JSON.stringify(undo))) as BlockSnapshot);
    const day = await getToday(sql, D);
    expect(day.reconstruction.exclusions).toEqual([]);
    expect(day.actual.find((x) => x.id === b!.id)!.inference).toMatchObject({ owned: true });
    expect(await run(D, [])).toMatchObject({ withdrawn: 1 });
  });
});
