// The view model behind Today (and `lor day`): one local day's planned lane,
// actual lane, what is running, and what is left of the day.
import type { Tx } from "../db/client.js";
import { type Ymd, addDays, localDayBounds, localTimeOnDay, localYmd } from "../shared/localTime.js";
import { type PhoneStats, phoneStats } from "./attribution/activity.js";
import { FILLS_ACTUAL_SQL } from "./attribution/fill.js";
import { type Evidence, UNTOUCHED_SQL, dayRevision } from "./attribution/reconstruct.js";
import { evidenceTouches, groupSessions } from "./attribution/sessions.js";
import { type Span, attributionCoverage, subtractSpans } from "./attribution/intervals.js";
import { NON_GOAL_CATEGORIES } from "../db/seed.js";
import { env } from "./env.js";
import { clockNow } from "./clock.js";
import { type HabitRow, habitRows } from "./habitEvidence.js";

export interface PlannedEvent {
  calendar_id: string;
  event_id: string;
  title: string | null;
  t_start: string;
  t_end: string;
  all_day: boolean;
  /** False for free, focus-time, and similar entries: shown, but they do not fill the actual lane. */
  fills: boolean;
  html_link: string | null;
}

export interface BlockView {
  id: string;
  t_start: string;
  /** Null while running or paused. */
  t_end: string | null;
  paused_at: string | null;
  origin: string;
  title: string | null;
  intent_id: string | null;
  intent: string | null;
  /** False for fill nobody has labelled: it has a guessed label at most, and counts toward nothing. */
  committed: boolean;
  /** Who committed it (ui, agent, rule), when committed. */
  committed_via: string | null;
  commitment_id: string | null;
  /** A committed calendar block whose event has since moved or been cancelled. */
  mismatch: string | null;
  /** For an inferred block: what reconstruction wrote and why. `owned` is false once the owner changed it. */
  inference: BlockInference | null;
}

export interface BlockInference {
  source: string;
  reason: string;
  evidence: Evidence[];
  /** The bounds reconstruction wrote, to the second. */
  t_start: string;
  t_end: string;
  owned: boolean;
}

/** What the nightly reconstruction needs to write a day: see src/server/attribution/reconstruct.ts. */
export interface ReconstructionView {
  /** Pass to `lor reconstruct <date> --base`: a write refuses if the day changed since. */
  revision: string;
  /** When evidence about this day last changed after it ended, if that is not yet reconstructed. */
  queued_at: string | null;
  /** Time the owner said to leave unknown. */
  exclusions: { id: string; t_start: string; t_end: string; note: string | null }[];
}

/**
 * A stretch the nightly reconstructed, read as one session: its pieces (inferred blocks of one label,
 * at most 15 minutes apart) and any time the owner excluded beside them. It counts only its pieces'
 * seconds; the minutes between them are not bridged.
 */
export interface SessionView {
  /** The first piece's block id: a link to any piece opens the session. */
  id: string;
  blocks: string[];
  intent_id: string;
  intent: string | null;
  t_start: string;
  t_end: string;
  counted_s: number;
  /** Seconds between the pieces that this session does not count. */
  between_s: number;
  spans: SessionSpan[];
}

export interface SessionSpan {
  /** A piece the nightly wrote, or time the owner said to leave unknown. */
  kind: "inferred" | "excluded";
  block_id: string | null;
  exclusion_id: string | null;
  t_start: string;
  t_end: string;
  counts: boolean;
  /** For a piece: still as the nightly wrote it (true), or changed by the owner (false); later runs leave a changed one alone. */
  owned: boolean | null;
  source: string | null;
  /** The nightly's reason for a piece; the note on an exclusion. */
  reason: string | null;
  /** The evidence that bears on this span. */
  evidence: EvidenceView[];
}

export interface EvidenceView {
  kind: Evidence["kind"];
  /** Readable: "Reader on the phone", "T3 message in t3-lor", the event's title. */
  label: string;
  t_start: string;
  t_end: string | null;
  /** The observation's id, to open it in the day's record. */
  observation_id: string | null;
}

export interface Gap {
  t_start: string;
  t_end: string;
  minutes: number;
  /** An open task whose estimate fits this stretch. No other gap is given the same one; a task with no estimate is never said to fit. */
  fits: string | null;
}

