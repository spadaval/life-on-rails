// Reconstruction: the nightly agent's account of a completed local day, written as `inferred` blocks.
//
// The agent sends every slice of the day it has evidence for: bounds, a label, the evidence and a
// reason. One transaction, under the block lock, turns that into exactly the inferred blocks the day
// should have, and changes only what differs, so a repeat run with the same evidence writes nothing.
//
// - Only supported time is written. A slice counts only where its own evidence covers it: an interval
//   observation covers its interval, and points (the owner's T3 messages, a text he sent, a call)
//   cover the stretch between two of them at most 15 minutes apart. The rest is reported, not written.
// - Protected time is never written: the owner's timers and manual blocks (an open one from its start
//   on), every commitment this process did not make or that has been changed since, and the owner's
//   exclusions. Fill (calendar, phone, place) is not protected: it yields to an inferred block as it
//   yields to any commitment, and comes back if the block is withdrawn.
// - The process revises or withdraws only its own untouched blocks: an `inferred` block whose bounds,
//   label and commitment are still the ones it wrote (`time_inference`). A relabel, a trim, a split
//   or an uncommit by the owner makes it the owner's.
// - The caller passes the day's revision as it read it. Any change to protected time, exclusions or
//   the day's queued evidence since then refuses the write, so a stale run cannot overwrite a newer edit.
import { createHash } from "node:crypto";
import type { Sql, Tx } from "../../db/client.js";
import { uuidv7 } from "../../shared/ids.js";
import { type Ymd, addDays, localDayBounds, localYmd } from "../../shared/localTime.js";
import { clockNow } from "../clock.js";
import { env } from "../env.js";
import { BadInput, NotFound, Refused } from "../errors.js";
import { MAX_QUEUE_SPAN_DAYS, recordObservation } from "../observations.js";
import { fillWindow, hoursBetween } from "./blocks.js";
import { LOOKBACK_MS, lockBlocks, syncFill } from "./fill.js";
import { type Span, normalize, subtractSpans } from "./intervals.js";

/** Two points of evidence further apart than this do not support the time between them. */
export const MAX_POINT_GAP_MS = 15 * 60_000;
/** Pieces shorter than this are not worth a block. */
const MIN_PIECE_MS = 60_000;
/** The nightly reconsiders this many completed days before today on every run. */
export const ROUTINE_DAYS = 7;
/** At most this many older queued days per run, oldest first; the rest wait for the next run. */
export const OLDER_PER_RUN = 7;
const FAR_FUTURE = Date.UTC(9999, 0, 1);

/** What the agent cites. A `block` (phone, place or calendar fill) is stored as the observations or event behind it. */
export type Evidence =
  | { kind: "t3_message"; thread: string; message: string; at: string }
  | { kind: "observation"; id: string }
  | { kind: "calendar_event"; calendar_id: string; event_id: string };
export type EvidenceInput = Evidence | { kind: "block"; id: string };

export interface SliceInput {
  t_start: Date;
  t_end: Date;
  intent_id: string;
  /** Where the evidence came from, in a few words: "T3 messages in life-on-rails". */
  source: string;
  /** Why this label, in a sentence. */
  reason: string;
  evidence: EvidenceInput[];
}

// ---- pure ----

const intersect = (a: Span[], b: Span[]): Span[] => subtractSpans(a, subtractSpans(a, b));

/**
 * The time a set of evidence supports: each interval, and each run of points with no gap over
 * `MAX_POINT_GAP_MS`, from its first point to its last. A lone point supports nothing.
 */
export function supportOf(points: number[], intervals: Span[]): Span[] {
  const spans: Span[] = [...intervals];
  const sorted = [...points].sort((a, b) => a - b);
  let runStart: number | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    if (runStart === null) runStart = p;
    const next = sorted[i + 1];
    if (next === undefined || next - p > MAX_POINT_GAP_MS) {
      if (p > runStart) spans.push({ t: runStart, tEnd: p });
      runStart = null;
    }
  }
  return normalize(spans);
}

