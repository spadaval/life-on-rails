// Follow-ups are candidates for work, not personal commitments. Only the owner
// endpoints below can promote proposals. A replay cannot revise an old decision.
import { refuseSubjectInstallation } from "../../scripts/subject-boundary.js";
import { z } from "zod";
import type { Sql, Tx } from "../db/client.js";
import { uuidv7 } from "../shared/ids.js";
import { env } from "./env.js";
import { NotFound, Refused } from "./errors.js";
import { clockNow } from "./clock.js";
import { localDayBounds, localYmd } from "../shared/localTime.js";

interface WorkRow {
  id: string;
  origin_key: string;
  source_thread: string | null;
  source_link: string | null;
  project: string | null;
  title: string;
  why: string;
  priority: "high" | "normal" | "low";
  state: "ready" | "running" | "proposed" | "needs_you" | "later" | "dismissed" | "done";
  worker_thread: string | null;
  automatic: boolean;
  history: { action: string; from?: string; text?: string; at: string }[];
  version: number;
  result: string | null;
  created_at: Date;
  updated_at: Date;
  started_at: Date | null;
}

const text = z.string().trim().min(1).max(8000);
const priority = z.enum(["high", "normal", "low"]);
const capture = z
  .object({
    thread: text,
    source_thread: text.max(512),
    source_link: z
      .string()
      .regex(/^t3-thread:\/\/v2\/[^\s]+$/)
      .nullish(),
    key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,95}$/),
    project: text.nullish(),
    title: text.max(240),
    why: text,
    priority: priority.default("normal"),
    state: z.enum(["proposed", "ready", "needs_you", "later"]).default("proposed"),
    basis: z.enum(["requested", "verification", "investigation"]).optional(),
  })
  .refine((d) => d.state !== "ready" || d.basis, "automatic work needs a basis");

export async function captureWork(db: Sql, body: unknown) {
  const d = capture.parse(body);
  const origin = JSON.stringify([d.source_thread, d.key]);
  const [added] = await db<WorkRow[]>`INSERT INTO assistant_work
      (id,origin_key,source_thread,source_link,project,title,why,priority,state,automatic,history)
    VALUES (${uuidv7()},${origin},${d.source_thread},${d.source_link ?? null},${d.project ?? null},
      ${d.title},${d.why},${d.priority},${d.state},${d.state === "ready"},
      ${db.json([{ action: "capture", by: d.thread, basis: d.basis ?? null, state: d.state, at: clockNow().toISOString() }])})
    ON CONFLICT (origin_key) DO NOTHING RETURNING *`;
  return added ?? (await db<WorkRow[]>`SELECT * FROM assistant_work WHERE origin_key=${origin}`)[0]!;
}

export async function workList(db: Tx, all = false) {
  return db<WorkRow[]>`SELECT * FROM assistant_work
    WHERE ${all} OR state NOT IN ('done','dismissed') OR updated_at >= now() - interval '30 days'
    ORDER BY CASE priority WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, created_at,id`;
}

const base = { id: z.string().uuid(), version: z.number().int().positive() };
const decision = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("approve") }),
  z.object({ ...base, action: z.literal("later") }),
  z.object({ ...base, action: z.literal("dismiss") }),
  z.object({ ...base, action: z.literal("answer"), text }),
  z.object({ ...base, action: z.literal("priority"), priority }),
]);
const conflict = () => new Refused("work-changed", "This work has changed. Refresh before deciding.");

export async function decideWork(db: Sql, body: unknown) {
  const d = decision.parse(body);
  await db.begin(async (tx) => {
    // Lock task first, matching the order of the task projection trigger.
    const [task] = await tx`SELECT status FROM intent WHERE id=${d.id} FOR UPDATE`;
    const [w] = await tx<WorkRow[]>`SELECT * FROM assistant_work WHERE id=${d.id} FOR UPDATE`;
    if (!w) throw new NotFound("No such work");
    if (w.version !== d.version || !["proposed", "needs_you", "ready", "later"].includes(w.state)) throw conflict();
    if (d.action === "approve" && !["proposed", "later"].includes(w.state)) throw conflict();
    if (d.action === "answer" && w.state !== "needs_you") throw conflict();
    if (d.action === "later" && w.state === "later") throw conflict();
    const restoreQuestion =
      w.state === "later" &&
      d.action === "approve" &&
      w.history.findLast((e: { action: string }) => e.action === "later")?.from === "needs_you";
    const state = restoreQuestion
      ? "needs_you"
      : d.action === "priority"
        ? w.state
        : d.action === "dismiss"
          ? "dismissed"
          : d.action === "later"
            ? "later"
            : "ready";
    if (task && d.action !== "priority") {
      if (!["active", "waiting", "later"].includes(task.status)) throw conflict();
      await tx`UPDATE intent SET assignee=${state === "ready" ? "agent" : "owner"}, thread_ref=NULL,
        status=CASE WHEN status='later' AND ${state === "ready"} THEN 'active'::intent_status ELSE status END,
        queued_at=${state === "ready" ? clockNow() : null}, updated_at=now() WHERE id=${d.id}`;
    }
    const change = { ...d, from: w.state, by: "owner", at: clockNow().toISOString() };
    await tx`UPDATE assistant_work SET state=${state}, updated_at=now(),version=version+1,
      priority=${d.action === "priority" ? d.priority : w.priority},
      automatic=${d.action === "priority" && w.automatic},
      history=history || ${tx.json([change])} WHERE id=${d.id}`;
  });
}

