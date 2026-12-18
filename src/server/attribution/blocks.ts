// The time-block state machine. A user-visible interval is always a
// `time_block`; committing it inserts a `commitment` and sets the block's
// denormalized (committed, commitment_id) in the same transaction. Three things
// commit: stopping a timer (`closeOpen`), labelling a block (`recategorizeBlock`)
// and an auto-apply rule (`applyAutoRules`). Nothing waits to be confirmed. Every writer
// here takes the block lock first and re-syncs calendar fill before it commits,
// so "no overlapping actual seconds" holds at every commit.
import type { Sql, Tx } from "../../db/client.js";
import { systemIntentId } from "../../db/seed.js";
import { uuidv7 } from "../../shared/ids.js";
import { addDays, localDayStart, localYmd } from "../../shared/localTime.js";
import { env } from "../env.js";
import { BadInput, NotFound, Refused } from "../errors.js";
import { recordObservation } from "../observations.js";
import { placeOf } from "./activity.js";
import { loadPlaces, loadRules, lockBlocks, syncFill } from "./fill.js";
import { subtractSpans } from "./intervals.js";
import { insertExclusion } from "./reconstruct.js";
import { clockNow } from "../clock.js";
import type { JsonObject } from "../../shared/json.js";

export interface Who {
  via: "ui" | "agent" | "rule" | "job";
  sourceRef?: string | null;
}

/** A timer shorter than this was a mis-tap: it is dropped, not kept as a block. */
const MIN_BLOCK_MS = 60_000;

interface BlockRow {
  id: string;
  t_start: Date;
  t_end: Date | null;
  paused_at: Date | null;
  origin: "auto_activity" | "calendar" | "manual" | "merged" | "place" | "inferred";
  intent_id: string | null;
  calendar_id: string | null;
  calendar_event_id: string | null;
  title: string | null;
  committed: boolean;
  commitment_id: string | null;
  rule_id: string | null;
}

/** Blocks that follow evidence (the calendar, the phone, a place) rather than the owner's own timing. */
export const FILL_ORIGINS = ["calendar", "auto_activity", "place"] as const;
const isFill = (origin: string) => (FILL_ORIGINS as readonly string[]).includes(origin);
const followsWhat = (origin: string) => (origin === "calendar" ? "its event" : origin === "place" ? "where you were" : "your phone use");

export const hoursBetween = (a: Date, b: Date) => Math.max(0, (b.getTime() - a.getTime()) / 3_600_000);

/** The window fill is re-synced over after a block changes: the poll window, widened to the block. */
export function fillWindow(now: Date, ...around: (Date | null | undefined)[]): { from: Date; to: Date } {
  const today = localYmd(env.LOR_TZ, now);
  let from = localDayStart(env.LOR_TZ, addDays(today, -1)).getTime();
  let to = localDayStart(env.LOR_TZ, addDays(today, 3)).getTime();
  for (const d of around) {
    if (!d) continue;
    from = Math.min(from, d.getTime());
    to = Math.max(to, d.getTime());
  }
  return { from: new Date(from), to: new Date(to) };
}