export interface PlanSlice {
  t: number;
  tEnd: number;
  intentId: string;
  support: Span[];
}

export interface Piece {
  t: number;
  tEnd: number;
  intentId: string;
  slice: number;
}

export interface Plan {
  pieces: Piece[];
  /** Parts of a slice its evidence does not cover. */
  unsupported: { slice: number; t: number; tEnd: number }[];
  /** Time two slices claim for different labels: left unknown. */
  conflicts: Span[];
  /** Supported time that is protected: the owner's, someone else's commitment, or excluded. */
  protected: { slice: number; t: number; tEnd: number }[];
}

/** Which pieces of time the slices may claim, given what each one's evidence supports and what is protected. */
export function planReconstruction(slices: PlanSlice[], protectedSpans: Span[]): Plan {
  const plan: Plan = { pieces: [], unsupported: [], conflicts: [], protected: [] };
  const supported = slices.map((s, i) => {
    const whole = [{ t: s.t, tEnd: s.tEnd }];
    for (const u of subtractSpans(whole, s.support)) plan.unsupported.push({ slice: i, ...u });
    return intersect(whole, s.support);
  });
  const conflicts: Span[] = [];
  for (let i = 0; i < slices.length; i++) {
    for (let j = i + 1; j < slices.length; j++) {
      if (slices[i]!.intentId !== slices[j]!.intentId) conflicts.push(...intersect(supported[i]!, supported[j]!));
    }
  }
  plan.conflicts = normalize(conflicts);
  const guarded = normalize(protectedSpans);
  let claimed: Span[] = [];
  supported.forEach((spans, i) => {
    const open = subtractSpans(spans, plan.conflicts);
    for (const p of intersect(open, guarded)) plan.protected.push({ slice: i, ...p });
    // A slice with the same label as an earlier one does not claim the same time twice.
    for (const p of subtractSpans(subtractSpans(open, guarded), claimed)) {
      if (p.tEnd - p.t >= MIN_PIECE_MS) plan.pieces.push({ ...p, intentId: slices[i]!.intentId, slice: i });
    }
    claimed = normalize([...claimed, ...open]);
  });
  plan.pieces.sort((a, b) => a.t - b.t);
  return plan;
}

/** JSON with object keys sorted: jsonb hands keys back in its own order, so plain JSON.stringify would see a change where there is none. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

// ---- the day's revision ----

/**
 * A fingerprint of everything reconstruction must not overrule on a local day: the owner's blocks,
 * every commitment and inferred block, the exclusions, and the day's queued evidence. Fill nobody
 * committed is not in it: it yields anyway.
 */
export async function dayRevision(tx: Tx, date: Ymd): Promise<{ revision: string; token: string | null }> {
  const { start, end } = localDayBounds(env.LOR_TZ, date);
  const blocks = await tx<Record<string, unknown>[]>`
    SELECT id, t_start, t_end, paused_at, origin, intent_id, commitment_id FROM time_block
    WHERE (origin IN ('manual', 'merged', 'inferred') OR committed) AND t_start < ${end} AND coalesce(t_end, 'infinity') > ${start}
    ORDER BY id`;
  const exclusions = await tx<Record<string, unknown>[]>`
    SELECT id, t_start, t_end FROM time_exclusion WHERE t_start < ${end} AND t_end > ${start} ORDER BY id`;
  const queued = await tx<{ token: string }[]>`SELECT token FROM reconstruct_queue WHERE day = ${date}`;
  const token = queued[0]?.token ?? null;
  const h = createHash("sha256").update(JSON.stringify({ blocks, exclusions, token })).digest("hex");
  return { revision: h.slice(0, 16), token };
}

// ---- reading what is there ----

interface OwnBlock {
  id: string;
  t_start: Date;
  t_end: Date;
  intent_id: string;
  commitment_id: string;
  source: string;
  reason: string;
  evidence: Evidence[];
}

/** SQL: an inferred block that still has exactly what reconstruction wrote. `b` is the block, `ti` its inference. */
export const UNTOUCHED_SQL = `b.origin = 'inferred' AND b.committed AND b.commitment_id = ti.commitment_id
  AND b.intent_id = ti.intent_id AND b.t_start = ti.t_start AND b.t_end = ti.t_end`;

