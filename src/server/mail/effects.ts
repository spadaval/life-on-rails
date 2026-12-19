// Mail acknowledgements and effects are separate facts. A run may die between
// them. Keep receipts in observations, with the Gmail ID and writing thread,
// so a fresh run cannot silently repeat an effect. No mailbox bodies are stored.
import type { Sql, Tx } from "../../db/client.js";
import { uuidv7 } from "../../shared/ids.js";
import { clockNow } from "../clock.js";
import { BadInput, Refused } from "../errors.js";
import { recordObservation, stableId } from "../observations.js";

export interface MailEffect {
  id: string;
  thread: string;
  kind: string;
  state: "uncertain" | "complete";
  at: string;
  result?: { id: string };
  released?: { thread: string; note: string; at: string };
}

interface Receipt { gmail_id: string; effects: MailEffect[] }

async function receipt(db: Tx, gmailId: string): Promise<Receipt> {
  const [row] = await db<{ payload: Receipt }[]>`SELECT payload FROM observation WHERE id = ${stableId("mail-effects", gmailId)}`;
  return row?.payload ?? { gmail_id: gmailId, effects: [] };
}

async function save(db: Tx, value: Receipt): Promise<void> {
  const id = stableId("mail-effects", value.gmail_id);
  const now = clockNow();
  await recordObservation(db, { id, source: "agent", device: "mail", title: `Mail effects: ${value.gmail_id}`,
    tStart: now, tEnd: now, payload: { kind: "mail_effects", ...value } });
  // Explicit update: two writes can share a timestamp; observation extension
  // semantics must not decide whether a receipt is durable.
  await db`UPDATE observation SET payload = ${db.json({ kind: "mail_effects", ...value } as never)} WHERE id = ${id}`;
}

async function lockArrival(db: Tx, gmailId: string): Promise<void> {
  const rows = await db`SELECT id FROM observation WHERE source = 'gmail' AND payload->>'gmail_id' = ${gmailId} FOR UPDATE`;
  if (!rows.length) throw new BadInput(`no mail arrival ${gmailId}`);
  const queued = await db`SELECT 1 FROM wake_queue WHERE observation_ids && ${rows.map(r => r.id)}::uuid[]`;
  if (!queued.length) throw new Refused("mail-not-pending", `mail ${gmailId} is no longer queued`);
}

/** Register the actual run before launching its model, not by a prompt promise. */
export async function beginMailRun(db: Sql, thread: string, gmailIds: string[]): Promise<{ registered: boolean }> {
  const ids = [...new Set(gmailIds)];
  return db.begin(async tx => {
    for (const id of [...ids].sort()) await lockArrival(tx, id);
    const result = await recordObservation(tx, {
      id: stableId("mail-run", thread), source: "agent", device: "mail", title: "Mail run", tStart: clockNow(),
      payload: { kind: "mail_run", thread, gmail_ids: ids },
    });
    return { registered: result.inserted };
  });
}

export interface MailProvenance { thread: string; mail_id?: string | null }

/** Local effects and receipts share a transaction. External sends reserve a
 * receipt first: the transport offers no idempotency key or delivery lookup.
 * An error or process death therefore leaves uncertainty, never a retry grant.
 */
export async function mailEffect<T extends { id: string }>(
  db: Sql, who: MailProvenance, kind: string, write: (tx: Tx, beforeSend?: () => Promise<void>) => Promise<T>, external = false,
): Promise<T> {
  const [run] = await db<{ payload: { gmail_ids: string[] } }[]>`SELECT payload FROM observation WHERE id = ${stableId("mail-run", who.thread)}`;
  if (run && !who.mail_id) throw new Refused("mail-id-required", "this is a mail run: pass --mail <gmail_id> for each message or task write");
  if (!who.mail_id) {
    if (external) return write(db);
    return (await db.begin(async tx => ({ result: await write(tx) }))).result;
  }
  const gmailId = who.mail_id;
  if (run && !run.payload.gmail_ids.includes(gmailId)) throw new Refused("mail-outside-batch", `mail ${gmailId} was not in this run's batch`);
  const effect: MailEffect = { id: uuidv7(), thread: who.thread, kind, state: external ? "uncertain" : "complete", at: clockNow().toISOString() };
  const commit = () => db.begin(async tx => {
    await lockArrival(tx, gmailId);
    const value = await receipt(tx, gmailId);
    if (value.effects.some(e => !e.released && (e.thread !== who.thread || e.state === "uncertain"))) {
      throw new Refused("mail-recovery-required", `mail ${gmailId} already has an effect; inspect lor mail pending before acknowledging or explicitly releasing it`);
    }
    const result = external ? null : await write(tx);
    if (result) effect.result = { id: result.id };
    value.effects.push(effect);
    await save(tx, value);
    return { result };
  });
  if (!external) return (await commit()).result!;
  // sendMessage calls this after its local preflight and immediately before
  // the first transport send. A missing configuration/file has no effect and
  // must remain eligible for automatic retry.
  const sent = await write(db, async () => { await commit(); });
  await db.begin(async tx => {
    await lockArrival(tx, gmailId);
    const value = await receipt(tx, gmailId);
    const saved = value.effects.find(e => e.id === effect.id)!;
    saved.state = "complete";
    saved.result = { id: sent.id };
    await save(tx, value);
  });
  return sent;
}