async function getBlock(tx: Tx, id: string): Promise<BlockRow> {
  const rows = await tx<BlockRow[]>`SELECT * FROM time_block WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw new NotFound(`no block ${id}`);
  return rows[0];
}

async function openBlock(tx: Tx): Promise<BlockRow | null> {
  const rows = await tx<BlockRow[]>`SELECT * FROM time_block WHERE t_end IS NULL FOR UPDATE`;
  return rows[0] ?? null;
}

/**
 * Close the open block at `at` and commit it to its label: time the owner ran a timer on counts as it stops.
 * Returns it, or null if nothing was running or it was too short to keep.
 */
async function closeOpen(tx: Tx, at: Date, who: Who): Promise<BlockRow | null> {
  const open = await openBlock(tx);
  if (!open) return null;
  // A paused block ends when it was paused: the pause is not time spent.
  const end = open.paused_at ?? at;
  if (end.getTime() - open.t_start.getTime() < MIN_BLOCK_MS) {
    await tx`DELETE FROM time_block WHERE id = ${open.id}`;
    return null;
  }
  await tx`UPDATE time_block SET t_end = ${end}, paused_at = NULL, updated_at = ${clockNow()} WHERE id = ${open.id}`;
  const intentId = open.intent_id ?? (await systemIntentId(tx, "Uncategorized"));
  const closed = { ...open, t_end: end, paused_at: null };
  if (!open.committed) await commitBlock(tx, closed, intentId, who, at);
  return closed;
}

async function resync(tx: Tx, now: Date, ...around: (Date | null | undefined)[]): Promise<void> {
  const { from, to } = fillWindow(now, ...around);
  await syncFill(tx, from, to);
}

// ---- the timer ----

export interface StartInput {
  intentId?: string | null;
  title?: string | null;
}

export async function startManualBlock(db: Sql, input: StartInput, who: Who, now = clockNow()): Promise<{ id: string }> {
  const id = uuidv7();
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    await closeOpen(tx, now, who);
    const intentId = input.intentId ?? (await systemIntentId(tx, "Uncategorized"));
    const found = await tx`SELECT 1 FROM intent WHERE id = ${intentId} AND status <> 'archived'`;
    if (found.length === 0) throw new NotFound(`no intent ${intentId}`);
    await tx`INSERT INTO time_block (id, t_start, origin, intent_id, title) VALUES (${id}, ${now}, 'manual', ${intentId}, ${input.title?.trim() || null})`;
    await recordObservation(tx, { tStart: now, tEnd: now, device: "buildbot", source: "manual", title: input.title?.trim() || "timer started", payload: { block_id: id, via: who.via }, intentHint: intentId });
    await resync(tx, now);
  });
  return { id };
}

export async function stopRunningBlock(db: Sql, who: Who, now = clockNow(), expectedId?: string): Promise<{ id: string | null; undo: BlockSnapshot | null; changed?: boolean }> {
  let changed = false;
  let closed: BlockRow | null = null;
  let undo: BlockSnapshot | null = null;
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    const open = await openBlock(tx);
    // Compare under the same lock as the close so a switch cannot replace the displayed timer between them.
    if (expectedId !== undefined && open && open.id !== expectedId) {
      changed = true;
      return;
    }
    const before = open ? await snapshotOf(tx, open.id) : null;
    closed = await closeOpen(tx, now, who);
    await resync(tx, now, open?.t_start);
    if (before) undo = await sealed(tx, { ...before, after: await rowJson(tx, before.block.id) });
  });
  if (changed) return { id: null, undo: null, changed: true };
  return { id: (closed as BlockRow | null)?.id ?? null, undo };
}

export async function pauseRunningBlock(db: Sql, now = clockNow()): Promise<{ id: string | null }> {
  const rows = await db<{ id: string }[]>`
    UPDATE time_block SET paused_at = ${now}, updated_at = ${clockNow()} WHERE t_end IS NULL AND paused_at IS NULL RETURNING id`;
  return { id: rows[0]?.id ?? null };
}

/**
 * Resume: the paused block ends where it was paused and a new block starts
 * now with the same label, so a block's interval never contains a pause and
 * hours can always be computed from intervals.
 */
export async function resumeRunningBlock(db: Sql, who: Who, now = clockNow()): Promise<{ id: string | null }> {
  let id: string | null = null;
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    const open = await openBlock(tx);
    if (!open || !open.paused_at) return;
    await closeOpen(tx, now, who);
    id = uuidv7();
    await tx`INSERT INTO time_block (id, t_start, origin, intent_id, title) VALUES (${id}, ${now}, 'manual', ${open.intent_id}, ${open.title})`;
    await resync(tx, now, open.t_start);
  });
  return { id };
}

// ---- labelling ----

async function requireLiveIntent(tx: Tx, intentId: string): Promise<void> {
  const intent = await tx`SELECT 1 FROM intent WHERE id = ${intentId} AND status <> 'archived'`;
  if (intent.length === 0) throw new NotFound(`no intent ${intentId}`);
}

/** Commit a block to an intent, replacing any earlier commitment for it. Closes it first if it is running. */
async function commitBlock(tx: Tx, block: BlockRow, intentId: string, who: Who, now: Date): Promise<void> {
  let end = block.t_end;
  if (!end) {
    end = block.paused_at ?? now;
    await tx`UPDATE time_block SET t_end = ${end}, paused_at = NULL, updated_at = ${clockNow()} WHERE id = ${block.id}`;
  }
  await tx`DELETE FROM commitment WHERE kind = 'time_spent' AND time_block_id = ${block.id}`;
  const cid = uuidv7();
  await tx`INSERT INTO commitment (id, kind, intent_id, t, t_end, value, time_block_id, via, source_ref)
    VALUES (${cid}, 'time_spent', ${intentId}, ${block.t_start}, ${end}, ${hoursBetween(block.t_start, end)},
      ${block.id}, ${who.via}, ${who.sourceRef ?? null})`;
  await tx`UPDATE time_block SET intent_id = ${intentId}, committed = true, commitment_id = ${cid}, updated_at = ${clockNow()}
    WHERE id = ${block.id}`;
}

export interface RecategorizeOptions {
  /** For a calendar block: label every future event with this exact title the same way. */
  rememberTitle?: boolean;
  /** For a phone block: label this block's main app the same way from now on. For a place block: time at that place. */
  remember?: boolean;
}

/**
 * Label a block, committing it. Returns what it was before, for Undo; undo does not take back a rule
 * the `remember` options made.
 */
export async function recategorizeBlock(db: Sql, blockId: string, intentId: string, who: Who, opts: RecategorizeOptions = {}, now = clockNow()): Promise<BlockSnapshot> {
  return (await recategorizeBlocks(db, [blockId], intentId, who, opts, now))[0]!;
}

/** Label several blocks the same way in one write: a reconstructed session's pieces, say. One snapshot per block, for Undo. */
export async function recategorizeBlocks(db: Sql, blockIds: string[], intentId: string, who: Who, opts: RecategorizeOptions = {}, now = clockNow()): Promise<BlockSnapshot[]> {
  if (blockIds.length === 0) throw new BadInput("no blocks to label");
  const undo: BlockSnapshot[] = [];
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    await requireLiveIntent(tx, intentId);
    const touched: (Date | null)[] = [];
    const before: Omit<BlockSnapshot, "after">[] = [];
    for (const blockId of new Set(blockIds)) {
      const block = await getBlock(tx, blockId);
      before.push(await snapshotOf(tx, blockId));
      await commitBlock(tx, block, intentId, who, now);
      if (opts.rememberTitle && block.origin === "calendar" && block.title) {
        const pattern = `^${block.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
        if (pattern.length <= 200) await replaceRule(tx, { title: pattern }, intentId);
      }
      if (opts.remember && block.origin === "auto_activity") {
        const main = await tx<{ app: string }[]>`
          SELECT o.app FROM time_block_observation l JOIN observation o ON o.id = l.observation_id
          WHERE l.block_id = ${block.id} AND o.app IS NOT NULL
          GROUP BY o.app ORDER BY sum(extract(epoch FROM o.t_end - o.t_start)) DESC LIMIT 1`;
        if (main[0]) await replaceRule(tx, { app: main[0].app }, intentId);
      }
      if (opts.remember && block.origin === "place") {
        const placeId = await placeForBlock(tx, block.id);
        if (placeId) await replaceRule(tx, { placeId }, intentId);
      }
      touched.push(block.t_start, block.t_end);
    }
    await resync(tx, now, ...touched);
    for (const b of before) undo.push(await sealed(tx, { ...b, after: await rowJson(tx, b.block.id) }));
  });
  return undo;
}