async function ownBlocks(tx: Tx, from: Date, to: Date): Promise<OwnBlock[]> {
  return tx<OwnBlock[]>`
    SELECT b.id, b.t_start, b.t_end, b.intent_id, b.commitment_id, ti.source, ti.reason, ti.evidence
    FROM time_block b JOIN time_inference ti ON ti.block_id = b.id
    WHERE ${tx.unsafe(UNTOUCHED_SQL)} AND b.t_start < ${to} AND b.t_end > ${from}
    ORDER BY b.t_start`;
}

/** Time reconstruction may not write over in [from, to): see the head of this file. */
async function protectedSpans(tx: Tx, from: Date, to: Date): Promise<Span[]> {
  const blocks = await tx<{ t_start: Date; t_end: Date | null }[]>`
    SELECT b.t_start, b.t_end FROM time_block b LEFT JOIN time_inference ti ON ti.block_id = b.id
    WHERE (b.origin IN ('manual', 'merged', 'inferred') OR b.committed)
      AND NOT (ti.block_id IS NOT NULL AND ${tx.unsafe(UNTOUCHED_SQL)})
      AND b.t_start < ${to} AND coalesce(b.t_end, 'infinity') > ${from}`;
  const excluded = await tx<{ t_start: Date; t_end: Date }[]>`
    SELECT t_start, t_end FROM time_exclusion WHERE t_start < ${to} AND t_end > ${from}`;
  return [
    ...blocks.map((b) => ({ t: b.t_start.getTime(), tEnd: b.t_end?.getTime() ?? FAR_FUTURE })),
    ...excluded.map((e) => ({ t: e.t_start.getTime(), tEnd: e.t_end.getTime() })),
  ];
}

// ---- writing ----

async function insertInferred(
  tx: Tx,
  p: { t: number; tEnd: number; intentId: string; source: string; reason: string; evidence: Evidence[] },
  thread: string | null,
): Promise<string> {
  const id = uuidv7();
  const cid = uuidv7();
  const tStart = new Date(p.t);
  const tEnd = new Date(p.tEnd);
  // The same commit as recategorizeBlock's: block first, commitment, then the block points at it.
  await tx`INSERT INTO time_block (id, t_start, t_end, origin, intent_id, title)
    VALUES (${id}, ${tStart}, ${tEnd}, 'inferred', ${p.intentId}, ${p.source})`;
  await tx`INSERT INTO commitment (id, kind, intent_id, t, t_end, value, time_block_id, via, source_ref)
    VALUES (${cid}, 'time_spent', ${p.intentId}, ${tStart}, ${tEnd}, ${hoursBetween(tStart, tEnd)}, ${id}, 'agent', ${thread})`;
  await tx`UPDATE time_block SET committed = true, commitment_id = ${cid} WHERE id = ${id}`;
  await tx`INSERT INTO time_inference (block_id, commitment_id, intent_id, t_start, t_end, source, reason, evidence, source_ref)
    VALUES (${id}, ${cid}, ${p.intentId}, ${tStart}, ${tEnd}, ${p.source}, ${p.reason}, ${tx.json(p.evidence as never)}, ${thread})`;
  for (const e of p.evidence) {
    if (e.kind === "observation") {
      await tx`INSERT INTO time_block_observation (block_id, observation_id) VALUES (${id}, ${e.id}) ON CONFLICT DO NOTHING`;
    }
  }
  return id;
}

/** Take back an inferred block: its commitment, then the block (its inference goes with it). */
async function withdraw(tx: Tx, blockId: string): Promise<void> {
  await tx`UPDATE time_block SET commitment_id = NULL WHERE id = ${blockId}`;
  await tx`DELETE FROM commitment WHERE time_block_id = ${blockId}`;
  await tx`DELETE FROM time_block WHERE id = ${blockId}`;
}

const iso = (ms: number) => new Date(ms).toISOString();