/** An open task a free stretch could go to, in the order they are offered (due soonest first). */
export interface GapTask {
  title: string;
  /** Null when the task has no estimate: it is never said to fit a stretch. */
  estimate_min: number | null;
}

/** Where a day's time went: what was counted, by category and by intent, and what was not counted. */
export interface DayBreakdown {
  /** Committed seconds on this day, up to now. */
  counted_s: number;
  /** Closed blocks nobody committed (unlabelled phone and place time, calendar guesses): shown, counted toward nothing. */
  uncounted_s: number;
  /** Work, Sleep, Leisure and Admin always, in that order; then Meetings and Uncategorized when they hold time. */
  categories: { title: string; seconds: number }[];
  /** The goals, projects, habits and tasks that got committed time, most first. */
  intents: { id: string; title: string; seconds: number }[];
}

export interface BreakdownBlock {
  t: number;
  /** Null while running: a running timer counts when it stops. */
  tEnd: number | null;
  committed: boolean;
  intent_id: string | null;
  intent: string | null;
  system: boolean;
}

/** Pure: the breakdown of the blocks inside [lo, hi]. Blocks never overlap, so their seconds add up. */
export function dayBreakdown(blocks: BreakdownBlock[], lo: number, hi: number): DayBreakdown {
  const categories = new Map<string, number>(NON_GOAL_CATEGORIES.map((c) => [c.title, 0]));
  const intents = new Map<string, { id: string; title: string; seconds: number }>();
  let counted = 0;
  let uncounted = 0;
  for (const b of blocks) {
    if (b.tEnd === null) continue;
    const s = (Math.min(b.tEnd, hi) - Math.max(b.t, lo)) / 1000;
    if (!(s > 0)) continue;
    if (!b.committed || !b.intent_id) {
      uncounted += s;
      continue;
    }
    counted += s;
    if (b.system) categories.set(b.intent ?? "", (categories.get(b.intent ?? "") ?? 0) + s);
    else {
      const row = intents.get(b.intent_id) ?? { id: b.intent_id, title: b.intent ?? "", seconds: 0 };
      row.seconds += s;
      intents.set(b.intent_id, row);
    }
  }
  const fixed = new Set<string>(NON_GOAL_CATEGORIES.map((c) => c.title));
  return {
    counted_s: Math.round(counted),
    uncounted_s: Math.round(uncounted),
    categories: [...categories].filter(([title, s]) => fixed.has(title) || s > 0).map(([title, s]) => ({ title, seconds: Math.round(s) })),
    intents: [...intents.values()].map((r) => ({ ...r, seconds: Math.round(r.seconds) })).sort((a, b) => b.seconds - a.seconds || a.title.localeCompare(b.title)),
  };
}

export interface TodayView {
  date: Ymd;
  is_today: boolean;
  prev: Ymd;
  next: Ymd;
  now: string;
  timezone: string;
  wake_start: string;
  wake_end: string;
  /** Seconds left in the waking day, and the share of it that is left. */
  remaining_s: number;
  remaining_fraction: number;
  running: BlockView | null;
  planned: PlannedEvent[];
  actual: BlockView[];
  gaps: Gap[];
  /** When this local day starts and ends. */
  day_start: string;
  day_end: string;
  /** The share of the waking time gone by that is committed; null until a sensor fills the day. */
  coverage: number | null;
  /** Screen time, pickups, and glances on the phone this day; null with no phone data. */
  phone: PhoneStats | null;
  breakdown: DayBreakdown;
  /** The active habits with what the phone sensed toward each this week. Empty on any day but today. */
  habits: HabitRow[];
  reconstruction: ReconstructionView;
  /** The day's reconstructed sessions, in time order. */
  sessions: SessionView[];
}

interface BlockRow {
  id: string;
  t_start: Date;
  t_end: Date | null;
  paused_at: Date | null;
  origin: string;
  title: string | null;
  intent_id: string | null;
  intent: string | null;
  intent_system: boolean | null;
  committed: boolean;
  commitment_id: string | null;
  committed_via: string | null;
  calendar_event_id: string | null;
  event_start: Date | null;
  event_end: Date | null;
  event_status: string | null;
  inf_source: string | null;
  inf_reason: string | null;
  inf_evidence: Evidence[] | null;
  inf_start: Date | null;
  inf_end: Date | null;
  inf_owned: boolean | null;
}

