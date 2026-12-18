import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sql } from "../../db/client.js";
import { isYmd, localTimeOnDay, localYmd } from "../../shared/localTime.js";
import { env } from "../env.js";
import { BadInput } from "../errors.js";
import { getGraph, getProjectCards } from "../graph.js";
import {
  EVIDENCE_SOURCES, INTENT_STATUSES, INTENT_TYPES, LINK_KINDS, assignTask, queueTask, commitHabit, commitMetric, completeNextStep, completeTask, createIntent,
  deleteIntent, getIntent, linkIntents, removeHabitLog, reopenTask, resetVisibility, unflagTask, unlinkIntents, updateIntent,
} from "../intents.js";
import { entityNames } from "../memory/entities.js";
import { habitLogRows } from "../habitEvidence.js";
import { intentHistory } from "../history.js";
import { clockNow } from "../clock.js";

const ui = { via: "ui" as const };
const Id = z.object({ id: z.string().uuid() });
const num = z.number().nullable().optional();

export const getGraphFn = createServerFn({ method: "GET" }).handler(async () => {
  const now = clockNow();
  const [graph, entities, habits] = await Promise.all([getGraph(sql, now), entityNames(sql), habitLogRows(sql, now, "unarchived")]);
  const logs = Object.fromEntries(habits.map(({ id, logged, logged_today }) => [id, { logged, logged_today }]));
  return { logs, nodes: graph.nodes, cards: await getProjectCards(sql, graph), entities: entities.map((e) => ({ id: e.id, name: e.name })), today: localYmd(env.LOR_TZ, now) };
});

/** What quick add needs from any screen: today, what a task can count toward, and who it can wait on. */
export const getQuickAddFn = createServerFn({ method: "GET" }).handler(async () => {
  const [parents, entities] = await Promise.all([
    sql<{ id: string; name: string; type: string }[]>`
      SELECT id, title AS name, type FROM intent
      WHERE NOT system AND type IN ('goal', 'project', 'habit') AND status IN ('active', 'waiting') ORDER BY lower(title)`,
    entityNames(sql),
  ]);
  return {
    today: localYmd(env.LOR_TZ, clockNow()),
    parents: parents.map((p) => ({ ...p })),
    people: entities.map((e) => ({ id: e.id, name: e.name })),
  };
});

const IntentForm = z.object({
  id: z.string().uuid().optional(),
  type: z.enum(INTENT_TYPES),
  title: z.string(),
  description: z.string().nullable().optional(),
  status: z.enum(INTENT_STATUSES).optional(),
  weight: z.number().optional(),
  weeklyHourTarget: num,
  frequency: num,
  frequencyHorizon: z.enum(["day", "week"]).optional(),
  /** Habits: the sensor shown beside it; null reads it from the title. */
  evidenceSource: z.enum(EVIDENCE_SOURCES).nullable().optional(),
  metricMin: num,
  metricMax: num,
  estimateHours: num,
  /** A local date, "2026-10-20", or empty. */
  dueAt: z.string().nullable().optional(),
  waitingOnEntityId: z.string().uuid().nullable().optional(),
  assignee: z.enum(["owner", "agent"]).optional(),
  parentId: z.string().uuid().nullable().optional(),
});

function checkYmd(value: string): string {
  if (!isYmd(value)) throw new BadInput("a date must be YYYY-MM-DD");
  return value;
}

/** A local calendar date means the end of that day in the owner's zone. */
function parseDue(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (!value) return null;
  if (!isYmd(value)) throw new BadInput("due date must be YYYY-MM-DD");
  return localTimeOnDay(env.LOR_TZ, value, "23:59");
}

export const saveIntentFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => IntentForm.parse(d))
  .handler(async ({ data }) => {
    const { id, type, parentId, dueAt, ...rest } = data;
    const due = parseDue(dueAt);
    if (id) {
      const saved = await updateIntent(sql, id, { ...rest, ...(due !== undefined ? { dueAt: due } : {}) });
      return { id: saved.id };
    }
    const created = await createIntent(sql, { type, ...rest, dueAt: due ?? null, parentId }, ui);
    return { id: created.id };
  });

/** A project card's two sentences, edited in place. A field left out stays as it is; blank clears it. */
export const projectStepsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), lastChange: z.string().nullable().optional(), nextStep: z.string().nullable().optional() }).parse(d))
  .handler(async ({ data }) => {
    await updateIntent(sql, data.id, {
      ...(data.lastChange !== undefined ? { lastChangeSummary: data.lastChange } : {}),
      ...(data.nextStep !== undefined ? { nextStepSummary: data.nextStep } : {}),
    });
    return { ok: true };
  });

/** The written next step is done: it becomes the last change. */
export const stepDoneFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), expectedText: z.string().optional() }).parse(d))
  .handler(async ({ data }) => {
    await completeNextStep(sql, data.id, data.expectedText);
    return { ok: true };
  });