export interface ReconstructResult {
  date: Ymd;
  revision: string;
  kept: number;
  added: number;
  withdrawn: number;
  /** Seconds this process now counts on the day. */
  inferred_s: number;
  unsupported: { slice: number; t_start: string; t_end: string }[];
  conflicts: { t_start: string; t_end: string }[];
  protected: { slice: number; t_start: string; t_end: string }[];
  /** New time for an archived intent: not written. Time it already had is kept. */
  archived: { slice: number; t_start: string; t_end: string }[];
}

/**
 * Make the day's inferred blocks match `slices`. An empty list withdraws every untouched inferred block
 * on the day: that is the answer when the evidence supports nothing.
 */
export async function reconstructDay(
  db: Sql,
  input: { date: Ymd; base: string; slices: SliceInput[]; thread: string | null },
  now = clockNow(),
): Promise<ReconstructResult> {
  const today = localYmd(env.LOR_TZ, now);
  if (!(input.date < today)) throw new BadInput(`${input.date} has not ended yet: reconstruction takes completed days only`);
  const { start, end } = localDayBounds(env.LOR_TZ, input.date);
  input.slices.forEach((s, i) => {
    if (!(s.t_end.getTime() > s.t_start.getTime())) throw new BadInput(`slice ${i}: it must end after it starts`);
    if (s.t_start.getTime() < start.getTime() || s.t_end.getTime() > end.getTime()) {
      throw new BadInput(`slice ${i}: it is not inside ${input.date} (${start.toISOString()} to ${end.toISOString()}); split it at local midnight`);
    }
    if (s.evidence.length === 0) throw new BadInput(`slice ${i}: it has no evidence`);
  });

  return db.begin(async (tx) => {
    await lockBlocks(tx);
    const seen = await dayRevision(tx, input.date);
    if (seen.revision !== input.base) {
      throw new Refused("stale", `${input.date} changed since you read it: read it again (lor day ${input.date}) and work from that`, { revision: seen.revision });
    }

    const intents = [...new Set(input.slices.map((s) => s.intent_id))];
    // An archived intent keeps the inferred time it already has; it gets no new time.
    const known = await tx<{ id: string; archived: boolean }[]>`SELECT id, status = 'archived' AS archived FROM intent WHERE id = ANY(${intents}::uuid[])`;
    const missing = intents.filter((id) => !known.some((l) => l.id === id));
    if (missing.length > 0) throw new NotFound(`no intent ${missing.join(", ")}`);
    const archived = new Set(known.filter((k) => k.archived).map((k) => k.id));

    const slices = await expandBlocks(tx, input.slices);
    // Evidence from LoR must exist, and must be the owner's own doing: not the agent's log, not a timer
    // marker, not something someone else sent him.
    const obsIds = [...new Set(slices.flatMap((s) => s.evidence.flatMap((e) => (e.kind === "observation" ? [e.id] : []))))];
    const obs = new Map(
      (
        await tx<{ id: string; t_start: Date; t_end: Date | null; source: string; author: string | null }[]>`
          SELECT id, t_start, t_end, source, author FROM observation WHERE id = ANY(${obsIds}::uuid[])`
      ).map((o) => [o.id, o]),
    );
    for (const id of obsIds) {
      const o = obs.get(id);
      if (!o) throw new BadInput(`no observation ${id}`);
      if (o.source === "agent" || o.source === "manual") throw new BadInput(`observation ${id} is the agent's or the timer's own record, not evidence of what the owner did`);
      if (o.author !== null) throw new BadInput(`observation ${id} was written by someone else (${o.author}), not the owner`);
    }

    const events = await calendarEvents(tx, slices);
    const plan = planReconstruction(
      slices.map((s) => {
        const points: number[] = [];
        const intervals: Span[] = [];
        for (const e of s.evidence) {
          if (e.kind === "t3_message") points.push(Date.parse(e.at));
          else if (e.kind === "calendar_event") intervals.push(events.get(`${e.calendar_id}\n${e.event_id}`)!);
          else {
            const o = obs.get(e.id)!;
            const t = o.t_start.getTime();
            const tEnd = o.t_end?.getTime() ?? t;
            if (tEnd > t) intervals.push({ t, tEnd });
            else points.push(t);
          }
        }
        return { t: s.t_start.getTime(), tEnd: s.t_end.getTime(), intentId: s.intent_id, support: supportOf(points, intervals) };
      }),
      await protectedSpans(tx, start, end),
    );

    const existing = await ownBlocks(tx, start, end);
    // An archived intent keeps the seconds it already had, however the slices now group them; any
    // second it did not have is refused and reported.
    const refusedArchived: Piece[] = [];
    const pieces: Piece[] = [];
    for (const p of plan.pieces) {
      if (!archived.has(p.intentId)) {
        pieces.push(p);
        continue;
      }
      const had = existing.filter((b) => b.intent_id === p.intentId).map((b) => ({ t: b.t_start.getTime(), tEnd: b.t_end.getTime() }));
      const whole = [{ t: p.t, tEnd: p.tEnd }];
      for (const k of intersect(whole, had)) pieces.push({ ...p, ...k });
      for (const r of subtractSpans(whole, had)) refusedArchived.push({ ...p, ...r });
    }
    const key = (t: number, tEnd: number, intentId: string) => `${t}\n${tEnd}\n${intentId}`;
    const want = new Map(pieces.map((p) => [key(p.t, p.tEnd, p.intentId), p]));
    let kept = 0;
    let withdrawn = 0;
    for (const b of existing) {
      const k = key(b.t_start.getTime(), b.t_end.getTime(), b.intent_id);
      const p = want.get(k);
      if (!p) {
        await withdraw(tx, b.id);
        withdrawn++;
        continue;
      }
      want.delete(k);
      kept++;
      const s = slices[p.slice]!;
      if (s.source !== b.source || s.reason !== b.reason || canonical(s.evidence) !== canonical(b.evidence)) {
        await tx`UPDATE time_inference SET source = ${s.source}, reason = ${s.reason}, evidence = ${tx.json(s.evidence as never)},
          source_ref = ${input.thread}, updated_at = ${clockNow()} WHERE block_id = ${b.id}`;
        await tx`UPDATE time_block SET title = ${s.source}, updated_at = ${clockNow()} WHERE id = ${b.id}`;
        await tx`DELETE FROM time_block_observation WHERE block_id = ${b.id}`;
        for (const e of s.evidence) {
          if (e.kind === "observation") await tx`INSERT INTO time_block_observation (block_id, observation_id) VALUES (${b.id}, ${e.id}) ON CONFLICT DO NOTHING`;
        }
      }
    }
    for (const p of want.values()) {
      const s = slices[p.slice]!;
      await insertInferred(tx, { ...p, source: s.source, reason: s.reason, evidence: s.evidence }, input.thread);
    }
    const added = want.size;

    if (added > 0 || withdrawn > 0) {
      const { from, to } = fillWindow(now, new Date(start.getTime() - LOOKBACK_MS), new Date(end.getTime() + LOOKBACK_MS));
      await syncFill(tx, from, to);
      await recordObservation(tx, {
        tStart: now, tEnd: now, device: "buildbot", source: "agent",
        title: `Reconstructed ${input.date}: ${added} added, ${withdrawn} withdrawn, ${kept} kept`,
        payload: { thread: input.thread, reconstruct: input.date },
      });
    }
    // Clear the day's queued evidence, unless more arrived since it was read.
    if (seen.token !== null) await tx`DELETE FROM reconstruct_queue WHERE day = ${input.date} AND token = ${seen.token}`;

    const after = await ownBlocks(tx, start, end);
    return {
      date: input.date,
      revision: (await dayRevision(tx, input.date)).revision,
      kept,
      added,
      withdrawn,
      inferred_s: after.reduce((a, b) => a + (b.t_end.getTime() - b.t_start.getTime()) / 1000, 0),
      unsupported: plan.unsupported.map((u) => ({ slice: u.slice, t_start: iso(u.t), t_end: iso(u.tEnd) })),
      conflicts: plan.conflicts.map((c) => ({ t_start: iso(c.t), t_end: iso(c.tEnd) })),
      protected: plan.protected.map((u) => ({ slice: u.slice, t_start: iso(u.t), t_end: iso(u.tEnd) })),
      archived: refusedArchived.map((p) => ({ slice: p.slice, t_start: iso(p.t), t_end: iso(p.tEnd) })),
    };
  });
}

