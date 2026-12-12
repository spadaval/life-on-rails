import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sql } from "../../db/client.js";
import { type Ymd, addDays, localTimeOnDay, localYmd } from "../../shared/localTime.js";
import {
  deleteBlock, editBlock, recategorizeBlock, resumeRunningBlock, splitBlock,
  startManualBlock, stopRunningBlock, uncommitBlock, undoBlockChange, type BlockSnapshot,
} from "../attribution/blocks.js";
import { askFromDashboard, channelConfigured, t3Handoff } from "../channel/channel.js";
import { env } from "../env.js";
import { BadInput } from "../errors.js";
import { NON_GOAL_CATEGORIES } from "../../db/seed.js";
import { activeGoals, doneTodayTasks, getGraph, lastTouched, openTasks } from "../graph.js";
import { needsOwner, pickableIntents, recentIntents } from "../intents.js";
import { resolveDate } from "../memory/day.js";
import { dayTimeline } from "../memory/timeline.js";
import { getToday } from "../today.js";
import { clockNow } from "../clock.js";

const ui = { via: "ui" as const };
const Hm = z.string().regex(/^\d{2}:\d{2}$/);
const DateInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function dayRecord(date: Ymd) {
  const page = (await sql<{ slug: string; body: string }[]>`SELECT slug, body FROM page WHERE slug = ${`days/${date}`}`)[0] ?? null;
  return { page, timeline: await dayTimeline(sql, date) };
}

/** A wall-clock time on the day being viewed; an early-morning time before the day's blocks means the next day. */
function onDay(date: Ymd, hm: string): Date {
  return localTimeOnDay(env.LOR_TZ, date, hm);
}

export const getTodayFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ date: z.string().optional(), obs: z.string().uuid().optional() }).parse(d ?? {}))
  .handler(async ({ data }) => {
    const now = clockNow();
    // A link to one record opens the day it happened on.
    const at = data.obs && !data.date ? (await sql<{ t_start: Date }[]>`SELECT t_start FROM observation WHERE id = ${data.obs}`)[0]?.t_start : undefined;
    const date = at ? localYmd(env.LOR_TZ, at) : resolveDate(data.date, now);
    const [today, graph] = await Promise.all([getToday(sql, date, now), getGraph(sql, now)]);
    const doneToday = await doneTodayTasks(sql, graph.nodes, date);
    const goals = activeGoals(graph.nodes);
    const touched = await lastTouched(sql, graph, goals.map((g) => g.id), now);
    return {
      today,
      intents: await pickableIntents(sql),
      recent: await recentIntents(sql),
      // Every active goal as facts: committed hours in the last seven days, the target when it has one, and when it was last touched.
      goals: goals.map((n) => ({ id: n.id, title: n.title, hours: n.week_hours, target: n.weekly_hour_target, last_touched: touched.get(n.id) ?? null })),
      // Open tasks by due date, then those finished today, so a mis-tap can be taken back.
      tasks: [
        ...openTasks(graph.nodes).map((t) => ({ ...t, done: false })),
        ...doneToday.map((t) => ({ ...t, done: true })),
      ],
      brief: (await sql<{ body: string }[]>`SELECT body FROM page WHERE slug = ${`briefs/${date}`}`)[0]?.body ?? null,
      needsYou: (await needsOwner(sql)).map((n) => ({ id: n.id, title: n.title, note: n.flag_note ?? "" })),
      yesterday: addDays(localYmd(env.LOR_TZ, now), -1),
      // A day gone by: what the nightly run wrote about it, and everything recorded on it.
      record: today.is_today ? null : await dayRecord(date),
    };
  });

/** What the timer control's picker offers: everything time can go to, what it last went to, and the non-goal categories. */
export const timerOptionsFn = createServerFn({ method: "GET" }).handler(async () => {
  const intents = await pickableIntents(sql);
  const order = NON_GOAL_CATEGORIES.map((c) => c.title as string);
  return {
    intents,
    recent: await recentIntents(sql),
    categories: intents.filter((i) => i.type === "system" && order.includes(i.title)).sort((a, b) => order.indexOf(a.title) - order.indexOf(b.title)),
  };
});