export const deleteIntentFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => Id.parse(d))
  .handler(async ({ data }) => deleteIntent(sql, data.id));

const BulkOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("done") }),
  z.object({ op: z.literal("due"), due: z.string().nullable() }),
  z.object({ op: z.literal("later"), until: z.string().nullable() }),
  z.object({ op: z.literal("active") }),
  z.object({ op: z.literal("assign"), assignee: z.enum(["owner", "agent"]) }),
  z.object({ op: z.literal("parent"), parentId: z.string().uuid().nullable() }),
  z.object({ op: z.literal("delete") }),
]);

/**
 * One action over several tasks. An id that is not a task is skipped, and counted as skipped.
 */
export const bulkTasksFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1), action: BulkOp }).parse(d))
  .handler(async ({ data }) => {
    const a = data.action;
    let changed = 0;
    let skipped = 0;
    for (const id of data.ids) {
      const t = await getIntent(sql, id);
      if (t.type !== "task") {
        skipped++;
        continue;
      }
      if (a.op === "done") {
        if (t.status !== "done") await completeTask(sql, id, ui);
      } else if (a.op === "due") await updateIntent(sql, id, { dueAt: parseDue(a.due) ?? null });
      else if (a.op === "later" || a.op === "active") {
        // A done task is opened the way its checkbox opens it, so its done commitment goes too.
        if (t.status === "done") await reopenTask(sql, id);
        if (a.op === "later") await updateIntent(sql, id, { status: "later", snoozedUntil: a.until ? localTimeOnDay(env.LOR_TZ, checkYmd(a.until), "00:00") : null });
        else if (t.waiting_on_entity_id) await updateIntent(sql, id, { status: "waiting" });
        else if (t.status !== "done") await updateIntent(sql, id, { status: "active" });
      }
      else if (a.op === "assign") await (a.assignee === "agent" ? queueTask(sql, id) : assignTask(sql, id, a.assignee));
      else if (a.op === "parent") {
        const links = await sql<{ id: string }[]>`
          SELECT l.id FROM intent_link l JOIN intent p ON p.id = l.to_id WHERE l.from_id = ${id} AND l.kind = 'measures'`;
        for (const l of links) await unlinkIntents(sql, l.id);
        if (a.parentId) await linkIntents(sql, { fromId: id, toId: a.parentId, kind: "measures" }, ui);
      } else await deleteIntent(sql, id);
      changed++;
    }
    return { changed, skipped };
  });

/** Ask Agent from search (lor-uh4l): a task in the agent's queue for its next run, as the phone's capture `ask` makes. */
export const askAgentFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ text: z.string().trim().min(1).max(8000) }).parse(d))
  .handler(async ({ data }) => {
    const task = await createIntent(sql, { type: "task", title: data.text, assignee: "agent", queueForAgent: true }, ui);
    return { id: task.id };
  });

export const linkFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ fromId: z.string().uuid(), toId: z.string().uuid(), kind: z.enum(LINK_KINDS) }).parse(d))
  .handler(async ({ data }) => linkIntents(sql, data, ui));

export const unlinkFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => Id.parse(d))
  .handler(async ({ data }) => {
    await unlinkIntents(sql, data.id);
    return { ok: true };
  });

export const taskDoneFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), done: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    if (data.done) await completeTask(sql, data.id, ui);
    else await reopenTask(sql, data.id);
    return { ok: true };
  });

export const unflagFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    await unflagTask(sql, data.id);
    return { ok: true };
  });

export const assignFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), assignee: z.enum(["owner", "agent"]) }).parse(d))
  .handler(async ({ data }) => {
    await (data.assignee === "agent" ? queueTask(sql, data.id) : assignTask(sql, data.id, data.assignee));
    return { ok: true };
  });

/** Log a habit for today, or for an earlier local day the owner missed logging. */
export const habitFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), date: z.string().optional() }).parse(d))
  .handler(async ({ data }) => commitHabit(sql, data.id, { ...ui, date: data.date ? checkYmd(data.date) : undefined }));

/** Take back a wrong habit log: one by id, or the latest on a local day. */
export const habitRemoveFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.union([z.object({ id: z.string().uuid(), commitmentId: z.string().uuid() }), z.object({ id: z.string().uuid(), date: z.string() })]).parse(d))
  .handler(async ({ data }) => removeHabitLog(sql, data.id, "commitmentId" in data ? { commitmentId: data.commitmentId } : { date: checkYmd(data.date) }));

/** Four weeks of a goal, project or habit. */
export const intentHistoryFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => Id.parse(d))
  .handler(async ({ data }) => intentHistory(sql, data.id));

export const metricFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), value: z.number() }).parse(d))
  .handler(async ({ data }) => commitMetric(sql, data.id, data.value, ui));

export const resetVisibilityFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ taskIds: z.array(z.string().uuid()).optional() }).parse(d))
  .handler(async ({ data }) => resetVisibility(sql, { alsoTaskIds: data.taskIds }));
