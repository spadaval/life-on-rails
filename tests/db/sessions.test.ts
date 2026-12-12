// Reading and correcting reconstructed time in Time (lor-1jxb): the nightly's pieces of one stretch read as
// one session without counting the minutes between them; the owner relabels or excludes the whole session
// and can undo it; the next run respects the correction; an undo that would overwrite later work is refused.
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import {
  type BlockSnapshot, editBlock, recategorizeBlock, recategorizeBlocks, uncommitBlocks, undoBlockChanges,
} from "../../src/server/attribution/blocks.js";
import { type Evidence, type SliceInput, excludeTime, reconstructDay, releaseExclusion } from "../../src/server/attribution/reconstruct.js";
import { env } from "../../src/server/env.js";
import { Refused } from "../../src/server/errors.js";
import { blockSnapshotSchema } from "../../src/server/functions/today.js";
import { createIntent } from "../../src/server/intents.js";
import { recordObservation } from "../../src/server/observations.js";
import { getToday, renderToday } from "../../src/server/today.js";
import { uuidv7 } from "../../src/shared/ids.js";
import { type Ymd, addDays, localDayBounds, localTimeOnDay, localYmd } from "../../src/shared/localTime.js";
import { z } from "zod";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
const tz = env.LOR_TZ;
const D = addDays(localYmd(tz, new Date()), -2);
const on = (hm: string) => localTimeOnDay(tz, D, hm);
let n = 0;
const msgs = (...hms: string[]): Evidence[] => hms.map((h) => ({ kind: "t3_message", thread: "t3-lor", message: `m${++n}`, at: on(h).toISOString() }));
const slice = (from: string, to: string, intentId: string, evidence: Evidence[]): SliceInput => ({
  t_start: on(from), t_end: on(to), intent_id: intentId, source: "T3 messages", reason: "Sumeet wrote in the life-on-rails threads", evidence,
});
const run = async (slices: SliceInput[]) =>
  reconstructDay(sql, { date: D, base: (await getToday(sql, D)).reconstruction.revision, slices, thread: "nightly-1" });
const hm = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));

/** What counts on the day, as "origin HH:MM-HH:MM intent via". */
async function lines(date: Ymd = D) {
  const { start, end } = localDayBounds(tz, date);
  const rows = await sql<{ origin: string; t_start: Date; t_end: Date; intent: string; via: string }[]>`
    SELECT b.origin, b.t_start, b.t_end, i.title AS intent, c.via
    FROM time_block b JOIN commitment c ON c.id = b.commitment_id JOIN intent i ON i.id = c.intent_id
    WHERE b.t_start < ${end} AND b.t_end > ${start} ORDER BY b.t_start`;
  return rows.map((b) => `${b.origin} ${hm(b.t_start)}-${hm(b.t_end)} ${b.intent} ${b.via}`);
}

/** The page holds the undo as JSON and sends it back: go through the same schema the server function uses. */
const roundTrip = (undo: BlockSnapshot[]) =>
  z.array(blockSnapshotSchema).parse(JSON.parse(JSON.stringify(undo))) as BlockSnapshot[];

/** A timer the owner ran and stopped. */
async function timer(from: string, to: string, intentId: string) {
  const id = uuidv7();
  await sql`INSERT INTO time_block (id, t_start, t_end, origin) VALUES (${id}, ${on(from)}, ${on(to)}, 'manual')`;
  await recategorizeBlock(sql, id, intentId, ui);
  return id;
}

/** A stretch of Life on Rails work cut by a Reading timer, a gap and a second stretch. */
async function stretch() {
  const lor = await createIntent(sql, { type: "project", title: "Life on Rails" }, ui);
  const reading = await createIntent(sql, { type: "goal", title: "Reading" }, ui);
  const leisure = await createIntent(sql, { type: "goal", title: "Leisure" }, ui);
  const slices = [
    slice("09:00", "09:30", lor.id, msgs("09:00", "09:10", "09:20", "09:30")),
    slice("09:40", "10:00", lor.id, msgs("09:40", "09:50", "10:00")),
  ];
  return { lor, reading, leisure, slices };
}

