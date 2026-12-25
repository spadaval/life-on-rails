// Follow-up cards: what still needs the owner after a conversation is finished. LoR stores them, T3's
// sidebar shows them and carries the reply. Both sides retry, so every write here can be repeated: a
// create by its origin_key, a reply and its delivery by the reply_id the client made.
import { z } from "zod";
import type { Sql, Tx } from "../db/client.js";
import { uuidv7 } from "../shared/ids.js";
import { clockNow } from "./clock.js";
import { BadInput, NotFound, Refused } from "./errors.js";

export const CARD_KINDS = ["decide", "look", "warning"] as const;
const SETTLED_SHOWN = 200;

interface CardRow {
  id: string;
  origin_key: string | null;
  kind: (typeof CARD_KINDS)[number];
  subject: string;
  body: string;
  links: { label: string; url: string }[];
  project_name: string;
  project_root: string | null;
  t3_environment_id: string | null;
  t3_project_id: string | null;
  t3_thread_id: string | null;
  thread_title: string | null;
  source: "agent" | "settle";
  state: "open" | "settled";
  snoozed_until: Date | null;
  reply_id: string | null;
  reply_text: string | null;
  replied_at: Date | null;
  reply_delivered_at: Date | null;
  reply_thread_id: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  settled_at: Date | null;
}

const iso = (t: Date | null) => t?.toISOString() ?? null;

function toCard(r: CardRow) {
  return {
    id: r.id,
    origin_key: r.origin_key,
    kind: r.kind,
    subject: r.subject,
    body: r.body,
    links: r.links,
    project: { name: r.project_name, root: r.project_root, t3_environment_id: r.t3_environment_id, t3_project_id: r.t3_project_id },
    thread: r.t3_thread_id === null ? null : { t3_environment_id: r.t3_environment_id, id: r.t3_thread_id, title: r.thread_title },
    source: r.source,
    state: r.state,
    snoozed_until: iso(r.snoozed_until),
    reply: r.reply_id === null
      ? null
      : { id: r.reply_id, text: r.reply_text, at: iso(r.replied_at), delivered_at: iso(r.reply_delivered_at), thread_id: r.reply_thread_id },
    created_by: r.created_by,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
    settled_at: iso(r.settled_at),
  };
}

export type Card = ReturnType<typeof toCard>;

// Thread ids are not UUIDs: `mcp:launch:a85a…` and `thread:delegated-task:…` are T3's too.
const ref = z.string().trim().min(1).max(1000);
const Create = z.object({
  kind: z.enum(CARD_KINDS),
  subject: z.string().trim().min(1).max(200).regex(/^[^\r\n]*$/, "must be one line"),
  body: z.string().max(64_000).default(""),
  links: z.array(z.object({ label: z.string().trim().min(1).max(200), url: z.string().trim().min(1).max(4000) })).max(20).default([]),
  project: z.object({ name: z.string().trim().min(1).max(200), root: ref.nullish(), t3_environment_id: ref.nullish(), t3_project_id: ref.nullish() }),
  thread: z.object({ t3_environment_id: ref.nullish(), id: ref, title: z.string().max(1000).nullish() }).nullish(),
  origin_key: ref.nullish(),
  source: z.enum(["agent", "settle"]).default("agent"),
  created_by: ref.nullish(),
});

/** A card whose origin_key exists already is returned as it is now, settled or answered included. */
export async function createCard(db: Sql, body: unknown): Promise<{ card: Card; created: boolean }> {
  const d = Create.parse(body);
  const environment = d.thread?.t3_environment_id ?? d.project.t3_environment_id ?? null;
  if (d.project.t3_environment_id && d.project.t3_environment_id !== environment) {
    throw new BadInput("project and thread name different T3 environments; a card has one");
  }
  const now = clockNow();
  const [added] = await db<CardRow[]>`INSERT INTO follow_up_card
      (id, origin_key, kind, subject, body, links, project_name, project_root, t3_environment_id, t3_project_id,
       t3_thread_id, thread_title, source, created_by, created_at, updated_at)
    VALUES (${uuidv7()}, ${d.origin_key ?? null}, ${d.kind}, ${d.subject}, ${d.body}, ${db.json(d.links)},
      ${d.project.name}, ${d.project.root ?? null}, ${environment}, ${d.project.t3_project_id ?? null},
      ${d.thread?.id ?? null}, ${d.thread?.title ?? null}, ${d.source}, ${d.created_by ?? null}, ${now}, ${now})
    ON CONFLICT (origin_key) DO NOTHING RETURNING *`;
  if (added) return { card: toCard(added), created: true };
  const [existing] = await db<CardRow[]>`SELECT * FROM follow_up_card WHERE origin_key = ${d.origin_key!}`;
  return { card: toCard(existing!), created: false };
}