/**
 * Replace any matching attribution rule with a new one pointing at `intentId`,
 * re-pointing all uncommitted blocks guessed by the old rule to the new rule
 * and intent in the same transaction (preserving explicit owner choices where
 * `rule_id IS NULL` and preserving valid labels on blocks older than the
 * relabel window).
 */
export async function replaceRule(
  tx: Tx,
  match: { app?: string | null; title?: string | null; placeId?: string | null },
  intentId: string,
): Promise<string> {
  let goneIds: string[] = [];
  if (match.app) {
    goneIds = (await tx<{ id: string }[]>`
      SELECT id FROM attribution_rule WHERE match_app = ${match.app} AND match_title IS NULL AND match_place IS NULL`).map((r) => r.id);
  } else if (match.placeId) {
    goneIds = (await tx<{ id: string }[]>`
      SELECT id FROM attribution_rule WHERE match_place = ${match.placeId}`).map((r) => r.id);
  } else if (match.title) {
    goneIds = (await tx<{ id: string }[]>`
      SELECT id FROM attribution_rule WHERE match_title = ${match.title} AND match_app IS NULL`).map((r) => r.id);
  }
  const id = uuidv7();
  await tx`INSERT INTO attribution_rule (id, match_app, match_title, match_place, intent_id)
    VALUES (${id}, ${match.app ?? null}, ${match.title ?? null}, ${match.placeId ?? null}, ${intentId})`;
  if (goneIds.length > 0) {
    await tx`UPDATE time_block SET intent_id = ${intentId}, rule_id = ${id}, updated_at = now()
      WHERE NOT committed AND rule_id = ANY(${goneIds}::uuid[])`;
    await tx`DELETE FROM attribution_rule WHERE id = ANY(${goneIds}::uuid[])`;
  }
  return id;
}

