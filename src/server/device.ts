// What the owner's phone talks to: its sensors upload observations here, the
// timer tile reads and changes the running block, and the launcher's agent
// page reads the day. Served on both listeners; on the one behind `tailscale
// serve`, every request has already been checked for the owner's Tailscale
// identity.
import { createWriteStream, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { z } from "zod";
import { sql } from "../db/client.js";
import { systemIntentId } from "../db/seed.js";
import { ObservationEnvelope } from "../shared/observation.js";
import { isYmd, localTimeOnDay, localYmd } from "../shared/localTime.js";
import { normalizePhone } from "../shared/phone.js";
import { fillWindow, pauseRunningBlock, resumeRunningBlock, startManualBlock, stopRunningBlock } from "./attribution/blocks.js";
import { LOOKBACK_MS, lockBlocks, syncFill } from "./attribution/fill.js";
import { env } from "./env.js";
import { type TaskRow, activeGoals, doneTodayTasks, getGraph, openTasks } from "./graph.js";
import { updatePage } from "./memory/pages.js";
import { commitHabit, removeHabitLog, createIntent, assignTask, completeTask, needsOwner, queueTask, reopenTask, unflagTask } from "./intents.js";
import { type Channel, listPeople } from "./people.js";
import { getToday } from "./today.js";
import { briefLine, oneFrom, runningName } from "./trmnl/device.js";
import { getPin } from "./trmnl/pin.js";
import { BadInput, NotFound } from "./errors.js";
import { recordObservation } from "./observations.js";
import { BACKUP_FILE, noteUploader } from "./whatsapp/import.js";
import { type Place, type Weather, type WeatherCache, weatherCache } from "./weather.js";
import { clockNow } from "./clock.js";
import { find } from "./find.js";
import { type GoalHistory, type HabitHistory, goalHistories, habitHistories } from "./history.js";
import { type NextSuggestion, type RunningContext, dayNext } from "./nextAction.js";

/** Sources a device may send. Calendar, mail, and the agent's log have their own writers. */
const DEVICE_SOURCES = new Set(["android", "linux_activity", "windows_activity"]);
const MAX_BATCH = 1000;

const IngestBody = z.object({
  device: z.string().trim().min(1).max(64),
  observations: z.array(z.unknown()).max(MAX_BATCH),
});

export interface IngestResult {
  received: number;
  stored: number;
  rejected: { id: string | null; error: string }[];
}

export async function ingest(body: unknown): Promise<IngestResult> {
  const parsed = IngestBody.safeParse(body);
  if (!parsed.success) throw new BadInput(`expected {device, observations[]} with at most ${MAX_BATCH} observations`);
  const { device, observations } = parsed.data;
  const result: IngestResult = { received: observations.length, stored: 0, rejected: [] };
  // App sessions and location fixes are evidence for the actual lane: re-sync fill over the time they cover.
  let evidenceFrom = Infinity;
  let evidenceTo = -Infinity;
  await sql.begin(async (tx) => {
    for (const raw of observations) {
      const o = ObservationEnvelope.safeParse(raw);
      const id = typeof (raw as { id?: unknown })?.id === "string" ? (raw as { id: string }).id : null;
      if (!o.success) {
        result.rejected.push({ id, error: o.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
        continue;
      }
      const e = o.data;
      if (!DEVICE_SOURCES.has(e.source)) {
        result.rejected.push({ id, error: `a device cannot send source ${e.source}` });
        continue;
      }
      if (e.device !== device) {
        result.rejected.push({ id, error: `device ${e.device} in a batch from ${device}` });
        continue;
      }
      const payload = { ...e.payload };
      // Numbers are stored in one form, the same as contacts', so calls and texts match people.
      if (typeof payload.phone === "string") payload.phone = normalizePhone(payload.phone, env.LOR_PHONE_COUNTRY_CODE) ?? payload.phone;
      const { inserted } = await recordObservation(tx, {
        id: e.id,
        tStart: new Date(e.t_start),
        tEnd: e.t_end ? new Date(e.t_end) : null,
        device: e.device,
        source: e.source,
        app: e.app,
        calendarId: e.calendar_id,
        title: e.title,
        url: e.url,
        payload,
        intentHint: e.intent_hint,
      });
      if (inserted) result.stored++;
      if (payload.kind === "app" || payload.kind === "location") {
        evidenceFrom = Math.min(evidenceFrom, Date.parse(e.t_start));
        evidenceTo = Math.max(evidenceTo, Date.parse(e.t_end ?? e.t_start));
      }
    }
  });
  if (evidenceFrom <= evidenceTo) {
    // New evidence can change a block that starts a little outside it (a stay is padded before its first fix; a
    // late fix can split a stay). Re-sync as far either side as the fill reads evidence.
    const { from, to } = fillWindow(clockNow(), new Date(evidenceFrom - LOOKBACK_MS), new Date(evidenceTo + LOOKBACK_MS));
    await sql.begin(async (tx) => {
      await lockBlocks(tx);
      await syncFill(tx, from, to);
    });
  }
  return result;
}

export interface DeviceState {
  /** Who the request came from: the Tailscale login, or "this box" on loopback. */
  login: string;
  now: string;
  timezone: string;
  running: { id: string; intent_id: string | null; intent: string | null; title: string | null; t_start: string; paused: boolean; paused_at: string | null } | null;
  recent: { id: string; title: string }[];
  intents: { id: string; title: string; type: string }[];
  last_upload: string | null;
}

export async function deviceState(login: string, device: string | null): Promise<DeviceState> {
  const running = await sql<{ id: string; intent_id: string | null; intent: string | null; title: string | null; t_start: Date; paused_at: Date | null }[]>`
    SELECT b.id, b.intent_id, i.title AS intent, b.title, b.t_start, b.paused_at
    FROM time_block b LEFT JOIN intent i ON i.id = b.intent_id WHERE b.t_end IS NULL LIMIT 1`;
  const recent = await sql<{ id: string; title: string }[]>`
    SELECT i.id, i.title FROM intent i
    JOIN (SELECT intent_id, max(t_start) AS last FROM time_block WHERE origin <> 'calendar' OR committed GROUP BY intent_id) b ON b.intent_id = i.id
    WHERE NOT i.system AND i.status IN ('active', 'waiting') ORDER BY b.last DESC LIMIT 6`;
  const intents = await sql<{ id: string; title: string; type: string }[]>`
    SELECT id, title, type::text AS type FROM intent
    WHERE NOT system AND status IN ('active', 'waiting') AND type <> 'metric' ORDER BY type, lower(title)`;
  const last = device
    ? await sql<{ t: Date | null }[]>`SELECT max(ingested_at) AS t FROM observation WHERE device = ${device}`
    : [{ t: null }];
  const r = running[0];
  return {
    login,
    now: clockNow().toISOString(),
    timezone: env.LOR_TZ,
    running: r
      ? { id: r.id, intent_id: r.intent_id, intent: r.intent, title: r.title, t_start: r.t_start.toISOString(), paused: r.paused_at !== null, paused_at: r.paused_at?.toISOString() ?? null }
      : null,
    recent: recent.map((x) => ({ id: x.id, title: x.title })),
    intents: intents.map((x) => ({ id: x.id, title: x.title, type: x.type })),
    last_upload: last[0]?.t?.toISOString() ?? null,
  };
}

/** How many of today's timed events the agent page gets. */
const HOME_EVENTS = 5;

const Day = z.string().refine(isYmd, "a date must be YYYY-MM-DD");

/** Log a habit for today or a missed earlier day; with `remove`, take back the latest log on that day (today by default). */
export async function deviceHabit(body: unknown): Promise<{ id: string; removed?: true }> {
  const { id, date, remove } = z.object({ id: z.string().uuid(), date: Day.optional(), remove: z.boolean().optional() }).parse(body);
  if (remove) return { id: (await removeHabitLog(sql, id, { date: date ?? localYmd(env.LOR_TZ, clockNow()) })).id, removed: true };
  return commitHabit(sql, id, { via: "ui", date });
}

export interface DeviceHome {
  focus: {
    counted: number;
    /** `history` is null only for a goal the history read could not see. */
    goals: { id: string; title: string; hours: number; target: number | null; history: DeviceGoalHistory | null }[];
    habits: {
      id: string; title: string; logged: number; today: number; evidence: string | null; cadence: string | null;
      history: DeviceHabitHistory | null;
    }[];
    recent: { id: string; title: string; intent: string | null; note: string | null; start: string; end: string }[];
    /** One thing for the next free stretch, with why and an alternative or a break; null while a timer runs. */
    suggestion: NextSuggestion | null;
    /** What to keep beside a timer running on a project or a task: its last change, next step, open work, notes, time and threads. */
    context: RunningContext | null;
  };
  now: string;
  timezone: string;
  /** The one thing, as the wall picks it (pin, timer, event on or soon, brief, oldest flag); null for none. */
  one: { kicker: string; text: string; why: string | null } | null;
  /** The first line of today's brief. */
  brief: string | null;
  /**
   * Flagged tasks, oldest flag first. `google` is always false: the installed phone app still requires the field
   * (`DeviceLists.kt`), from when a task could live in Google Tasks. Drop it once the app stops reading it.
   */
  needs_you: { id: string; title: string; note: string | null; flagged_at: string; google: boolean }[];
  day: {
    wake_start: string;
    wake_end: string;
    remaining_s: number;
    remaining_fraction: number;
    running: { title: string; note: string | null; intent_id: string | null; start: string; paused: boolean; paused_at: string | null } | null;
    /** Timed events today not yet over (the one under way included), in order, at most HOME_EVENTS. */
    events: { title: string; start: string; end: string }[];
  };
  /** The agent's work queue: open tasks given to the agent, queued ones first (oldest first), then the rest (newest change first). */
  agent_queue: { id: string; title: string; queued_at: string | null; thread: string | null }[];
  /** Current conditions where the phone last was (Celsius); null without a key, a location, or after a failed fetch. */
  weather: Weather | null;
}

/** A goal's four weeks as the phone draws them: `GoalHistory` with fewer sessions and completed tasks. */
export type DeviceGoalHistory = Pick<GoalHistory, "weeks" | "total_hours" | "last_progress" | "contributors" | "other_hours" | "next_action"> & {
  completed: GoalHistory["completed"];
  sessions: GoalHistory["sessions"];
};
/** A habit's four weeks as the phone draws them. Sensed words ride beside each day; they never count. */
export type DeviceHabitHistory = Pick<HabitHistory, "frequency" | "horizon" | "evidence" | "progress" | "days" | "weeks">;

const PHONE_SESSIONS = 6;
const PHONE_COMPLETED = 5;

/** How many of the agent's tasks /device/home carries. */
const AGENT_QUEUE = 10;

async function agentQueue(): Promise<DeviceHome["agent_queue"]> {
  const rows = await sql<{ id: string; title: string; queued_at: Date | null; thread_ref: string | null }[]>`
    SELECT id, title, queued_at, thread_ref FROM intent
    WHERE type = 'task' AND assignee = 'agent' AND status IN ('active', 'waiting')
    ORDER BY queued_at IS NULL, queued_at, updated_at DESC
    LIMIT ${AGENT_QUEUE}`;
  return rows.map((r) => ({ id: r.id, title: r.title, queued_at: r.queued_at?.toISOString() ?? null, thread: r.thread_ref }));
}

/** Where the phone last was: its latest `location` observation, at any age. */
async function lastPlace(): Promise<Place | null> {
  const [row] = await sql<Place[]>`
    SELECT (payload->>'lat')::float8 AS lat, (payload->>'lon')::float8 AS lon
    FROM observation WHERE kind = 'location' ORDER BY t_start DESC LIMIT 1`;
  return row ?? null;
}

const weather = weatherCache({ key: () => env.GOOGLE_MAPS_KEY, fetch: (...a) => globalThis.fetch(...a), now: Date.now, log: console.log });

/** What the launcher's agent page shows from LoR, in one read. */
export async function deviceHome(now = clockNow(), weatherNow: WeatherCache = weather): Promise<DeviceHome> {
  const date = localYmd(env.LOR_TZ, now);
  const [today, needs, pin, brief, queue, conditions, graph] = await Promise.all([
    getToday(sql, date, now), needsOwner(sql), getPin(sql), briefLine(sql, date), agentQueue(), weatherNow.read(lastPlace), getGraph(sql, now),
  ]);
  const r = today.running;
  const goals = activeGoals(graph.nodes);
  const habitNodes = graph.nodes.filter((n) => today.habits.some((h) => h.id === n.id));
  const [goalHistory, habitHistory, next] = await Promise.all([
    goalHistories(sql, goals.map((g) => g.id), now, graph), habitHistories(sql, habitNodes, now), dayNext(sql, today, graph, now),
  ]);
  return {
    now: now.toISOString(),
    timezone: env.LOR_TZ,
    focus: {
      counted: Math.floor(today.breakdown.counted_s),
      goals: goals.map((g) => {
        const h = goalHistory.get(g.id);
        return {
          id: g.id, title: g.title, hours: g.week_hours, target: g.weekly_hour_target,
          history: h
            ? {
                weeks: h.weeks, total_hours: h.total_hours, last_progress: h.last_progress, contributors: h.contributors, other_hours: h.other_hours,
                next_action: h.next_action, completed: h.completed.slice(0, PHONE_COMPLETED), sessions: h.sessions.slice(0, PHONE_SESSIONS),
              }
            : null,
        };
      }),
      habits: today.habits.map((h) => ({
        id: h.id, title: h.title, logged: h.logged, today: h.logged_today, evidence: h.evidence?.line ?? null,
        cadence: h.frequency ? `${h.frequency} per ${h.frequency_horizon ?? "day"}` : null,
        history: (() => {
          const x = habitHistory.get(h.id);
          return x ? { frequency: x.frequency, horizon: x.horizon, evidence: x.evidence, progress: x.progress, days: x.days, weeks: x.weeks } : null;
        })(),
      })),
      recent: today.actual.filter((b) => b.committed && b.t_end).sort((a, b) => Date.parse(b.t_end!) - Date.parse(a.t_end!))
        .slice(0, 12).map((b) => ({ id: b.id, title: b.intent ?? b.title ?? "Uncategorized", intent: b.intent_id, note: b.title, start: b.t_start, end: b.t_end! })),
      suggestion: next.suggestion,
      context: next.running,
    },
    one: oneFrom(now, { today, needs, pin, brief }),
    brief,
    needs_you: needs.map((n) => ({ id: n.id, title: n.title, note: n.flag_note, flagged_at: n.flagged_at!, google: false })),
    day: {
      wake_start: today.wake_start,
      wake_end: today.wake_end,
      remaining_s: today.remaining_s,
      remaining_fraction: today.remaining_fraction,
      running: r ? { title: r.intent === "Uncategorized" && r.title ? r.title : runningName(r), note: r.title, intent_id: r.intent_id, start: r.t_start, paused: r.paused_at !== null, paused_at: r.paused_at } : null,
      events: today.planned
        .filter((e) => !e.all_day && Date.parse(e.t_end) > now.getTime())
        .slice(0, HOME_EVENTS)
        .map((e) => ({ title: e.title ?? "(no title)", start: e.t_start, end: e.t_end })),
    },
    agent_queue: queue,
    weather: conditions,
  };
}

/** How many open tasks /device/tasks lists. */
const TASKS = 100;

export interface DeviceTasks {
  now: string;
  timezone: string;
  today: string;
  /** Every open task, including those past the cap. */
  open: number;
  /** The open tasks as the web's Today lists them in Due soon, at most TASKS. */
  tasks: PhoneTaskRow[];
  /** The tasks marked done today, as the web's Due soon draws them struck through under the open ones. */
  done_today: PhoneTaskRow[];
}

/** A task row with the `google` flag the installed phone app still requires; always false (see `DeviceHome.needs_you`). */
type PhoneTaskRow = TaskRow & { google: false };
const forPhone = (t: TaskRow): PhoneTaskRow => ({ ...t, google: false });

/** The phone's Tasks: the open tasks and those done today, from the same functions as the web's Today. */
export async function deviceTasks(now = clockNow()): Promise<DeviceTasks> {
  const today = localYmd(env.LOR_TZ, now);
  const { nodes } = await getGraph(sql, now);
  const all = openTasks(nodes);
  const done = await doneTodayTasks(sql, nodes, today);
  return { now: now.toISOString(), timezone: env.LOR_TZ, today, open: all.length, tasks: all.slice(0, TASKS).map(forPhone), done_today: done.map(forPhone) };
}

/** How many people each list of /device/people carries, and how far ahead a birthday counts. */
const PEOPLE = 30;
const BIRTHDAY_WINDOW = 30;

export interface DevicePerson {
  id: string;
  name: string;
  kind: string;
  last_at: string | null;
  last_via: Channel | null;
  overdue_by: number | null;
  keep_in_touch_days: number | null;
  birthday_in: number | null;
  turning: number | null;
}

export interface DevicePeople {
  today: string;
  /** Past their keep-in-touch cadence, most overdue first. */
  overdue: DevicePerson[];
  /** A birthday within BIRTHDAY_WINDOW days, soonest first. */
  birthdays: DevicePerson[];
}

/** The phone's People: who to be in touch with, by the web's People filters. No addresses or numbers. */
export async function devicePeople(now = clockNow()): Promise<DevicePeople> {
  const [overdue, birthdays] = await Promise.all([
    listPeople(sql, { filter: "overdue", limit: PEOPLE, now }),
    listPeople(sql, { filter: "birthdays", birthdayWindow: BIRTHDAY_WINDOW, limit: PEOPLE, now }),
  ]);
  const person = (p: (typeof overdue.people)[number]): DevicePerson => ({
    id: p.id, name: p.name, kind: p.kind, last_at: p.last.at, last_via: p.last.via, overdue_by: p.overdue_by,
    keep_in_touch_days: p.keep_in_touch_days, birthday_in: p.birthday_in, turning: p.turning,
  });
  return { today: localYmd(env.LOR_TZ, now), overdue: overdue.people.map(person), birthdays: birthdays.people.map(person) };
}

const TimerBody = z.object({
  action: z.enum(["start", "stop", "pause", "resume", "toggle"]),
  intent_id: z.string().uuid().nullish(),
  title: z.string().max(200).nullish(),
  device: z.string().nullish(),
});

export async function deviceTimer(body: unknown, login: string): Promise<DeviceState> {
  const d = TimerBody.parse(body);
  const who = { via: "ui" as const, sourceRef: d.device ?? null };
  let action = d.action;
  if (action === "toggle") {
    const open = await sql`SELECT 1 FROM time_block WHERE t_end IS NULL`;
    action = open.length > 0 ? "stop" : "start";
  }
  if (action === "start") await startManualBlock(sql, { intentId: d.intent_id ?? (await systemIntentId(sql, "Uncategorized")), title: d.title }, who);
  else if (action === "stop") await stopRunningBlock(sql, who);
  else if (action === "pause") await pauseRunningBlock(sql);
  else await resumeRunningBlock(sql, who);
  return deviceState(login, d.device ?? null);
}

const CaptureBody = z.object({
  kind: z.enum(["task", "note", "ask"]),
  text: z.string().trim().min(1).max(8000),
  device: z.string().max(64).optional(),
  /** A task's local due date, "2026-12-18", as search's Add read it from the words (lor-uh4l). */
  due: z.string().refine(isYmd, "due must be YYYY-MM-DD").nullish(),
  /** What a task counts toward. */
  parent_id: z.string().uuid().nullish(),
  /** `@agent` in search's Add: a task for the agent, as the dashboard's quick add makes it. */
  assignee: z.enum(["owner", "agent"]).nullish(),
  /** `@Person` in search's Add: waiting on them. */
  waiting_on_id: z.string().uuid().nullish(),
});

export async function deviceCapture(body: unknown) {
  const { kind, text, device, due, parent_id, assignee, waiting_on_id } = CaptureBody.parse(body);
  const who = { via: "ui" as const, sourceRef: device ?? null };
  if (kind === "note") {
    const { page } = await updatePage(sql, { slug: "inbox", append: text, ...who });
    return { slug: page.slug, version: page.head_version };
  }
  const task = await createIntent(sql, {
    type: "task", title: text, assignee: kind === "ask" ? "agent" : (assignee ?? "owner"), queueForAgent: kind === "ask",
    dueAt: due ? localTimeOnDay(env.LOR_TZ, due, "23:59") : null, parentId: parent_id ?? null, waitingOnEntityId: waiting_on_id ?? null,
  }, who);
  return { id: task.id };
}

const TaskBody = z.object({
  id: z.string().uuid(),
  action: z.enum(["done", "reopen", "seen", "queue", "unqueue"]),
  device: z.string().max(64).nullish(),
});

export interface DeviceTask {
  id: string;
  title: string;
  status: string;
  done: boolean;
  assignee: "owner" | "agent";
  queued_at: string | null;
  flagged: boolean;
}

/**
 * A panel's write to a task, through the functions the web's own actions call
 * (taskDoneFn, unflagFn, and Tasks' assign), so their rules and refusals hold.
 * Replies with the task after the write.
 */
export async function deviceTask(body: unknown): Promise<DeviceTask> {
  const d = TaskBody.parse(body);
  if (d.action === "done") await completeTask(sql, d.id, { via: "ui", sourceRef: d.device ?? null });
  else if (d.action === "reopen") await reopenTask(sql, d.id);
  else if (d.action === "seen") await unflagTask(sql, d.id);
  else if (d.action === "queue") await queueTask(sql, d.id);
  else await assignTask(sql, d.id, "owner");
  const [t] = await sql<{ id: string; title: string; status: string; assignee: "owner" | "agent"; queued_at: Date | null; flagged_at: Date | null }[]>`
    SELECT id, title, status::text AS status, assignee, queued_at, flagged_at FROM intent WHERE id = ${d.id}`;
  if (!t) throw new NotFound(`no intent ${d.id}`);
  return {
    id: t.id, title: t.title, status: t.status, done: t.status === "done", assignee: t.assignee,
    queued_at: t.queued_at?.toISOString() ?? null, flagged: t.flagged_at !== null,
  };
}

/**
 * The phone's copy of WhatsApp's nightly backup, still encrypted. Replaces the
 * last one (only the newest is kept); the whatsapp_import job reads it.
 */
export async function receiveWhatsappBackup(body: ReadableStream<Uint8Array> | null, device: string | null): Promise<{ bytes: number }> {
  if (!body) throw new BadInput("expected the backup file as the request body");
  if (!device || !/^[a-z0-9-]{1,64}$/.test(device)) throw new BadInput("expected ?device=<the phone's name>");
  mkdirSync(env.LOR_WHATSAPP_DIR, { recursive: true });
  const final = path.join(env.LOR_WHATSAPP_DIR, BACKUP_FILE);
  const partial = `${final}.partial`;
  let bytes = 0;
  const counted = Readable.fromWeb(body as WebReadableStream<Uint8Array>).on("data", (c: Buffer) => (bytes += c.length));
  try {
    await pipeline(counted, createWriteStream(partial, { mode: 0o600 }));
  } catch (err) {
    rmSync(partial, { force: true });
    throw err;
  }
  if (bytes < 64) {
    rmSync(partial, { force: true });
    throw new BadInput("the upload is too small to be a WhatsApp backup");
  }
  renameSync(partial, final);
  noteUploader(device);
  return { bytes };
}

/**
 * `GET /device/search?q=`: the launcher's LoR results (lor-uh4l), as the dashboard's search finds
 * them, without the record. Reads only; each action is a separate write the owner taps.
 */
export async function deviceSearch(q: string | null) {
  const query = (q ?? "").slice(0, 200);
  return find(sql, query, { limit: 8 });
}
