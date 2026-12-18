// What the phone sensed toward a habit this week, read straight from `observation`: steps and workouts
// for a movement habit, calls for a calling habit, sent messages for a messaging habit. It is shown as
// a measure beside the habit. Nothing here writes a `habit_completion`: logging a habit stays the owner's.
import type { Tx } from "../db/client.js";
import { type Ymd, addDays, localDayBounds, localDayStart, localYmd } from "../shared/localTime.js";
import { clockNow } from "./clock.js";
import { env } from "./env.js";
import { weekWindow } from "./hours.js";
import type { EvidenceSource } from "./intents.js";

export type EvidenceKind = "movement" | "calls" | "messages";

/**
 * Which sensor speaks to a habit, by the words in its title. A habit names what it is ("Walk or work out",
 * "Call home", "Message a friend"), so there is no mapping to keep; a title that names none gets no evidence.
 */
export function evidenceKindFor(title: string): EvidenceKind | null {
  if (/\b(walk|walking|work ?out|workout|run|running|gym|steps|move|movement)\b/i.test(title)) return "movement";
  if (/\b(call|calls|calling|phone)\b/i.test(title)) return "calls";
  if (/\b(message|messages|messaging|text|texting|whatsapp)\b/i.test(title)) return "messages";
  return null;
}

/** The sensor a habit shows: the one the owner chose, none when they chose none, else the one its title names. */
export function evidenceKind(source: EvidenceSource | null, title: string): EvidenceKind | null {
  if (source === "none") return null;
  return source ?? evidenceKindFor(title);
}

export interface HabitRow {
  id: string;
  title: string;
  frequency: number | null;
  frequency_horizon: string | null;
  evidence_source: EvidenceSource | null;
  /** Times the owner or the agent logged it in the last seven local days. */
  logged: number;
  logged_today: number;
  /** Null when no sensor speaks to this habit. `seen` is false when the sensor reported nothing this week. */
  evidence: { kind: EvidenceKind; line: string; seen: boolean } | null;
}