async function loadBlocks(db: Tx, start: Date, end: Date): Promise<BlockRow[]> {
  return db<BlockRow[]>`
    SELECT b.id, b.t_start, b.t_end, b.paused_at, b.origin, b.title, b.intent_id, i.title AS intent, i.system AS intent_system, b.committed,
           b.commitment_id, c.via AS committed_via, b.calendar_event_id,
           e.t_start AS event_start, e.t_end AS event_end, e.status AS event_status,
           ti.source AS inf_source, ti.reason AS inf_reason, ti.evidence AS inf_evidence, ti.t_start AS inf_start, ti.t_end AS inf_end,
           CASE WHEN ti.block_id IS NULL THEN NULL ELSE (${db.unsafe(UNTOUCHED_SQL)}) END AS inf_owned
    FROM time_block b
    LEFT JOIN intent i ON i.id = b.intent_id
    LEFT JOIN commitment c ON c.id = b.commitment_id
    LEFT JOIN google_event e ON e.calendar_id = b.calendar_id AND e.event_id = b.calendar_event_id
    LEFT JOIN time_inference ti ON ti.block_id = b.id
    WHERE b.t_start < ${end} AND coalesce(b.t_end, 'infinity') > ${start}
    ORDER BY b.t_start`;
}

function toBlockView(b: BlockRow): BlockView {
  let mismatch: string | null = null;
  if (b.origin === "calendar" && b.committed && b.t_end) {
    if (!b.event_start || b.event_status === "cancelled") mismatch = "the event was cancelled";
    else if (b.t_start.getTime() < b.event_start.getTime() || b.t_end.getTime() > (b.event_end?.getTime() ?? 0)) mismatch = "the event moved";
  }
  return {
    id: b.id,
    t_start: b.t_start.toISOString(),
    t_end: b.t_end?.toISOString() ?? null,
    paused_at: b.paused_at?.toISOString() ?? null,
    origin: b.origin,
    title: b.title,
    intent_id: b.intent_id,
    intent: b.intent,
    committed: b.committed,
    committed_via: b.committed_via,
    commitment_id: b.commitment_id,
    mismatch,
    inference:
      b.inf_source !== null && b.inf_start && b.inf_end
        ? { source: b.inf_source, reason: b.inf_reason ?? "", evidence: b.inf_evidence ?? [], t_start: b.inf_start.toISOString(), t_end: b.inf_end.toISOString(), owned: b.inf_owned === true }
        : null,
  };
}

const clip = (s: Span, lo: number, hi: number): Span => ({ t: Math.max(s.t, lo), tEnd: Math.min(s.tEnd, hi) });

/** How much of a stretch of waking time that has already happened is committed. */
async function coverageOf(db: Tx, from: Date, to: Date): Promise<number | null> {
  const lo = from.getTime();
  const hi = to.getTime();
  if (!(hi > lo)) return null;
  // Coverage of all waking time only means something once a sensor fills it.
  const hasActivity = await db`SELECT 1 FROM time_block WHERE origin = 'auto_activity' LIMIT 1`;
  if (hasActivity.length === 0) return null;
  const blocks = await db<{ t_start: Date; t_end: Date }[]>`
    SELECT t_start, t_end FROM time_block WHERE committed AND t_end IS NOT NULL AND t_start < ${to} AND t_end > ${from}`;
  return attributionCoverage(blocks.map((b) => clip({ t: b.t_start.getTime(), tEnd: b.t_end.getTime() }, lo, hi)), lo, hi) ?? null;
}

export function wakeWindow(date: Ymd): { start: Date; end: Date } {
  const start = localTimeOnDay(env.LOR_TZ, date, env.LOR_WAKE_START);
  let end = localTimeOnDay(env.LOR_TZ, date, env.LOR_WAKE_END);
  if (end.getTime() <= start.getTime()) end = localTimeOnDay(env.LOR_TZ, addDays(date, 1), env.LOR_WAKE_END);
  return { start, end };
}

/** How much of today's waking time gone by is committed, for the status page. */
export async function todayMeasures(db: Tx, now = clockNow()): Promise<{ coverage: number | null }> {
  const wake = wakeWindow(localYmd(env.LOR_TZ, now));
  return { coverage: await coverageOf(db, wake.start, new Date(Math.min(now.getTime(), wake.end.getTime()))) };
}