/** The place a stay block is at: the nearest known place to its first fix. */
async function placeForBlock(tx: Tx, blockId: string): Promise<string | null> {
  const fix = await tx<{ lat: number; lon: number; accuracy_m: number | null; t_start: Date; id: string }[]>`
    SELECT o.id, o.t_start, (o.payload->>'lat')::float8 AS lat, (o.payload->>'lon')::float8 AS lon, (o.payload->>'accuracy_m')::float8 AS accuracy_m
    FROM time_block_observation l JOIN observation o ON o.id = l.observation_id WHERE l.block_id = ${blockId} ORDER BY o.t_start LIMIT 1`;
  if (!fix[0]) return null;
  const f = fix[0];
  return placeOf({ id: f.id, t: f.t_start.getTime(), lat: f.lat, lon: f.lon, accuracyM: f.accuracy_m ?? 100 }, await loadPlaces(tx))?.id ?? null;
}

/**
 * Remove a block's commitment: it keeps its label but counts for nothing until it is labelled again.
 * It drops its rule too, so an auto-apply rule does not commit it straight back.
 * An inferred block is only its commitment, so it goes, and its time is left unknown: reconstruction
 * does not write it back (an exclusion), and fill shows what the evidence there was.
 * Returns what it was before, for Undo, or null when it did not count anyway.
 */
export async function uncommitBlock(db: Sql, blockId: string, now = clockNow()): Promise<BlockSnapshot | null> {
  return (await uncommitBlocks(db, [blockId], now))[0] ?? null;
}

/** `uncommitBlock` for several blocks in one write: "Don't count it" on a whole session. One snapshot per block that counted. */
export async function uncommitBlocks(db: Sql, blockIds: string[], now = clockNow()): Promise<BlockSnapshot[]> {
  const undo: BlockSnapshot[] = [];
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    const touched: (Date | null)[] = [];
    const removed: BlockSnapshot[] = [];
    const changed: Omit<BlockSnapshot, "after">[] = [];
    for (const blockId of new Set(blockIds)) {
      const block = await getBlock(tx, blockId);
      if (!block.committed) continue;
      const before = await snapshotOf(tx, blockId);
      touched.push(block.t_start, block.t_end);
      if (block.origin === "inferred" && block.t_end) {
        await tx`UPDATE time_block SET commitment_id = NULL WHERE id = ${blockId}`;
        await tx`DELETE FROM commitment WHERE time_block_id = ${blockId}`;
        await tx`DELETE FROM time_block WHERE id = ${blockId}`;
        const exclusion = await insertExclusion(tx, { tStart: block.t_start, tEnd: block.t_end, note: "not counted, from Time" }, { via: "ui" });
        removed.push({ ...before, after: null, exclusions: [exclusion] });
        continue;
      }
      await tx`DELETE FROM commitment WHERE kind = 'time_spent' AND time_block_id = ${blockId}`;
      await tx`UPDATE time_block SET committed = false, commitment_id = NULL, rule_id = NULL, updated_at = ${clockNow()} WHERE id = ${blockId}`;
      changed.push(before);
    }
    await resync(tx, now, ...touched);
    for (const b of removed) undo.push(await sealed(tx, b));
    for (const b of changed) undo.push(await sealed(tx, { ...b, after: await rowJson(tx, b.block.id) }));
  });
  return undo;
}