dbDescribe("reconstructed sessions in Time", () => {
  it("groups the pieces of one stretch without counting the minutes between them, and shows each piece's evidence and reason", async () => {
    const { lor, reading, slices } = await stretch();
    const phone = uuidv7();
    await recordObservation(sql, { id: phone, tStart: on("09:41"), tEnd: on("09:44"), device: "pixel", source: "android", app: "pkg.term", title: "Termux", payload: { kind: "app" } });
    slices[1]!.evidence.push({ kind: "observation", id: phone });
    // A Reading timer at 09:10-09:15 cuts the first stretch in two; it is protected.
    await timer("09:10", "09:15", reading.id);
    // A later stretch two hours on is a session of its own.
    await run([...slices, slice("12:00", "12:20", lor.id, msgs("12:00", "12:10", "12:20"))]);
    expect(await lines()).toEqual([
      "inferred 09:00-09:10 Life on Rails agent",
      "manual 09:10-09:15 Reading ui",
      "inferred 09:15-09:30 Life on Rails agent",
      "inferred 09:40-10:00 Life on Rails agent",
      "inferred 12:00-12:20 Life on Rails agent",
    ]);

    const day = await getToday(sql, D);
    // The timer for another label lies between 09:10 and 09:15: the first piece is a session of its own.
    expect(day.sessions.map((s) => [hm(s.t_start), hm(s.t_end), s.blocks.length, s.counted_s, s.between_s])).toEqual([
      ["09:00", "09:10", 1, 600, 0],
      ["09:15", "10:00", 2, 2100, 600],
      ["12:00", "12:20", 1, 1200, 0],
    ]);
    const [, s] = day.sessions;
    expect(s!.intent).toBe("Life on Rails");
    expect(s!.spans.map((x) => [x.kind, hm(x.t_start), hm(x.t_end), x.counts, x.owned])).toEqual([
      ["inferred", "09:15", "09:30", true, true],
      ["inferred", "09:40", "10:00", true, true],
    ]);
    expect(s!.spans[0]).toMatchObject({ source: "T3 messages", reason: "Sumeet wrote in the life-on-rails threads" });
    // Each piece lists the evidence that bears on it, not the whole slice's.
    expect(s!.spans[0]!.evidence.map((e) => hm(e.t_start))).toEqual(["09:20", "09:30"]);
    expect(s!.spans[1]!.evidence.map((e) => [e.kind, e.label])).toEqual([
      ["t3_message", "T3 message in t3-lor"],
      ["observation", "Termux on the phone"],
      ["t3_message", "T3 message in t3-lor"],
      ["t3_message", "T3 message in t3-lor"],
    ]);
    expect(s!.spans[1]!.evidence[1]!.observation_id).toBe(phone);
    expect(renderToday(day)).toMatch(/- Session 09:15–10:00 Life on Rails: 0h 35m counted in 2 pieces, 0h 10m between them not counted/);
    // The day's counted total is the pieces' seconds: grouping adds nothing.
    expect(day.breakdown.intents.find((i) => i.id === lor.id)!.seconds).toBe(600 + 2100 + 1200);
  });

  it("relabelling a session changes every piece, a rerun keeps the correction, and Undo gives it back to the nightly", async () => {
    const { leisure, slices } = await stretch();
    await run(slices);
    const s = (await getToday(sql, D)).sessions[0]!;
    expect(s.blocks).toHaveLength(2);

    const undo = await recategorizeBlocks(sql, s.blocks, leisure.id, ui);
    expect(await lines()).toEqual(["inferred 09:00-09:30 Leisure ui", "inferred 09:40-10:00 Leisure ui"]);
    const relabelled = (await getToday(sql, D)).sessions[0]!;
    expect(relabelled.intent).toBe("Leisure");
    expect(relabelled.spans.map((x) => x.owned)).toEqual([false, false]);

    // The same evidence again: the owner's label stands, and nothing is written beside it.
    expect(await run(slices)).toMatchObject({ added: 0, withdrawn: 0, kept: 0 });
    expect(await lines()).toEqual(["inferred 09:00-09:30 Leisure ui", "inferred 09:40-10:00 Leisure ui"]);

    await undoBlockChanges(sql, roundTrip(undo));
    expect(await lines()).toEqual(["inferred 09:00-09:30 Life on Rails agent", "inferred 09:40-10:00 Life on Rails agent"]);
    expect((await getToday(sql, D)).sessions[0]!.spans.map((x) => x.owned)).toEqual([true, true]);
    // The nightly's own again: a run that no longer finds the evidence takes it back.
    expect(await run(slices)).toMatchObject({ kept: 2 });
    expect(await run([])).toMatchObject({ withdrawn: 2 });
  });

  it("not counting a session leaves its time unknown on later runs, and Undo restores it exactly", async () => {
    const { slices } = await stretch();
    await run(slices);
    const s = (await getToday(sql, D)).sessions[0]!;
    const before = await lines();

    const undo = await uncommitBlocks(sql, s.blocks);
    expect(undo.map((u) => u.exclusions?.length)).toEqual([1, 1]);
    expect(await lines()).toEqual([]);
    const day = await getToday(sql, D);
    expect(day.sessions).toEqual([]);
    expect(day.reconstruction.exclusions.map((x) => [hm(x.t_start), hm(x.t_end), x.note])).toEqual([
      ["09:00", "09:30", "not counted, from Time"],
      ["09:40", "10:00", "not counted, from Time"],
    ]);
    expect(await run(slices)).toMatchObject({ added: 0 });
    expect(await lines()).toEqual([]);

    await undoBlockChanges(sql, roundTrip(undo));
    expect(await lines()).toEqual(before);
    expect((await getToday(sql, D)).reconstruction.exclusions).toEqual([]);
    expect(await run(slices)).toMatchObject({ added: 0, withdrawn: 0, kept: 2 });
  });

  it("a stale undo is refused whole and changes nothing", async () => {
    const { leisure, slices } = await stretch();
    await run(slices);
    const s = (await getToday(sql, D)).sessions[0]!;

    // A relabel, then the owner trims the second piece: undoing the relabel would overwrite the trim.
    const relabel = roundTrip(await recategorizeBlocks(sql, s.blocks, leisure.id, ui));
    await editBlock(sql, s.blocks[1]!, { tEnd: on("09:50") });
    const afterTrim = await lines();
    await expect(undoBlockChanges(sql, relabel)).rejects.toThrow(Refused);
    // All or none: the untouched first piece did not go back either.
    expect(await lines()).toEqual(afterTrim);
    expect(afterTrim).toEqual(["inferred 09:00-09:30 Leisure ui", "inferred 09:40-09:50 Leisure ui"]);
  });

  it("an undo of not counting is refused once the time is the owner's again or reconstruction has rewritten it", async () => {
    const { reading, slices } = await stretch();
    await run(slices);
    const s = (await getToday(sql, D)).sessions[0]!;

    // The owner times part of the excluded stretch: Undo would overlap it.
    const excluded = roundTrip(await uncommitBlocks(sql, s.blocks));
    await timer("09:45", "09:55", reading.id);
    await expect(undoBlockChanges(sql, excluded)).rejects.toThrow(/now covers part of that time/);
    expect(await lines()).toEqual(["manual 09:45-09:55 Reading ui"]);
    expect((await getToday(sql, D)).reconstruction.exclusions).toHaveLength(2);

    // The first exclusion released and the stretch reconstructed again: Undo would put back a second copy.
    const first = (await getToday(sql, D)).reconstruction.exclusions[0]!;
    await releaseExclusion(sql, first.id);
    await run([slices[0]!]);
    expect(await lines()).toEqual(["inferred 09:00-09:30 Life on Rails agent", "manual 09:45-09:55 Reading ui"]);
    await expect(undoBlockChanges(sql, [excluded[0]!])).rejects.toThrow(Refused);
    expect(await lines()).toEqual(["inferred 09:00-09:30 Life on Rails agent", "manual 09:45-09:55 Reading ui"]);
  });

  it("an undo of not counting is refused, changing nothing, when what is left unknown there changed since", async () => {
    const { leisure, slices } = await stretch();
    await run(slices);
    const [a, b] = (await getToday(sql, D)).sessions[0]!.blocks;
    // The owner's label first, so a restored piece would be protected from every later run.
    await recategorizeBlocks(sql, [a!, b!], leisure.id, ui);
    const excluded = roundTrip(await uncommitBlocks(sql, [a!, b!]));
    const exclusionsAfter = async () => (await getToday(sql, D)).reconstruction.exclusions.map((x) => `${hm(x.t_start)}-${hm(x.t_end)}`);

    // A later "leave it unknown" inside the second piece's time: Undo would count it again.
    const later = await excludeTime(sql, { tStart: on("09:45"), tEnd: on("09:50") }, ui);
    await expect(undoBlockChanges(sql, excluded)).rejects.toThrow(/left unknown around that time was changed/);
    // All or none: the first piece, whose time nobody touched, did not come back either.
    expect(await lines()).toEqual([]);
    expect(await exclusionsAfter()).toEqual(["09:00-09:30", "09:40-10:00", "09:45-09:50"]);
    // The first piece alone is still undoable: nothing changed around it.
    await undoBlockChanges(sql, [excluded[0]!]);
    expect(await lines()).toEqual(["inferred 09:00-09:30 Leisure ui"]);
    await releaseExclusion(sql, later.id);
  });

  it("an undo of not counting is refused after the time was reconsidered, even when the rerun wrote nothing there", async () => {
    const { slices } = await stretch();
    await run(slices);
    const s = (await getToday(sql, D)).sessions[0]!;
    const excluded = roundTrip(await uncommitBlocks(sql, s.blocks));
    const [first] = (await getToday(sql, D)).reconstruction.exclusions;
    await releaseExclusion(sql, first!.id);
    // The reconsidered run finds no support any more.
    expect(await run([])).toMatchObject({ added: 0 });
    await expect(undoBlockChanges(sql, excluded)).rejects.toThrow(Refused);
    expect(await lines()).toEqual([]);
    expect((await getToday(sql, D)).reconstruction.exclusions).toHaveLength(1);
  });

  it("relabelling or not counting a single block offers an undo too, and existing block editing is unchanged", async () => {
    const { lor, leisure } = await stretch();
    const id = await timer("08:00", "08:30", lor.id);
    const relabel = roundTrip([await recategorizeBlock(sql, id, leisure.id, ui)]);
    expect(await lines()).toEqual(["manual 08:00-08:30 Leisure ui"]);
    await undoBlockChanges(sql, relabel);
    expect(await lines()).toEqual(["manual 08:00-08:30 Life on Rails ui"]);

    const uncommit = roundTrip(await uncommitBlocks(sql, [id]));
    expect(await lines()).toEqual([]);
    await undoBlockChanges(sql, uncommit);
    expect(await lines()).toEqual(["manual 08:00-08:30 Life on Rails ui"]);
    // Uncommitting something that does not count changes nothing and offers nothing.
    await uncommitBlocks(sql, [id]);
    expect(await uncommitBlocks(sql, [id])).toEqual([]);
  });
});