/** Open cards, oldest first; with `all`, then the latest settled ones, newest first. The cap never hides an open card. */
export async function listCards(db: Tx, o: { all?: boolean; replied?: boolean } = {}): Promise<Card[]> {
  const replied = o.replied ? db`AND reply_id IS NOT NULL` : db``;
  const open = await db<CardRow[]>`SELECT * FROM follow_up_card WHERE state = 'open' ${replied} ORDER BY created_at, id`;
  const settled = o.all
    ? await db<CardRow[]>`SELECT * FROM follow_up_card WHERE state = 'settled' ${replied} ORDER BY settled_at DESC, id DESC LIMIT ${SETTLED_SHOWN}`
    : [];
  return [...open, ...settled].map(toCard);
}

function cardId(id: string): string {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) throw new NotFound(`no card ${JSON.stringify(id)}`);
  return parsed.data;
}

export async function getCard(db: Tx, id: string): Promise<Card> {
  const [row] = await db<CardRow[]>`SELECT * FROM follow_up_card WHERE id = ${cardId(id)}`;
  if (!row) throw new NotFound(`no card ${id}`);
  return toCard(row);
}

/** Lock the card, let `change` say what differs (null: nothing), and write that. */
async function changeCard(db: Sql, id: string, change: (card: CardRow, now: Date) => Partial<CardRow> | null): Promise<Card> {
  return db.begin(async (tx) => {
    const [row] = await tx<CardRow[]>`SELECT * FROM follow_up_card WHERE id = ${cardId(id)} FOR UPDATE`;
    if (!row) throw new NotFound(`no card ${id}`);
    const now = clockNow();
    const changed = change(row, now);
    if (!changed) return toCard(row);
    const [after] = await tx<CardRow[]>`UPDATE follow_up_card SET ${tx({ ...changed, updated_at: now })} WHERE id = ${row.id} RETURNING *`;
    return toCard(after!);
  });
}

const settle = (card: CardRow, now: Date) => ({ state: "settled" as const, snoozed_until: null, settled_at: card.settled_at ?? now });

export async function setCardState(db: Sql, id: string, body: unknown): Promise<Card> {
  const { state } = z.object({ state: z.enum(["open", "settled"]) }).parse(body);
  return changeCard(db, id, (card, now) => {
    if (card.state === state) return null;
    return state === "settled" ? settle(card, now) : { state, settled_at: null };
  });
}

export async function snoozeCard(db: Sql, id: string, body: unknown): Promise<Card> {
  const { until } = z.object({ until: z.string().datetime({ offset: true }).nullable() }).parse(body);
  const to = until === null ? null : new Date(until);
  return changeCard(db, id, (card) => {
    if (card.state === "settled") throw new Refused("card-settled", "this card is settled; reopen it before snoozing it");
    return card.snoozed_until?.getTime() === to?.getTime() ? null : { snoozed_until: to };
  });
}

const ReplyId = z.string().uuid().toLowerCase();

export async function replyToCard(db: Sql, id: string, body: unknown): Promise<Card> {
  const d = z.object({ reply_id: ReplyId, text: z.string().max(64_000).refine((t) => t.trim() !== "", "must not be empty") }).parse(body);
  return changeCard(db, id, (card, now) => {
    if (card.reply_id === d.reply_id) return null;
    // Delivery settles the card, so an open card with a delivered reply has been reopened since.
    if (card.reply_delivered_at && card.state === "settled") {
      throw new Refused("already-replied", "a reply to this card was already delivered; reopen it to reply again");
    }
    return { reply_id: d.reply_id, reply_text: d.text, replied_at: now, reply_delivered_at: null, reply_thread_id: null };
  });
}

export async function markReplyDelivered(db: Sql, id: string, body: unknown): Promise<Card> {
  const d = z.object({ reply_id: ReplyId, thread_id: ref }).parse(body);
  return changeCard(db, id, (card, now) => {
    if (card.reply_id !== d.reply_id) throw new Refused("reply-mismatch", "that is not this card's recorded reply");
    // A late repeat must not settle a card the owner has reopened.
    if (card.reply_delivered_at) return null;
    return { ...settle(card, now), reply_delivered_at: now, reply_thread_id: d.thread_id };
  });
}