// ---- fixing a block ----

async function refuseOverlap(tx: Tx, blockId: string, start: Date, end: Date | null): Promise<void> {
  const clash = await tx<{ id: string; title: string | null }[]>`
    SELECT id, title FROM time_block
    WHERE id <> ${blockId} AND (origin IN ('manual', 'merged', 'inferred') OR committed)
      AND t_start < coalesce(${end}::timestamptz, 'infinity') AND coalesce(t_end, 'infinity') > ${start} LIMIT 1`;
  if (clash[0]) throw new Refused("overlaps", "that would overlap another block", { block_id: clash[0].id });
}

export async function editBlock(db: Sql, blockId: string, patch: { tStart?: Date; tEnd?: Date; title?: string | null }, now = clockNow()): Promise<void> {
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    const block = await getBlock(tx, blockId);
    if (isFill(block.origin)) throw new Refused("fill-block", `this block follows ${followsWhat(block.origin)}; relabel it, or start a timer over it`);
    const start = patch.tStart ?? block.t_start;
    const end = patch.tEnd ?? block.t_end;
    if (patch.tEnd && !block.t_end) throw new BadInput("stop the timer before changing its end");
    if (start.getTime() > now.getTime()) throw new BadInput("a block cannot start in the future");
    if (end && !(end.getTime() > start.getTime())) throw new BadInput("a block must end after it starts");
    if (end && end.getTime() > now.getTime()) throw new BadInput("a block cannot end in the future");
    await refuseOverlap(tx, blockId, start, end);
    await tx`UPDATE time_block SET t_start = ${start}, t_end = ${end},
        title = ${patch.title !== undefined ? patch.title : block.title}, updated_at = ${clockNow()} WHERE id = ${blockId}`;
    if (block.commitment_id && end) {
      await tx`UPDATE commitment SET t = ${start}, t_end = ${end}, value = ${hoursBetween(start, end)} WHERE id = ${block.commitment_id}`;
    }
    // Trimming an inferred block says the time cut off was not that: reconstruction leaves it unknown.
    if (block.origin === "inferred" && block.t_end && end) {
      const removed = subtractSpans([{ t: block.t_start.getTime(), tEnd: block.t_end.getTime() }], [{ t: start.getTime(), tEnd: end.getTime() }]);
      for (const r of removed) await insertExclusion(tx, { tStart: new Date(r.t), tEnd: new Date(r.tEnd), note: "trimmed from an inferred block" }, { via: "ui" });
    }
    await resync(tx, now, block.t_start, block.t_end, start, end);
  });
}

export async function deleteBlock(db: Sql, blockId: string, now = clockNow()): Promise<BlockSnapshot> {
  let undo: BlockSnapshot | null = null;
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    const block = await getBlock(tx, blockId);
    if (isFill(block.origin)) throw new Refused("fill-block", `this block follows ${followsWhat(block.origin)}; relabel it instead`);
    undo = { ...(await snapshotOf(tx, blockId)), after: null };
    await tx`DELETE FROM commitment WHERE time_block_id = ${blockId}`;
    await tx`DELETE FROM time_block WHERE id = ${blockId}`;
    // Deleting an inferred block says that time was not that: reconstruction leaves it unknown until undone.
    if (block.origin === "inferred" && block.t_end) {
      undo.exclusions = [await insertExclusion(tx, { tStart: block.t_start, tEnd: block.t_end, note: "deleted from Today" }, { via: "ui" })];
    }
    await resync(tx, now, block.t_start, block.t_end);
    undo = await sealed(tx, undo);
  });
  return undo!;
}

// ---- undo ----

/** A row as `to_jsonb` gives it: every column, timestamps as strings, so it goes back in exactly. */
type RowJson = JsonObject;

/**
 * What a stop, a delete, a relabel or an uncommit changed, as it was just
 * before: the block, its commitments and evidence links. `after` is the block as the
 * change left it, or null when the change removed it; undo refuses if the
 * block is not still in that state. JSON-safe, so the page holds it while it
 * offers Undo and sends it back.
 */