/**
 * The web timer's three moves. `start` while a timer runs is a switch: the running block closes (and counts, if it ran
 * a minute) and the new one opens in the same transaction. `resume` is here only so a timer paused from the phone can
 * be picked up; the web control does not pause.
 */
export const timerFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("stop"), blockId: z.string().uuid() }),
      z.object({ action: z.literal("start"), intentId: z.string().uuid().nullable().optional(), title: z.string().max(200).nullable().optional() }),
      z.object({ action: z.literal("resume") }),
    ]).parse(d),
  )
  .handler(async ({ data }) => {
    if (data.action === "stop") {
      const { undo, changed } = await stopRunningBlock(sql, ui, clockNow(), data.blockId);
      return { ok: !changed, undo, changed: !!changed };
    }
    if (data.action === "start") await startManualBlock(sql, { intentId: data.intentId, title: data.title }, ui);
    else await resumeRunningBlock(sql, ui);
    return { ok: true, undo: null };
  });

export const recategorizeFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ blockId: z.string().uuid(), intentId: z.string().uuid(), rememberTitle: z.boolean().optional(), remember: z.boolean().optional() }).parse(d))
  .handler(async ({ data }) => {
    await recategorizeBlock(sql, data.blockId, data.intentId, ui, { rememberTitle: data.rememberTitle, remember: data.remember });
    return { ok: true };
  });

export const uncommitFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ blockId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    await uncommitBlock(sql, data.blockId);
    return { ok: true };
  });

export const editBlockFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ blockId: z.string().uuid(), date: DateInput, start: Hm.optional(), end: Hm.optional() }).parse(d))
  .handler(async ({ data }) => {
    const tStart = data.start ? onDay(data.date, data.start) : undefined;
    let tEnd = data.end ? onDay(data.date, data.end) : undefined;
    // "23:00 to 00:30" ends on the next day.
    if (tStart && tEnd && tEnd.getTime() <= tStart.getTime()) tEnd = onDay(addDays(data.date, 1), data.end!);
    if (!tStart && !tEnd) throw new BadInput("nothing to change");
    await editBlock(sql, data.blockId, { tStart, tEnd });
    return { ok: true };
  });

export const splitBlockFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ blockId: z.string().uuid(), date: DateInput, at: Hm }).parse(d))
  .handler(async ({ data }) => splitBlock(sql, data.blockId, onDay(data.date, data.at)));

export const deleteBlockFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ blockId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    return { ok: true, undo: await deleteBlock(sql, data.blockId) };
  });

const snapshotRowSchema = z.record(z.string(), z.unknown());
export const blockSnapshotSchema = z.object({
  block: snapshotRowSchema.and(z.object({ id: z.string().uuid() })),
  proposals: z.array(snapshotRowSchema).optional(),
  commitments: z.array(snapshotRowSchema),
  links: z.array(snapshotRowSchema),
  after: snapshotRowSchema.nullable(),
  exclusions: z.array(z.string().uuid()).optional(),
  inference: z.array(snapshotRowSchema).optional(),
});

/** Put back what a stop or a delete changed, from the snapshot that call returned. */
export const undoBlockFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => blockSnapshotSchema.parse(d) as BlockSnapshot)
  .handler(async ({ data }) => {
    await undoBlockChange(sql, data);
    return { ok: true };
  });

export const askAgentFn = createServerFn({ method: "POST" })
  .validator(z.object({ text: z.string().trim().min(1), about: z.string().nullish() }))
  .handler(async ({ data }) => {
    if (!channelConfigured()) throw new BadInput("the agent's channel is not set up");
    await askFromDashboard(sql, t3Handoff, data.text, data.about);
    return { ok: true };
  });