const n = (x: number) => x.toLocaleString("en-US");
const plural = (x: number, one: string) => `${n(x)} ${x === 1 ? one : `${one}s`}`;
const mins = (s: number) => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
};
const dayMonth = (at: Date | Ymd, tz: string) =>
  typeof at === "string"
    ? new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${at}T12:00:00Z`))
    : new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(at);
const weekday = (at: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short" }).format(at);

export interface MovementFacts {
  /** Today's step count, or null when the phone has not reported today. */
  today: number | null;
  /** Steps over the days of the week that have a count. */
  weekTotal: number;
  weekDays: number;
  workouts: number;
  /** The last day with a step count at all, when the week has none. */
  lastDay: Ymd | null;
}

export function movementLine(f: MovementFacts): { line: string; seen: boolean } {
  const parts: string[] = [];
  if (f.today !== null) parts.push(`${n(f.today)} steps today`);
  if (f.weekDays > 0) parts.push(`${n(f.weekTotal)} steps in 7 days (${plural(f.weekDays, "day")} reported)`);
  if (f.workouts > 0) parts.push(`${plural(f.workouts, "workout")} in the last 7 days`);
  if (parts.length > 0) return { line: parts.join(" · "), seen: true };
  return { line: f.lastDay ? `No steps reported in the last 7 days. The last count came on ${dayMonth(f.lastDay, "UTC")}.` : "No steps or workouts reported", seen: false };
}

export interface CallFact {
  name: string;
  at: Date;
  duration_s: number;
}

/** Calls that connected this week, the longest named first. */
export function callsLine(calls: CallFact[], last: Date | null, tz: string): { line: string; seen: boolean } {
  if (calls.length === 0) return { line: last ? `No calls recorded in the last 7 days. The last was on ${dayMonth(last, tz)}.` : "No calls reported", seen: false };
  const top = [...calls].sort((a, b) => b.duration_s - a.duration_s).slice(0, 3);
  return { line: `${plural(calls.length, "call")} in the last 7 days · ${top.map((c) => `${c.name} ${mins(c.duration_s)} ${weekday(c.at, tz)}`).join(", ")}`, seen: true };
}

export interface MessageFacts {
  sent: number;
  /** The resolved one-to-one recipients messages went to, the busiest first. */
  people: string[];
  /** Distinct direct chats whose recipient could not be resolved (e.g. unmapped WhatsApp @lid). */
  unnamed?: number;
  last: Date | null;
}

export function messagesLine(f: MessageFacts, tz: string): { line: string; seen: boolean } {
  if (f.sent === 0) return { line: f.last ? `No sent messages recorded in the last 7 days. The last was on ${dayMonth(f.last, tz)}.` : "No sent messages reported", seen: false };
  const unnamed = f.unnamed ?? 0;
  const total = f.people.length + unnamed;
  const target = unnamed > 0 ? plural(total, "chat") : plural(total, "person").replace("persons", "people");
  const shown = f.people.slice(0, 3);
  const rest = total - shown.length;
  const tail = shown.length > 0 ? ` · ${shown.join(", ")}${rest > 0 ? ` and ${rest} ${shown.length === f.people.length ? "unnamed" : "more"}` : ""}` : "";
  return {
    line: `${plural(f.sent, "message")} sent to ${target} in the last 7 days${tail}`,
    seen: true,
  };
}

// The person behind a call or a message: the entity that holds its first party, when LoR knows one.
const WHO = (db: Tx) => db`
  LEFT JOIN LATERAL (
    SELECT e.name FROM entity_identifier ei JOIN entity e ON e.id = ei.entity_id
    WHERE ei.kind || ':' || ei.value = o.parties[1] LIMIT 1
  ) who ON true`;

async function movement(db: Tx, from: Date, now: Date): Promise<MovementFacts> {
  const tz = env.LOR_TZ;
  const today = localYmd(tz, now);
  // A day's count is one row per device, replaced as the day goes on; two devices' counts are not added.
  const days = await db<{ date: string; count: number }[]>`
    SELECT payload->>'date' AS date, max((payload->>'count')::int) AS count FROM observation
    WHERE kind = 'steps' AND payload->>'date' >= ${localYmd(tz, from)} AND payload->>'date' <= ${today}
    GROUP BY 1`;
  const workouts = await db<{ n: number }[]>`SELECT count(*)::int AS n FROM observation WHERE kind = 'exercise' AND t_start >= ${from} AND t_start <= ${now}`;
  const last = days.length === 0 ? (await db<{ date: string | null }[]>`SELECT max(payload->>'date') AS date FROM observation WHERE kind = 'steps' AND payload->>'date' <= ${today}`)[0]?.date ?? null : null;
  return {
    today: days.find((d) => d.date === today)?.count ?? null,
    weekTotal: days.reduce((a, d) => a + d.count, 0),
    weekDays: days.length,
    workouts: workouts[0]?.n ?? 0,
    lastDay: last,
  };
}

// A call that connected: rung-out, missed and rejected calls have no duration.
const CONNECTED = (db: Tx) => db`o.kind = 'call' AND coalesce((o.payload->>'duration_s')::int, 0) > 0`;

async function calls(db: Tx, from: Date, now: Date): Promise<{ calls: CallFact[]; last: Date | null }> {
  const rows = await db<{ name: string; at: Date; duration_s: number }[]>`
    SELECT coalesce(who.name, o.payload->>'name', o.title, 'someone') AS name, o.t_start AS at, (o.payload->>'duration_s')::int AS duration_s
    FROM observation o ${WHO(db)}
    WHERE ${CONNECTED(db)} AND o.t_start >= ${from} AND o.t_start <= ${now}`;
  const last = rows.length === 0 ? (await db<{ at: Date | null }[]>`SELECT max(o.t_start) AS at FROM observation o WHERE ${CONNECTED(db)} AND o.t_start <= ${now}`)[0]?.at ?? null : null;
  return { calls: rows.map((r) => ({ ...r })), last };
}

// A message the owner sent to one person: group chats are with the group, not with a friend.
const SENT = (db: Tx) => db`o.kind IN ('sms', 'whatsapp') AND o.payload->>'direction' = 'out' AND coalesce(o.payload->>'group', 'false') <> 'true'`;

async function messages(db: Tx, from: Date, now: Date): Promise<MessageFacts> {
  const rows = await db<{ name: string | null; n: number }[]>`
    SELECT coalesce(max(who.name), max(o.payload->>'chat_name'), max(o.title)) AS name, count(*)::int AS n
    FROM observation o ${WHO(db)}
    WHERE ${SENT(db)} AND o.t_start >= ${from} AND o.t_start <= ${now}
    GROUP BY coalesce(o.parties[1], nullif(o.payload->>'chat', ''), nullif(o.title, ''), o.id::text)
    ORDER BY n DESC, name NULLS LAST`;
  const last = rows.length === 0 ? (await db<{ at: Date | null }[]>`SELECT max(o.t_start) AS at FROM observation o WHERE ${SENT(db)} AND o.t_start <= ${now}`)[0]?.at ?? null : null;
  const people = rows.filter((r): r is { name: string; n: number } => r.name !== null).map((r) => r.name);
  const unnamed = rows.length - people.length;
  return { sent: rows.reduce((a, r) => a + r.n, 0), people, unnamed, last };
}

/** Goals also shows waiting and paused habits. Both screens count only logged completions. */
export async function habitLogRows(db: Tx, now: Date, scope: "active" | "unarchived") {
  const { from } = weekWindow(now);
  const { start } = localDayBounds(env.LOR_TZ, localYmd(env.LOR_TZ, now));
  return db<Omit<HabitRow, "evidence">[]>`
    SELECT i.id, i.title, i.frequency, i.frequency_horizon, i.evidence_source,
           (SELECT count(*)::int FROM commitment c WHERE c.intent_id = i.id AND c.kind = 'habit_completion' AND c.t >= ${start} AND c.t <= ${now}) AS logged_today,
           (SELECT count(*)::int FROM commitment c WHERE c.intent_id = i.id AND c.kind = 'habit_completion' AND c.t >= ${from} AND c.t <= ${now}) AS logged
    FROM intent i WHERE i.type = 'habit' AND NOT i.system
      AND ${scope === "active" ? db`i.status = 'active'` : db`i.status <> 'archived'`}
    ORDER BY lower(i.title)`;
}

/** The active habits, each with what was sensed toward it in the last seven local days. */
export async function habitRows(db: Tx, now = clockNow()): Promise<HabitRow[]> {
  const { from } = weekWindow(now);
  const habits = await habitLogRows(db, now, "active");
  const kinds = new Set(habits.map((h) => evidenceKind(h.evidence_source, h.title)));
  const tz = env.LOR_TZ;
  // One read per sensor, however many habits share it.
  const lines: Partial<Record<EvidenceKind, { line: string; seen: boolean }>> = {};
  if (kinds.has("movement")) lines.movement = movementLine(await movement(db, from, now));
  if (kinds.has("calls")) {
    const c = await calls(db, from, now);
    lines.calls = callsLine(c.calls, c.last, tz);
  }
  if (kinds.has("messages")) lines.messages = messagesLine(await messages(db, from, now), tz);
  return habits.map((h) => {
    const kind = evidenceKind(h.evidence_source, h.title);
    return { ...h, evidence: kind ? { kind, ...lines[kind]! } : null };
  });
}

/**
 * What a sensor saw on each local day from `from` to `to`, as a few words ("8,412 steps · 1 workout", "2 calls",
 * "5 sent"). A day it saw nothing of is absent. This is evidence to show beside the owner's logs, never a log.
 */
export async function sensedByDay(db: Tx, kind: EvidenceKind, from: Ymd, to: Ymd, now = clockNow()): Promise<Map<Ymd, string>> {
  const tz = env.LOR_TZ;
  const start = localDayStart(tz, from);
  const end = new Date(Math.min(localDayStart(tz, addDays(to, 1)).getTime(), now.getTime()));
  const out = new Map<Ymd, string>();
  const add = (day: Ymd, words: string) => out.set(day, out.has(day) ? `${out.get(day)} · ${words}` : words);
  // A local day of an instant, by the owner's zone: the boundaries are the zone's midnights.
  const day = (at: Date) => localYmd(tz, at);
  if (kind === "movement") {
    const steps = await db<{ date: string; count: number }[]>`
      SELECT payload->>'date' AS date, max((payload->>'count')::int) AS count FROM observation
      WHERE kind = 'steps' AND payload->>'date' >= ${from} AND payload->>'date' <= ${to} GROUP BY 1`;
    for (const s of steps.sort((a, b) => a.date.localeCompare(b.date))) if (s.count > 0) add(s.date, `${n(s.count)} steps`);
    const workouts = await db<{ t_start: Date }[]>`SELECT t_start FROM observation WHERE kind = 'exercise' AND t_start >= ${start} AND t_start < ${end}`;
    const per = new Map<Ymd, number>();
    for (const w of workouts) per.set(day(w.t_start), (per.get(day(w.t_start)) ?? 0) + 1);
    for (const [d, k] of [...per].sort()) add(d, plural(k, "workout"));
  } else {
    const rows = kind === "calls"
      ? await db<{ t_start: Date }[]>`SELECT o.t_start FROM observation o WHERE ${CONNECTED(db)} AND o.t_start >= ${start} AND o.t_start < ${end}`
      : await db<{ t_start: Date }[]>`SELECT o.t_start FROM observation o WHERE ${SENT(db)} AND o.t_start >= ${start} AND o.t_start < ${end}`;
    const per = new Map<Ymd, number>();
    for (const r of rows) per.set(day(r.t_start), (per.get(day(r.t_start)) ?? 0) + 1);
    for (const [d, k] of [...per].sort()) add(d, kind === "calls" ? plural(k, "call") : `${n(k)} sent`);
  }
  return out;
}