type Slice = Omit<SliceInput, "evidence"> & { evidence: Evidence[] };

/** A cited fill block becomes what it was filled from: a phone or place block its observations, a calendar block its event. */
async function expandBlocks(tx: Tx, slices: SliceInput[]): Promise<Slice[]> {
  const out: Slice[] = [];
  for (const s of slices) {
    const evidence: Evidence[] = [];
    for (const e of s.evidence) {
      if (e.kind !== "block") {
        evidence.push(e);
        continue;
      }
      const b = (await tx<{ origin: string; calendar_id: string | null; calendar_event_id: string | null }[]>`
        SELECT origin, calendar_id, calendar_event_id FROM time_block WHERE id = ${e.id}`)[0];
      if (!b) throw new BadInput(`no block ${e.id}: read the day again, fill blocks change as evidence arrives`);
      if (b.origin === "calendar") {
        evidence.push({ kind: "calendar_event", calendar_id: b.calendar_id!, event_id: b.calendar_event_id! });
      } else if (b.origin === "auto_activity" || b.origin === "place") {
        const linked = await tx<{ id: string }[]>`SELECT observation_id AS id FROM time_block_observation WHERE block_id = ${e.id} ORDER BY observation_id`;
        evidence.push(...linked.map((l) => ({ kind: "observation" as const, id: l.id })));
      } else {
        throw new BadInput(`block ${e.id} is ${b.origin} time, not evidence: cite phone, place or calendar blocks`);
      }
    }
    // The same evidence cited twice is cited once, in a stable order, so a repeat run compares equal.
    const seen = new Map(evidence.map((e) => [canonical(e), e]));
    out.push({ ...s, evidence: [...seen.values()] });
  }
  return out;
}