const MIN_GAP_MIN = 15;

export async function getToday(db: Tx, date: Ymd, now = clockNow()): Promise<TodayView> {
  const tz = env.LOR_TZ;
  const { start, end } = localDayBounds(tz, date);
  const wake = wakeWindow(date);
  const isToday = localYmd(tz, now) === date;

  const events = await db<{ calendar_id: string; event_id: string; title: string | null; t_start: Date; t_end: Date; all_day: boolean; fills: boolean; html_link: string | null }[]>`
    SELECT e.calendar_id, e.event_id, e.title, e.t_start, e.t_end, e.all_day, e.html_link,
           (${db.unsafe(FILLS_ACTUAL_SQL)}) AS fills
    FROM google_event e
    WHERE e.t_start < ${end} AND e.t_end > ${start} AND e.status <> 'cancelled'
      AND coalesce(e.self_response, '') <> 'declined'
    ORDER BY e.all_day DESC, e.t_start`;
  const blockRows = await loadBlocks(db, start, end);
  const blocks = blockRows.map(toBlockView);
  const breakdown = dayBreakdown(
    blockRows.map((b) => ({ t: b.t_start.getTime(), tEnd: b.t_end?.getTime() ?? null, committed: b.committed, intent_id: b.intent_id, intent: b.intent, system: b.intent_system === true })),
    start.getTime(),
    Math.min(end.getTime(), now.getTime()),
  );
  const running = (await db<{ id: string }[]>`SELECT id FROM time_block WHERE t_end IS NULL`)[0];
  const runningView = running ? (blocks.find((b) => b.id === running.id) ?? (await loadBlocks(db, new Date(0), new Date(8.64e15))).map(toBlockView).find((b) => b.id === running.id) ?? null) : null;

  // How the day has gone so far, over the waking time that has passed.
  const upTo = new Date(Math.min(now.getTime(), wake.end.getTime()));
  const coverage = await coverageOf(db, wake.start, upTo);

  // Free stretches left today: between now and the end of the waking day, outside events.
  const gaps: Gap[] = [];
  if (isToday && now.getTime() < wake.end.getTime()) {
    const from = Math.max(now.getTime(), wake.start.getTime());
    const busy = events.filter((e) => e.fills).map((e) => ({ t: e.t_start.getTime(), tEnd: e.t_end.getTime() }));
    const free = subtractSpans([{ t: from, tEnd: wake.end.getTime() }], busy);
    gaps.push(...assignGapTasks(free, free.length > 0 ? await gapTasks(db) : []));
  }

  const sessions = await db<{ id: string; t_start: Date; t_end: Date; app: string | null; title: string | null; device: string }[]>`
    SELECT id, t_start, t_end, app, title, device FROM observation
    WHERE kind = 'app' AND t_end IS NOT NULL AND t_start < ${end} AND t_end > ${start}`;
  const phone = sessions.length > 0
    ? phoneStats(sessions.map((s) => ({ id: s.id, t: s.t_start.getTime(), tEnd: s.t_end.getTime(), app: s.app ?? "", name: s.title ?? s.app ?? "app", device: s.device })), start.getTime(), end.getTime())
    : null;

  const reconstruction = await reconstructionOf(db, date, start, end);
  const wakeSeconds = (wake.end.getTime() - wake.start.getTime()) / 1000;
  const remaining = isToday ? Math.max(0, (wake.end.getTime() - Math.max(now.getTime(), wake.start.getTime())) / 1000) : 0;
  return {
    date,
    is_today: isToday,
    prev: addDays(date, -1),
    next: addDays(date, 1),
    now: now.toISOString(),
    timezone: tz,
    wake_start: wake.start.toISOString(),
    wake_end: wake.end.toISOString(),
    remaining_s: Math.round(remaining),
    remaining_fraction: wakeSeconds > 0 ? remaining / wakeSeconds : 0,
    running: runningView,
    planned: events.map((e) => ({
      calendar_id: e.calendar_id, event_id: e.event_id, title: e.title, t_start: e.t_start.toISOString(),
      t_end: e.t_end.toISOString(), all_day: e.all_day, fills: e.fills, html_link: e.html_link,
    })),
    actual: blocks,
    gaps,
    day_start: start.toISOString(),
    day_end: end.toISOString(),
    coverage,
    phone,
    breakdown,
    habits: isToday ? await habitRows(db, now) : [],
    reconstruction,
    sessions: await sessionsOf(db, blocks, reconstruction.exclusions),
  };
}