export interface BlockSnapshot {
  block: RowJson & { id: string };
  proposals?: RowJson[];
  commitments: RowJson[];
  links: RowJson[];
  after: RowJson | null;
  /** Exclusions the change made (deleting an inferred block); undo takes them away again. */
  exclusions?: string[];
  /** An inferred block's record of what reconstruction wrote, so undo puts back its provenance too. */
  inference?: RowJson[];
  /**
   * Every exclusion over the block's time just after the change, its own included. Undo refuses unless
   * the set is still the same: one released since (reconsidered) or added since (a later "leave it
   * unknown") is later work that putting the time back would overrule.
   */
  exclusions_seen?: string[];
}

/** The exclusions that overlap [start, end), in id order. An open block runs to the end of time. */
async function exclusionsOver(tx: Tx, start: unknown, end: unknown): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT id FROM time_exclusion WHERE t_start < coalesce(${end as string | null}::timestamptz, 'infinity') AND t_end > ${start as string}::timestamptz ORDER BY id`;
  return rows.map((r) => r.id);
}

/** Finish a snapshot inside the change's transaction: note the exclusions over the time Undo would restore. */
async function sealed(tx: Tx, snap: BlockSnapshot): Promise<BlockSnapshot> {
  const r = (await tx<{ t_start: Date; t_end: Date | null }[]>`
    SELECT t_start, t_end FROM jsonb_populate_record(NULL::time_block, ${tx.json(snap.block as never)}::jsonb)`)[0]!;
  return { ...snap, exclusions_seen: await exclusionsOver(tx, r.t_start, r.t_end) };
}

async function rowJson(tx: Tx, blockId: string): Promise<RowJson | null> {
  const rows = await tx<{ row: RowJson }[]>`SELECT to_jsonb(b) AS row FROM time_block b WHERE id = ${blockId}`;
  return rows[0]?.row ?? null;
}

async function snapshotOf(tx: Tx, blockId: string): Promise<Omit<BlockSnapshot, "after">> {
  const block = (await rowJson(tx, blockId)) as BlockSnapshot["block"] | null;
  if (!block) throw new NotFound(`no block ${blockId}`);
  const rows = async (q: Promise<{ row: RowJson }[]>) => (await q).map((r) => r.row);
  return {
    block,
    proposals: await rows(tx`SELECT to_jsonb(p) AS row FROM proposal p WHERE time_block_id = ${blockId} ORDER BY id`),
    commitments: await rows(tx`SELECT to_jsonb(c) AS row FROM commitment c WHERE time_block_id = ${blockId} ORDER BY id`),
    links: await rows(tx`SELECT to_jsonb(l) AS row FROM time_block_observation l WHERE block_id = ${blockId}`),
    inference: await rows(tx`SELECT to_jsonb(ti) AS row FROM time_inference ti WHERE block_id = ${blockId}`),
  };
}

/**
 * Put back what a stop, a delete, a relabel or an uncommit changed. Refused, changing nothing, when a
 * later write is in the way: the block changed since, another timer started,
 * or the restored span (an open block's runs to now) would overlap timer,
 * manual or confirmed time. Uncommitted fill under it yields, as it does to
 * any block the owner times.
 */
export async function undoBlockChange(db: Sql, snap: BlockSnapshot, now = clockNow()): Promise<void> {
  await undoBlockChanges(db, [snap], now);
}

/** Put back several blocks one action changed (a session's pieces), all or none. */
export async function undoBlockChanges(db: Sql, snaps: BlockSnapshot[], now = clockNow()): Promise<void> {
  if (snaps.length === 0) throw new BadInput("nothing to undo");
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    for (const snap of snaps) await undoOne(tx, snap, now);
  });
}

async function undoOne(tx: Tx, snap: BlockSnapshot, now: Date): Promise<void> {
  const json = (v: unknown) => tx.json(v as never);
  const id = snap.block.id;
  const current = await tx<{ same: boolean }[]>`
    SELECT b IS NOT DISTINCT FROM jsonb_populate_record(NULL::time_block, ${json(snap.after ?? {})}::jsonb) AS same
    FROM time_block b WHERE id = ${id} FOR UPDATE`;
  if (snap.after === null && current[0]) throw new Refused("undone", "Nothing to undo: that block is already back.");
  if (snap.after !== null && !current[0]?.same) throw new Refused("changed", "Can't undo: that block was changed since.");

  const [r] = await tx<{ t_start: Date; t_end: Date | null }[]>`
    SELECT t_start, t_end FROM jsonb_populate_record(NULL::time_block, ${json(snap.block)}::jsonb)`;
  if (!r) throw new BadInput("not a block");
  if (r.t_end === null) {
    const other = await tx`SELECT 1 FROM time_block WHERE t_end IS NULL AND id <> ${id}`;
    if (other.length > 0) throw new Refused("timer-running", "Can't undo: another timer has started since. Stop it first.");
  }
  const clash = await tx<{ id: string; title: string | null; intent: string | null }[]>`
    SELECT b.id, b.title, i.title AS intent FROM time_block b LEFT JOIN intent i ON i.id = b.intent_id
    WHERE b.id <> ${id} AND (b.origin IN ('manual', 'merged') OR b.committed)
      AND b.t_start < ${r.t_end ?? now} AND coalesce(b.t_end, 'infinity') > ${r.t_start}
    ORDER BY b.t_start LIMIT 1`;
  if (clash[0]) {
    const name = clash[0].intent ?? clash[0].title ?? "another block";
    throw new Refused("overlaps", `Can't undo: ${name} now covers part of that time.`, { block_id: clash[0].id });
  }
  if (!snap.exclusions_seen) throw new Refused("changed", "Can't undo from a page loaded before this change: reload it.");
  {
    const current = (await exclusionsOver(tx, r.t_start, r.t_end)).sort();
    const seen = [...snap.exclusions_seen].sort();
    if (current.length !== seen.length || current.some((id, i) => id !== seen[i])) {
      throw new Refused("changed", "Can't undo: what is left unknown around that time was changed since.");
    }
  }
  const intents = [snap.block.intent_id, ...snap.commitments.map((c) => c.intent_id)].filter(
    (x): x is string => typeof x === "string",
  );
  const known = await tx<{ id: string }[]>`SELECT id FROM intent WHERE id = ANY(${intents}::uuid[])`;
  if (new Set(known.map((k) => k.id)).size < new Set(intents).size) throw new Refused("intent-gone", "Can't undo: a goal it was labelled with has been deleted.");

  // The block goes back with its own id, so everything that pointed at it points at it again.
  // The cycle block -> commitment -> block means the block goes in first and gets its commitment last.
  if (current[0]) {
    // The commitment the change made goes with the block it was made for.
    await tx`UPDATE time_block SET commitment_id = NULL WHERE id = ${id}`;
    await tx`DELETE FROM commitment WHERE time_block_id = ${id}`;
    await tx`DELETE FROM time_block WHERE id = ${id}`;
  }
  await tx`INSERT INTO time_block SELECT * FROM jsonb_populate_record(NULL::time_block, ${json({ ...snap.block, commitment_id: null })}::jsonb)`;
  if (snap.proposals?.length) {
    await tx`INSERT INTO proposal SELECT * FROM jsonb_populate_recordset(NULL::proposal, ${json(snap.proposals)}::jsonb)`;
  }
  if (snap.commitments.length) await tx`INSERT INTO commitment SELECT * FROM jsonb_populate_recordset(NULL::commitment, ${json(snap.commitments)}::jsonb)`;
  await tx`UPDATE time_block SET commitment_id = ${(snap.block.commitment_id as string | null) ?? null} WHERE id = ${id}`;
  if (snap.inference?.length) {
    await tx`INSERT INTO time_inference SELECT * FROM jsonb_populate_recordset(NULL::time_inference, ${json(snap.inference)}::jsonb)
      ON CONFLICT (block_id) DO NOTHING`;
  }
  if (snap.exclusions?.length) await tx`DELETE FROM time_exclusion WHERE id = ANY(${snap.exclusions}::uuid[])`;
  if (snap.links.length) {
    await tx`INSERT INTO time_block_observation
      SELECT l.* FROM jsonb_populate_recordset(NULL::time_block_observation, ${json(snap.links)}::jsonb) l
      WHERE EXISTS (SELECT 1 FROM observation o WHERE o.id = l.observation_id)`;
  }
  const afterEnd = snap.after?.t_end;
  await resync(tx, now, r.t_start, r.t_end, typeof afterEnd === "string" ? new Date(afterEnd) : null);
}