/** The span of every cited calendar event, which must exist and not be cancelled. */
async function calendarEvents(tx: Tx, slices: Slice[]): Promise<Map<string, Span>> {
  const spans = new Map<string, Span>();
  for (const e of slices.flatMap((s) => s.evidence)) {
    if (e.kind !== "calendar_event") continue;
    const k = `${e.calendar_id}\n${e.event_id}`;
    if (spans.has(k)) continue;
    const ev = (await tx<{ t_start: Date; t_end: Date; status: string; all_day: boolean }[]>`
      SELECT t_start, t_end, status, all_day FROM google_event WHERE calendar_id = ${e.calendar_id} AND event_id = ${e.event_id}`)[0];
    if (!ev || ev.status === "cancelled" || ev.all_day) throw new BadInput(`calendar event ${e.event_id} is not a timed event that happened`);
    spans.set(k, { t: ev.t_start.getTime(), tEnd: ev.t_end.getTime() });
  }
  return spans;
}

// ---- exclusions ----

/**
 * Leave [from, to) unknown: reconstruction never writes there again. Untouched inferred blocks in it
 * are cut back to what lies outside it. Call after `lockBlocks`.
 */
export async function insertExclusion(
  tx: Tx,
  span: { tStart: Date; tEnd: Date; note?: string | null },
  who: { via: string; sourceRef?: string | null },
): Promise<string> {
  const id = uuidv7();
  await tx`INSERT INTO time_exclusion (id, t_start, t_end, note, via, source_ref)
    VALUES (${id}, ${span.tStart}, ${span.tEnd}, ${span.note ?? null}, ${who.via}, ${who.sourceRef ?? null})`;
  const cut = [{ t: span.tStart.getTime(), tEnd: span.tEnd.getTime() }];
  for (const b of await ownBlocks(tx, span.tStart, span.tEnd)) {
    await withdraw(tx, b.id);
    for (const rest of subtractSpans([{ t: b.t_start.getTime(), tEnd: b.t_end.getTime() }], cut)) {
      if (rest.tEnd - rest.t < MIN_PIECE_MS) continue;
      await insertInferred(tx, { ...rest, intentId: b.intent_id, source: b.source, reason: b.reason, evidence: b.evidence }, null);
    }
  }
  return id;
}