const OBS_SOURCE: Record<string, string> = { android: "on the phone", gmail: "in mail", whatsapp: "on WhatsApp", calendar: "on the calendar" };

/** Group the day's inferred blocks into sessions, with each piece's evidence made readable. */
async function sessionsOf(db: Tx, blocks: BlockView[], exclusions: ReconstructionView["exclusions"]): Promise<SessionView[]> {
  const ms = (iso: string) => Date.parse(iso);
  const groups = groupSessions(
    blocks.map((b) => ({ id: b.id, t: ms(b.t_start), tEnd: b.t_end ? ms(b.t_end) : null, origin: b.origin, intent_id: b.intent_id, committed: b.committed })),
    exclusions.map((x) => ({ id: x.id, t: ms(x.t_start), tEnd: ms(x.t_end) })),
  );
  if (groups.length === 0) return [];
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const cited = groups.flatMap((g) => g.blocks.flatMap((id) => byId.get(id)?.inference?.evidence ?? []));
  const obsIds = [...new Set(cited.flatMap((e) => (e.kind === "observation" ? [e.id] : [])))];
  const obs = new Map(
    (await db<{ id: string; t_start: Date; t_end: Date | null; source: string; kind: string | null; app: string | null; title: string | null }[]>`
      SELECT id, t_start, t_end, source, kind, app, title FROM observation WHERE id = ANY(${obsIds}::uuid[])`).map((o) => [o.id, o]),
  );
  const calIds = [...new Set(cited.flatMap((e) => (e.kind === "calendar_event" ? [e.event_id] : [])))];
  const events = new Map(
    (await db<{ calendar_id: string; event_id: string; title: string | null; t_start: Date; t_end: Date }[]>`
      SELECT calendar_id, event_id, title, t_start, t_end FROM google_event WHERE event_id = ANY(${calIds}::text[])`).map((e) => [`${e.calendar_id}\n${e.event_id}`, e]),
  );
  const view = (e: Evidence): EvidenceView => {
    if (e.kind === "t3_message") return { kind: e.kind, label: `T3 message in ${e.thread}`, t_start: e.at, t_end: null, observation_id: null };
    if (e.kind === "calendar_event") {
      const ev = events.get(`${e.calendar_id}\n${e.event_id}`);
      return { kind: e.kind, label: ev?.title ?? "A calendar event", t_start: ev?.t_start.toISOString() ?? "", t_end: ev?.t_end.toISOString() ?? null, observation_id: null };
    }
    const o = obs.get(e.id);
    if (!o) return { kind: e.kind, label: "A record that is gone", t_start: "", t_end: null, observation_id: null };
    const what = o.title ?? o.app ?? o.kind ?? "A record";
    return { kind: e.kind, label: `${what} ${OBS_SOURCE[o.source] ?? `from ${o.source}`}`, t_start: o.t_start.toISOString(), t_end: o.t_end?.toISOString() ?? null, observation_id: o.id };
  };
  return groups.map((g) => {
    const pieces: SessionSpan[] = g.blocks.map((id) => {
      const b = byId.get(id)!;
      const t = ms(b.t_start);
      const tEnd = ms(b.t_end!);
      const all = (b.inference?.evidence ?? []).map(view);
      const near = all.filter((e) => e.t_start !== "" && evidenceTouches({ t: ms(e.t_start), tEnd: e.t_end ? ms(e.t_end) : null }, t, tEnd));
      return {
        kind: "inferred", block_id: b.id, exclusion_id: null, t_start: b.t_start, t_end: b.t_end!, counts: b.committed,
        owned: b.inference?.owned ?? false, source: b.inference?.source ?? b.title, reason: b.inference?.reason ?? null,
        evidence: (near.length > 0 ? near : all).sort((x, y) => ms(x.t_start) - ms(y.t_start)),
      };
    });
    const excluded: SessionSpan[] = exclusions.filter((x) => g.excluded.includes(x.id)).map((x) => ({
      kind: "excluded", block_id: null, exclusion_id: x.id, t_start: x.t_start, t_end: x.t_end, counts: false,
      owned: null, source: null, reason: x.note, evidence: [],
    }));
    return {
      id: g.blocks[0]!, blocks: g.blocks, intent_id: g.intent_id, intent: byId.get(g.blocks[0]!)?.intent ?? null,
      t_start: new Date(g.t).toISOString(), t_end: new Date(g.tEnd).toISOString(), counted_s: g.counted_s, between_s: g.between_s,
      spans: [...pieces, ...excluded].sort((x, y) => ms(x.t_start) - ms(y.t_start)),
    };
  });
}