export const AUTO_PER_DAY = 3;

// A worker must call begin before doing anything. Its version is the ticket:
// even two T3 deliveries of the same prompt cannot both start the work.
export async function reserveWork(db: Sql) {
  await refuseSubjectInstallation(db);
  const now = clockNow();
  const day = localDayBounds(env.LOR_TZ, localYmd(env.LOR_TZ, now));
  return db.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(1120112)`;
    const [w] = await tx`SELECT id,title,version FROM assistant_work
      WHERE state='ready' AND (source_thread IS NOT NULL OR EXISTS (
        SELECT 1 FROM intent WHERE id=assistant_work.id AND queued_at IS NOT NULL
          AND assignee='agent' AND status IN ('active','waiting')
      )) AND (NOT automatic OR
       (SELECT count(*) FROM assistant_work WHERE started_at >= ${day.start} AND started_at < ${day.end}) < ${AUTO_PER_DAY})
      ORDER BY CASE priority WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, created_at,id
      LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if (!w) return null;
    const [reserved] = await tx`UPDATE assistant_work SET state='running',worker_thread=NULL,
      history=history || jsonb_build_array(jsonb_build_object('action',CASE WHEN automatic THEN 'auto-start' ELSE 'start' END,'at',now())),
      started_at=CASE WHEN automatic THEN ${now} ELSE started_at END,updated_at=${now},version=version+1 WHERE id=${w.id} RETURNING id,title,version`;
    return reserved!;
  });
}

const worker = z.object({ thread: text, id: z.string().uuid(), version: z.number().int().positive() });
export async function beginWork(db: Sql, body: unknown) {
  await refuseSubjectInstallation(db);
  const d = worker.parse(body);
  return db.begin(async (tx) => {
    const [task] = await tx`SELECT id FROM intent WHERE id=${d.id} FOR UPDATE`;
    const [w] = await tx<WorkRow[]>`UPDATE assistant_work SET worker_thread=${d.thread},updated_at=now()
      WHERE id=${d.id} AND state='running' AND worker_thread IS NULL AND version=${d.version}
        AND (source_thread IS NOT NULL OR ${!!task}) RETURNING *`;
    if (!w) throw conflict();
    if (task) await tx`UPDATE intent SET queued_at=NULL,thread_ref=${d.thread},updated_at=now() WHERE id=${d.id}`;
    return { ...w, task_id: task?.id ?? null };
  });
}

export async function reportWork(db: Sql, body: unknown) {
  const d = worker
    .omit({ version: true })
    .extend({ action: z.enum(["finish", "ask", "interrupted"]), text, version: z.number().int().positive().optional() })
    .parse(body);
  return db.begin(async (tx) => {
    const [task] = await tx`SELECT id FROM intent WHERE id=${d.id} FOR UPDATE`;
    const [w] = await tx<WorkRow[]>`SELECT * FROM assistant_work WHERE id=${d.id} FOR UPDATE`;
    if (!w) throw new NotFound("No such work");
    if (d.action === "interrupted") {
      // The runner checks after --wait. Never overwrite a result or a newer run.
      if (w.state !== "running" || w.version !== d.version) return { changed: false };
    } else if (w.state !== "running" || w.worker_thread !== d.thread) throw conflict();
    const done = d.action === "finish";
    if (task && done) {
      await tx`INSERT INTO commitment (id,kind,intent_id,t,memo,via,source_ref)
        VALUES (${uuidv7()},'task_done',${d.id},${clockNow()},${d.text},'agent',${d.thread})`;
      await tx`UPDATE intent SET status='done',queued_at=NULL,flagged_at=NULL,flag_note=NULL,updated_at=now() WHERE id=${d.id}`;
    }
    if (task && !done) await tx`UPDATE intent SET queued_at=NULL,assignee='owner',updated_at=now() WHERE id=${d.id}`;
    await tx`UPDATE assistant_work SET state=${done ? "done" : "needs_you"},result=${d.text},
      history=history || ${tx.json([{ ...d, at: clockNow().toISOString() }])},version=version+1,updated_at=now()
      WHERE id=${d.id}`;
    return { changed: true };
  });
}