export async function excludeTime(
  db: Sql,
  span: { tStart: Date; tEnd: Date; note?: string | null },
  who: { via: string; sourceRef?: string | null },
  now = clockNow(),
): Promise<{ id: string }> {
  if (!(span.tEnd.getTime() > span.tStart.getTime())) throw new BadInput("an exclusion must end after it starts");
  let id = "";
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    id = await insertExclusion(tx, span, who);
    const { from, to } = fillWindow(now, span.tStart, span.tEnd);
    await syncFill(tx, from, to);
  });
  return { id };
}

/** Let reconstruction use that time again: the days it covers are queued for the next run. */
export async function releaseExclusion(db: Sql, id: string, now = clockNow()): Promise<{ ok: true }> {
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    const rows = await tx<{ t_start: Date; t_end: Date }[]>`DELETE FROM time_exclusion WHERE id = ${id} RETURNING t_start, t_end`;
    if (!rows[0]) throw new NotFound(`no exclusion ${id}`);
    await queueDays(tx, [{ t: rows[0].t_start.getTime(), tEnd: rows[0].t_end.getTime() }], now);
  });
  return { ok: true };
}

// ---- the queue of changed days ----

/**
 * Queue every completed local day that `spans` touch, at any age: their evidence changed after the
 * day ended. Run in the transaction that changed the evidence, so the change and its queue entry
 * commit together. Today and later are left alone; tomorrow's routine run covers today.
 */
export async function queueDays(tx: Tx, spans: Span[], now = clockNow()): Promise<number> {
  const tz = env.LOR_TZ;
  const today = localYmd(tz, now);
  const days = new Set<Ymd>();
  for (const s of spans) {
    const last = localYmd(tz, new Date(Math.max(s.t, s.tEnd - 1)));
    let d = localYmd(tz, new Date(s.t));
    if (addDays(d, MAX_QUEUE_SPAN_DAYS) < last) d = addDays(last, -MAX_QUEUE_SPAN_DAYS);
    for (; d <= last && d < today; d = addDays(d, 1)) days.add(d);
  }
  for (const day of days) {
    await tx`INSERT INTO reconstruct_queue (day, token) VALUES (${day}, ${uuidv7()})
      ON CONFLICT (day) DO UPDATE SET token = EXCLUDED.token, queued_at = now()`;
  }
  return days.size;
}

export interface PendingDays {
  today: Ymd;
  /** The completed days every run reconsiders, newest first, with when evidence for each last changed. */
  routine: { date: Ymd; queued_at: string | null }[];
  /** Older days whose evidence changed, oldest first, at most `OLDER_PER_RUN`. */
  older: { date: Ymd; queued_at: string }[];
  /** Older days still waiting after these. */
  older_remaining: number;
}

export async function pendingDays(db: Tx, now = clockNow()): Promise<PendingDays> {
  const today = localYmd(env.LOR_TZ, now);
  const first = addDays(today, -ROUTINE_DAYS);
  const queued = await db<{ day: string; queued_at: Date }[]>`SELECT day, queued_at FROM reconstruct_queue WHERE day < ${today} ORDER BY day`;
  const routine = Array.from({ length: ROUTINE_DAYS }, (_, i) => addDays(today, -1 - i)).map((date) => ({
    date,
    queued_at: queued.find((q) => q.day === date)?.queued_at.toISOString() ?? null,
  }));
  const older = queued.filter((q) => q.day < first);
  return {
    today,
    routine,
    older: older.slice(0, OLDER_PER_RUN).map((q) => ({ date: q.day, queued_at: q.queued_at.toISOString() })),
    older_remaining: Math.max(0, older.length - OLDER_PER_RUN),
  };
}