async function reconstructionOf(db: Tx, date: Ymd, start: Date, end: Date): Promise<ReconstructionView> {
  const { revision } = await dayRevision(db, date);
  const queued = await db<{ queued_at: Date }[]>`SELECT queued_at FROM reconstruct_queue WHERE day = ${date}`;
  const exclusions = await db<{ id: string; t_start: Date; t_end: Date; note: string | null }[]>`
    SELECT id, t_start, t_end, note FROM time_exclusion WHERE t_start < ${end} AND t_end > ${start} ORDER BY t_start`;
  return {
    revision,
    queued_at: queued[0]?.queued_at.toISOString() ?? null,
    exclusions: exclusions.map((x) => ({ id: x.id, t_start: x.t_start.toISOString(), t_end: x.t_end.toISOString(), note: x.note })),
  };
}

/**
 * The free stretches long enough to use, in time order. Each gets the first task (in the order given) whose estimate
 * fits its length and that no earlier stretch took. A task with no estimate is not offered: nothing says it fits.
 */
export function assignGapTasks(free: Span[], tasks: GapTask[]): Gap[] {
  const taken = new Set<number>();
  const gaps: Gap[] = [];
  for (const g of [...free].sort((a, b) => a.t - b.t)) {
    const minutes = Math.round((g.tEnd - g.t) / 60_000);
    if (minutes < MIN_GAP_MIN) continue;
    const i = tasks.findIndex((task, j) => !taken.has(j) && task.estimate_min !== null && task.estimate_min <= minutes);
    if (i >= 0) taken.add(i);
    gaps.push({ t_start: new Date(g.t).toISOString(), t_end: new Date(g.tEnd).toISOString(), minutes, fits: i >= 0 ? tasks[i]!.title : null });
  }
  return gaps;
}

/** All the owner's open tasks, due soonest first, then those with no due date. Not limited: any one of them may be the only one that fits. */
async function gapTasks(db: Tx): Promise<GapTask[]> {
  const rows = await db<{ title: string; estimate_hours: number | null }[]>`
    SELECT title, estimate_hours FROM intent WHERE type = 'task' AND status = 'active' AND assignee = 'owner' AND NOT system
    ORDER BY due_at NULLS LAST, created_at`;
  return rows.map((r) => ({ title: r.title, estimate_min: r.estimate_hours === null ? null : Math.round(r.estimate_hours * 60) }));
}

const hm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

const hms = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(iso));

export function phoneLine(p: PhoneStats): string {
  const h = Math.floor(p.screen_s / 3600);
  const m = Math.round((p.screen_s % 3600) / 60);
  const top = p.top.map((a) => `${a.name} ${Math.round(a.s / 60)}m`).join(", ");
  return `${h}h ${m}m on screen, picked up ${p.pickups} times, ${p.glances} of them glances under two minutes${top ? ` (most: ${top})` : ""}`;
}