export interface MailRecovery { gmail_id: string; observation_id: string; effects: MailEffect[] }

export async function mailRecovery(db: Tx, arrivals: { id: string; gmail_id: string }[]): Promise<MailRecovery[]> {
  if (!arrivals.length) return [];
  const rows = await db<{ payload: Receipt }[]>`SELECT payload FROM observation
    WHERE id = ANY(${arrivals.map(o => stableId("mail-effects", o.gmail_id))}::uuid[])`;
  const held: MailRecovery[] = [];
  for (const arrival of arrivals) {
    const effects = rows.find(r => r.payload.gmail_id === arrival.gmail_id)?.payload.effects.filter(e => !e.released) ?? [];
    if (!effects.length) continue;
    held.push({ gmail_id: arrival.gmail_id, observation_id: arrival.id, effects });
  }
  return held;
}

/** The serialized timer calls this before starting the next model. Merely
 * inspecting the queue while a healthy run finishes must never post an alert. */
export async function notifyHeldMail(db: Sql, thread: string): Promise<{ notified: number }> {
  if (thread !== "runner:mail") throw new Refused("mail-runner-only", "only the mail timer announces held arrivals");
  return db.begin(async tx => {
    const arrivals = await tx<{ id: string; gmail_id: string }[]>`SELECT o.id, o.payload->>'gmail_id' AS gmail_id
      FROM observation o WHERE o.source = 'gmail'
      AND o.id IN (SELECT unnest(observation_ids) FROM wake_queue)
      ORDER BY o.payload->>'gmail_id' FOR UPDATE`;
    let notified = 0;
    for (const hold of await mailRecovery(tx, arrivals)) {
      const notice = await recordObservation(tx, {
        id: stableId("mail-recovery", hold.effects[0]!.id), source: "channel", device: "app", title: "Mail recovery needed", tStart: clockNow(),
        payload: { kind: "channel", direction: "out", thread, text:
          `Mail ${hold.gmail_id} has a recorded message or task change but no acknowledgement. Automatic replay is held. Inspect the earlier run and any WhatsApp delivery before resuming. Recovery details: lor mail pending.`, file: null, intent_id: null },
      });
      if (notice.inserted) notified++;
    }
    return { notified };
  });
}

export async function refuseMailModel(db: Tx, thread: string): Promise<void> {
  const [run] = await db`SELECT 1 FROM observation WHERE id = ${stableId("mail-run", thread)}`;
  if (run) throw new Refused("mail-run-active", "a mail run cannot release or acknowledge queued arrivals");
}

/** An operator has inspected the effects. Retain their history and the reason. */
export async function releaseMail(db: Sql, observationId: string, thread: string, note: string): Promise<{ released: number }> {
  return db.begin(async tx => {
    await refuseMailModel(tx, thread);
    if (thread === "runner:mail") throw new Refused("mail-retry-manual", "only an operator may release mail for retry");
    const [arrival] = await tx<{ payload: { gmail_id: string } }[]>`SELECT payload FROM observation WHERE id = ${observationId} AND source = 'gmail' FOR UPDATE`;
    if (!arrival) throw new BadInput("not a Gmail observation");
    await lockArrival(tx, arrival.payload.gmail_id);
    const value = await receipt(tx, arrival.payload.gmail_id);
    const active = value.effects.filter(e => !e.released);
    for (const effect of active) effect.released = { thread, note, at: clockNow().toISOString() };
    await save(tx, value);
    return { released: active.length };
  });
}