/** Split a closed block at `at`: the left part keeps the id, the right part is new. */
export async function splitBlock(db: Sql, blockId: string, at: Date, now = clockNow()): Promise<{ rightId: string }> {
  const rightId = uuidv7();
  await db.begin(async (tx) => {
    await lockBlocks(tx);
    const b = await getBlock(tx, blockId);
    if (!b.t_end) throw new BadInput("stop the timer before splitting it");
    if (!(at.getTime() > b.t_start.getTime() && at.getTime() < b.t_end.getTime())) {
      throw new BadInput("the split point must be inside the block");
    }
    await tx`UPDATE time_block SET t_end = ${at}, updated_at = ${clockNow()} WHERE id = ${blockId}`;
    await tx`INSERT INTO time_block (id, t_start, t_end, origin, intent_id, rule_id, calendar_id, calendar_event_id, title)
      VALUES (${rightId}, ${at}, ${b.t_end}, ${b.origin}, ${b.intent_id}, ${b.rule_id}, ${b.calendar_id}, ${b.calendar_event_id}, ${b.title})`;
    await tx`UPDATE time_block_observation SET block_id = ${rightId}
      WHERE block_id = ${blockId} AND observation_id IN (
        SELECT id FROM observation WHERE t_start + (coalesce(t_end, t_start) - t_start) / 2 >= ${at})`;
    if (b.committed && b.commitment_id) {
      const c = (await tx<{ intent_id: string; via: string; source_ref: string | null }[]>`
        SELECT intent_id, via, source_ref FROM commitment WHERE id = ${b.commitment_id}`)[0]!;
      await tx`UPDATE commitment SET t_end = ${at}, value = ${hoursBetween(b.t_start, at)} WHERE id = ${b.commitment_id}`;
      const cid = uuidv7();
      await tx`INSERT INTO commitment (id, kind, intent_id, t, t_end, value, time_block_id, via, source_ref)
        VALUES (${cid}, 'time_spent', ${c.intent_id}, ${at}, ${b.t_end}, ${hoursBetween(at, b.t_end)}, ${rightId}, ${c.via}, ${c.source_ref})`;
      await tx`UPDATE time_block SET committed = true, commitment_id = ${cid} WHERE id = ${rightId}`;
    }
    // Both halves of an inferred block keep what reconstruction wrote and why. The row still names the
    // original bounds and commitment, so neither half is reconstruction's to change any more.
    await tx`INSERT INTO time_inference (block_id, commitment_id, intent_id, t_start, t_end, source, reason, evidence, source_ref, created_at, updated_at)
      SELECT ${rightId}, commitment_id, intent_id, t_start, t_end, source, reason, evidence, source_ref, created_at, updated_at
      FROM time_inference WHERE block_id = ${blockId}`;
    // A split fill block is two fragments the evidence did not ask for; fill sync would merge them back.
    if (!isFill(b.origin)) await resync(tx, now, b.t_start, b.t_end);
  });
  return { rightId };
}

/**
 * After a poll: commit ended fill blocks whose label came from a rule the
 * owner marked auto-apply. A rule the owner set up is the owner's say-so.
 */
export async function applyAutoRules(tx: Tx, from: Date, to: Date, now = clockNow()): Promise<number> {
  const rows = await tx<BlockRow[]>`
    SELECT b.* FROM time_block b
    JOIN attribution_rule r ON r.id = b.rule_id AND r.auto_apply
    JOIN intent i ON i.id = b.intent_id AND i.status <> 'archived'
    WHERE NOT b.committed AND b.t_end IS NOT NULL AND b.t_end <= ${now} AND b.t_start >= ${from} AND b.t_start < ${to}
    FOR UPDATE OF b`;
  for (const b of rows) await commitBlock(tx, b, b.intent_id!, { via: "rule", sourceRef: null }, now);
  return rows.length;
}