/** The day as text, with the ids the agent needs to act on a block. */
export function renderToday(t: TodayView): string {
  const out: string[] = [`# ${t.date}${t.is_today ? " (today)" : ""}, ${t.timezone}`, ""];
  if (t.is_today) {
    const h = Math.floor(t.remaining_s / 3600);
    const m = Math.round((t.remaining_s % 3600) / 60);
    // Before the waking day starts, nothing of it is "left": at midnight that read as 14 hours remaining.
    out.push(new Date(t.now).getTime() < new Date(t.wake_start).getTime() ? `The waking day starts at ${hm(t.wake_start, t.timezone)}.` : `Left in the waking day: ${h}h ${m}m.`, "");
  }
  if (t.running) {
    const state = t.running.paused_at ? "paused" : "running";
    out.push(`Timer ${state} since ${hm(t.running.t_start, t.timezone)}: ${t.running.intent ?? "Uncategorized"}${t.running.title ? ` — ${t.running.title}` : ""} (block ${t.running.id})`, "");
  }
  out.push("## Planned", "");
  if (t.planned.length === 0) out.push("Nothing on the calendar.");
  for (const e of t.planned) {
    const when = e.all_day ? "all day" : `${hm(e.t_start, t.timezone)}–${hm(e.t_end, t.timezone)}`;
    out.push(`- ${when} ${e.title ?? "(no title)"}${e.fills ? "" : " (does not count as time spent)"}`);
  }
  out.push("", "## Actual", "");
  if (t.actual.length === 0) out.push("No blocks.");
  for (const b of t.actual) {
    const when = `${hm(b.t_start, t.timezone)}–${b.t_end ? hm(b.t_end, t.timezone) : "now"}`;
    const what = [b.intent ?? "unlabelled", b.title].filter(Boolean).join(" — ");
    const state = b.committed
      ? `counted${b.committed_via && b.committed_via !== "ui" ? `, by ${b.committed_via}` : ""}`
      : b.t_end
        ? "not counted"
        : "running";
    out.push(`- ${when} [${b.origin}] ${what} (${state}; block ${b.id})${b.mismatch ? ` — ${b.mismatch}` : ""}`);
    if (b.inference) {
      const i = b.inference;
      out.push(`  ${hms(b.t_start, t.timezone)}–${b.t_end ? hms(b.t_end, t.timezone) : "now"}, inferred from ${i.source}: ${i.reason}${i.owned ? "" : ` (since changed by you; written as ${hms(i.t_start, t.timezone)}–${hms(i.t_end, t.timezone)})`}`);
    }
  }
  if (t.gaps.length > 0) {
    out.push("", "## Free stretches left", "");
    for (const g of t.gaps) out.push(`- ${hm(g.t_start, t.timezone)}–${hm(g.t_end, t.timezone)} (${g.minutes} min)${g.fits ? `, could go to: ${g.fits}` : ""}`);
  }
  const spent = (s: number) => `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`;
  const b = t.breakdown;
  out.push("", "## Where the time went", "");
  if (b.counted_s === 0) out.push("No data yet: nothing on this day is counted.");
  for (const r of b.intents) out.push(`- ${r.title}: ${spent(r.seconds)}`);
  for (const c of b.categories) if (c.seconds > 0) out.push(`- ${c.title} (not a goal): ${spent(c.seconds)}`);
  if (b.uncounted_s > 0) out.push(`- Not counted (unlabelled, or a guess nobody confirmed): ${spent(b.uncounted_s)}`);
  if (t.habits.length > 0) {
    out.push("", "## Habits, as sensed this week", "");
    for (const h of t.habits) out.push(`- ${h.title}: ${[h.evidence?.line, h.logged > 0 ? `logged ${h.logged} time${h.logged === 1 ? "" : "s"}` : null].filter(Boolean).join("; ") || "no sensor for this, and nothing logged"} (id ${h.id})`);
  }
  if (t.phone) out.push("", `Phone: ${phoneLine(t.phone)}.`);
  const r = t.reconstruction;
  out.push("", "## Reconstruction", "", `Revision: ${r.revision}${r.queued_at ? ` (evidence changed ${r.queued_at}, not yet reconstructed)` : ""}`);
  for (const s of t.sessions) {
    const pieces = s.spans.filter((x) => x.kind === "inferred").length;
    out.push(`- Session ${hm(s.t_start, t.timezone)}–${hm(s.t_end, t.timezone)} ${s.intent ?? "unlabelled"}: ${spent(s.counted_s)} counted in ${pieces} piece${pieces === 1 ? "" : "s"}${s.between_s > 0 ? `, ${spent(s.between_s)} between them not counted` : ""} (blocks ${s.blocks.join(", ")})`);
  }
  for (const x of r.exclusions) out.push(`- Left unknown: ${hms(x.t_start, t.timezone)}–${hms(x.t_end, t.timezone)}${x.note ? ` (${x.note})` : ""} (exclusion ${x.id})`);
  return out.join("\n") + "\n";
}
