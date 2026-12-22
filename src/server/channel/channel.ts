// The owner's channel to the agent. LoR carries it; the conversation lives in
// one T3 thread. Every message, either way, is an observation (kind `channel`),
// which is also the history the agent searches when compaction has taken it.
// In-app inbox (`device = 'app'`) is the default; WhatsApp (`device = 'whatsapp'`)
// is preserved as an explicit fallback, phone-down emergency, and inbound bridge.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Sql, Tx } from "../../db/client.js";
import { localHm, localYmd } from "../../shared/localTime.js";
import { type ReplyRef, type SentEarlier, splitMessage, wrapInbound } from "../../shared/channel.js";
import { env } from "../env.js";
import { BadInput, NotFound, Refused } from "../errors.js";
import { errorMessage, log } from "../log.js";
import { recordObservation, stableId } from "../observations.js";
import { type ChannelPort, type InboundMessage, type Outbound, whatsappChannel } from "./client.js";
import { clockNow } from "../clock.js";
import { assistantDirectory, assistantEnvironment, assistantRole } from "../../../runner/launch.mjs";
import { localMcp, type LocalMcp, type McpBinding, type QueueCall } from "./t3-mcp.js";
import { localNative, nativeCommand, sameNativeBinding, type LocalNative, type NativeBinding } from "./t3-native.js";

const OFFSET = "channel_offset";
const RECIPIENT = "channel_recipient";
const INBOX_READ = "channel_inbox_read";
const DEFAULT_INBOX_LIMIT = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POLL_TIMEOUT_S = 25;
/** The API allows 15 polls a minute. */
const MIN_POLL_MS = 4_000;

/** Whether the WhatsApp bridge is configured (explicit fallback, phone-down emergency, inbound WhatsApp). */
export function channelConfigured(): boolean {
  return env.LOR_CHANNEL_KEY !== "" && env.LOR_CHANNEL_THREAD !== "";
}

/** Whether the assistant's T3 thread is configured (in-app replies and dashboard questions; no WhatsApp key needed). */
export function assistantConfigured(): boolean {
  return env.LOR_CHANNEL_THREAD !== "";
}

/** Passes text to a T3 thread. A busy thread gets it as its next turn. */
export type Handoff = (text: string) => Promise<void>;

export interface AssistantDestination { thread: string; executable: string }

/** Uses the destination captured before reservation, even if settings change. */
export function handoffToAssistant(text: string, destination: AssistantDestination): Promise<void> {
  if (!destination.thread) {
    return Promise.reject(new Refused("channel-off", "the assistant thread is not set up: LOR_CHANNEL_THREAD"));
  }
  return new Promise((resolve, reject) => {
    const child = execFile(destination.executable, ["thread", "send", destination.thread, "-"], { timeout: 60_000, env: assistantEnvironment() }, (err, _out, stderr) =>
      err ? reject(new Error(`t3 thread send: ${stderr.trim() || err.message}`)) : resolve(),
    );
    child.stdin?.end(text);
  });
}

export const t3Handoff: Handoff = text => handoffToAssistant(text, { thread: env.LOR_CHANNEL_THREAD, executable: env.LOR_T3_BIN });

/** Starts a thread in the assistant project and returns its id. */
export async function t3StartThread(title: string, prompt: string): Promise<string> {
  // Validate only on launch: a missing destination must not stop the inbox.
  const directory = assistantDirectory({ ...process.env, LOR_ASSISTANT_DIR: env.LOR_ASSISTANT_DIR });
  return new Promise((resolve, reject) => {
    const child = execFile(
      env.LOR_T3_BIN,
      ["thread", "start", directory, "-", "--title", title, "--json"],
      { timeout: 60_000, cwd: directory, env: assistantEnvironment() },
      (err, out, stderr) => {
        if (err) return reject(new Error(`t3 thread start: ${stderr.trim() || err.message}`));
        try {
          const { threadId } = JSON.parse(out) as { threadId?: string };
          if (!threadId) throw new Error("missing threadId");
          resolve(threadId);
        } catch (error) {
          reject(new Error(`t3 thread start: invalid response: ${errorMessage(error)}`));
        }
      },
    );
    child.stdin?.end(`${assistantRole}\n\n${prompt}`);
  });
}

async function cursor(db: Tx, name: string): Promise<string | null> {
  const rows = await db<{ token: string | null }[]>`SELECT token FROM sync_cursor WHERE name = ${name}`;
  return rows[0]?.token ?? null;
}

/** Empty/corrupt recovery rows are evidence of an attempt, not permission to
 * create another command. Keep this check shared by all three transports. */
async function attemptCursor(db: Tx, name: string): Promise<string | null> {
  const rows = await db<{ token: string | null }[]>`SELECT token FROM sync_cursor WHERE name = ${name}`;
  if (!rows.length) return null;
  if (!rows[0]?.token) throw new Refused("channel-recovery", "WhatsApp's saved attempt has no recovery payload; reconcile it before retrying or switching transports.");
  return rows[0].token;
}

async function setCursor(db: Tx, name: string, token: string): Promise<void> {
  await db`INSERT INTO sync_cursor (name, token, updated_at) VALUES (${name}, ${token}, now())
    ON CONFLICT (name) DO UPDATE SET token = EXCLUDED.token, updated_at = now()`;
}

export function stamp(at: Date): string {
  return `${localYmd(env.LOR_TZ, at)} ${localHm(env.LOR_TZ, at)}`;
}

/** What other runs sent him since he last spoke. The thread never saw these, and "yes" means nothing without them. */
export async function sentSinceHisLast(db: Tx): Promise<SentEarlier[]> {
  const rows = await db<{ t_start: Date; text: string; thread: string | null; intent_id: string | null }[]>`
    SELECT t_start, coalesce(payload->>'text', '') AS text, payload->>'thread' AS thread, payload->>'intent_id' AS intent_id
    FROM observation
    WHERE kind = 'channel' AND payload->>'direction' = 'out'
      AND (${env.LOR_CHANNEL_THREAD} = '' OR coalesce(payload->>'thread', '') <> ${env.LOR_CHANNEL_THREAD})
      AND t_start > coalesce((SELECT max(t_start) FROM observation WHERE kind = 'channel' AND payload->>'direction' = 'in'), '-infinity')
    ORDER BY t_start, ingested_at, id`;
  return rows.map((r) => ({ at: localHm(env.LOR_TZ, r.t_start), from: r.thread ?? "LoR", text: r.text, intentId: r.intent_id }));
}

const EXTENSIONS: Record<string, string> = {
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "image/jpeg": "jpg", "image/png": "png",
  "image/webp": "webp", "video/mp4": "mp4", "application/pdf": "pdf",
};

async function saveMedia(port: ChannelPort, m: InboundMessage): Promise<{ kind: string; path: string; voice: boolean } | null> {
  const media = m.audio ?? m.image ?? m.video ?? m.document ?? m.sticker;
  if (!media) return null;
  const bytes = await port.download(media.id);
  mkdirSync(env.LOR_CHANNEL_DIR, { recursive: true, mode: 0o700 });
  const name = m.document?.filename ? path.basename(m.document.filename) : `${media.id}.${EXTENSIONS[media.mime_type] ?? "bin"}`;
  const file = path.join(env.LOR_CHANNEL_DIR, `${stableId("channel", m.id).slice(0, 8)}-${name}`);
  writeFileSync(file, bytes, { mode: 0o600 });
  return { kind: m.type, path: file, voice: m.audio?.voice === true };
}

function bodyOf(m: InboundMessage): string {
  if (m.text) return m.text.body;
  if (m.reaction) return m.reaction.emoji ? `(reacted ${m.reaction.emoji} to ${m.reaction.message_id})` : "";
  return (m.image ?? m.video ?? m.document)?.caption ?? "";
}

/**
 * Default CLI delivery remains at least once across the acceptance/record gap.
 * Opt-in MCP or native delivery persists the exact queue command before sending.
 * Native receipts survive short-lived session rotation within the bound store;
 * MCP retries require the original OAuth session. Changed bindings or disabling
 * either transport hold pending attempts. Completed observations keep their IDs.
 */
export async function receive(db: Sql, port: ChannelPort, handoff: Handoff, m: InboundMessage): Promise<boolean> {
  const id = stableId("channel", m.id);
  await setCursor(db, RECIPIENT, m.from);
  const seen = await db`SELECT 1 FROM observation WHERE id = ${id}`;
  if (seen.length > 0) return false;
  const attemptName = `channel_t3_attempt:${id}`;
  const mcpUrl = env.LOR_CHANNEL_T3_MCP_URL || "";
  const mcpFile = env.LOR_CHANNEL_T3_MCP_TOKEN_FILE || "";
  const nativeBase = env.LOR_CHANNEL_T3_NATIVE_BASE_DIR || "";
  const nativeUrl = env.LOR_CHANNEL_T3_NATIVE_URL || "";
  if (nativeBase || nativeUrl) {
    if (mcpUrl || mcpFile) throw new Refused("channel-recovery", "WhatsApp native and MCP settings conflict. Preserve held attempts and configure only their original transport.");
    return receiveNative(db, port, m, id, attemptName, localNative(nativeBase, nativeUrl, env.LOR_CHANNEL_THREAD, env.LOR_T3_BIN));
  }
  if (mcpUrl || mcpFile) return receiveMcp(db, port, m, id, attemptName, localMcp(mcpUrl, mcpFile, env.LOR_CHANNEL_THREAD));
  return db.begin(async tx => {
    // Share the MCP receiver's lock so a concurrent process cannot slip a CLI
    // downgrade between its saved-attempt check and another receiver's commit.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
    if ((await tx`SELECT 1 FROM observation WHERE id = ${id}`).length) return false;
    if (await attemptCursor(tx, attemptName)) throw new Refused("channel-recovery", "WhatsApp has a saved T3 attempt; restore its original transport and binding before retrying. Do not fall back to the CLI.");
    const text = bodyOf(m);
    // A removed reaction says nothing.
    if (!text && m.type === "reaction") return false;
    await port.markRead(m.id).catch((err: unknown) => log("warn", "channel: mark read failed", { err: errorMessage(err) }));
    const file = await saveMedia(port, m);
    const at = new Date(Number(m.timestamp) * 1000);
    await handoff(wrapInbound({ at: stamp(at), via: "WhatsApp", text, file, sent: await sentSinceHisLast(tx) }));
    await recordObservation(tx, {
      id,
      tStart: at,
      tEnd: at,
      device: "whatsapp",
      source: "channel",
      title: "Message from Sumeet",
      payload: { kind: "channel", direction: "in", text, wamid: m.id, type: m.type, file: file?.path ?? null },
    });
    return true;
  });
}

interface InboundAttempt {
  version: 1;
  binding: McpBinding;
  call: QueueCall;
  observation: { at: string; text: string; wamid: string; type: string; file: string | null };
}

interface NativeAttempt {
  version: 2;
  transport: "native";
  binding: NativeBinding;
  command: string;
  digest: string;
  observation: InboundAttempt["observation"];
}
const digest = (text: string) => createHash("sha256").update(text).digest("hex");
function checkNativeAttempt(raw: string, native: LocalNative, id: string): NativeAttempt {
  try {
    const a = JSON.parse(raw) as NativeAttempt;
    const o = a.observation;
    const c = JSON.parse(a.command);
    if (a.version === 2 && a.transport === "native" && sameNativeBinding(a.binding, native.binding) &&
        a.digest === digest(a.command) && c.threadId === native.binding.thread &&
        c.commandId === `lor-whatsapp:${id}` && c.messageId === stableId("channel-t3-native-message", o.wamid) &&
        typeof c.text === "string" && c.text.length > 0 &&
        JSON.stringify(c) === JSON.stringify(nativeCommand(c.commandId, c.messageId, c.threadId, c.text)) &&
        typeof o.at === "string" && Number.isFinite(Date.parse(o.at)) && typeof o.text === "string" &&
        typeof o.type === "string" && typeof o.wamid === "string" && stableId("channel", o.wamid) === id &&
        (o.file === null || typeof o.file === "string")) return a;
  } catch { /* Never echo corrupt state or migrate a held MCP record. */ }
  throw new Refused("channel-recovery", "WhatsApp's saved attempt differs from the native installation, receipt store, command or thread. Restore its original binding and reconcile uncertain acceptance; never replace its key.");
}

async function receiveNative(db: Sql, port: ChannelPort, m: InboundMessage, id: string, name: string, native: LocalNative): Promise<boolean> {
  // Commit the exact wire command before the first privileged CLI invocation.
  const prepared = await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
    if ((await tx`SELECT 1 FROM observation WHERE id = ${id}`).length) return false;
    const saved = await attemptCursor(tx, name);
    if (saved) { checkNativeAttempt(saved, native, id); return true; }
    const text = bodyOf(m);
    if (!text && m.type === "reaction") return false;
    await port.markRead(m.id).catch((err: unknown) => log("warn", "channel: mark read failed", { err: errorMessage(err) }));
    const file = await saveMedia(port, m);
    const at = new Date(Number(m.timestamp) * 1000);
    const command = JSON.stringify(nativeCommand(`lor-whatsapp:${id}`, stableId("channel-t3-native-message", m.id), native.binding.thread,
      wrapInbound({ at: stamp(at), via: "WhatsApp", text, file, sent: await sentSinceHisLast(tx) })));
    const attempt: NativeAttempt = { version: 2, transport: "native", binding: native.binding, command, digest: digest(command),
      observation: { at: at.toISOString(), text, wamid: m.id, type: m.type, file: file?.path ?? null } };
    await setCursor(tx, name, JSON.stringify(attempt));
    return true;
  });
  if (!prepared) return false;
  return db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
    if ((await tx`SELECT 1 FROM observation WHERE id = ${id}`).length) return false;
    const raw = await attemptCursor(tx, name);
    if (!raw) throw new Refused("channel-recovery", "WhatsApp's prepared native attempt is missing; reconcile before retrying");
    const a = checkNativeAttempt(raw, native, id);
    const receipt = await native.queue(a.command);
    const o = a.observation;
    await recordObservation(tx, { id, tStart: new Date(o.at), tEnd: new Date(o.at), device: "whatsapp", source: "channel", title: "Message from Sumeet",
      payload: { kind: "channel", direction: "in", text: o.text, wamid: o.wamid, type: o.type, file: o.file, t3: receipt } });
    await tx`DELETE FROM sync_cursor WHERE name = ${name}`;
    return true;
  });
}

function checkAttempt(raw: string, mcp: LocalMcp, id: string): InboundAttempt {
  let attempt: InboundAttempt | undefined;
  try { attempt = JSON.parse(raw) as InboundAttempt; } catch { /* Hold corrupt state without logging its payload. */ }
  if (!attempt || attempt.version !== 1 || attempt.binding?.endpoint !== mcp.binding.endpoint ||
      attempt.binding?.credential !== mcp.binding.credential || attempt.binding?.thread !== mcp.binding.thread ||
      attempt.call?.threadId !== mcp.binding.thread || attempt.call?.clientRequestId !== id || attempt.call?.mode !== "queue" ||
      typeof attempt.call.message !== "string" || Object.keys(attempt.call).length !== 4 ||
      typeof attempt.observation?.at !== "string" || !Number.isFinite(Date.parse(attempt.observation.at)) ||
      typeof attempt.observation.text !== "string" || typeof attempt.observation.type !== "string" ||
      (attempt.observation.file !== null && typeof attempt.observation.file !== "string") ||
      typeof attempt.observation.wamid !== "string" || stableId("channel", attempt.observation.wamid) !== id) {
    throw new Refused("channel-recovery", "WhatsApp's saved MCP attempt differs from the current endpoint, credential or thread, or is invalid. Restore the original configuration; do not discard an unconfirmed attempt.");
  }
  return attempt;
}

async function receiveMcp(db: Sql, port: ChannelPort, m: InboundMessage, id: string, name: string, mcp: LocalMcp): Promise<boolean> {
  // Preparation commits independently: a killed HTTP call/transaction must
  // never erase the only copy of the exact payload that T3 may have accepted.
  const prepared = await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
    if ((await tx`SELECT 1 FROM observation WHERE id = ${id}`).length) return false;
    const saved = await attemptCursor(tx, name);
    if (saved) { checkAttempt(saved, mcp, id); return true; }
    const text = bodyOf(m);
    if (!text && m.type === "reaction") return false;
    await port.markRead(m.id).catch((err: unknown) => log("warn", "channel: mark read failed", { err: errorMessage(err) }));
    const file = await saveMedia(port, m);
    const at = new Date(Number(m.timestamp) * 1000);
    const attempt: InboundAttempt = {
      version: 1, binding: mcp.binding,
      call: { threadId: mcp.binding.thread, message: wrapInbound({ at: stamp(at), via: "WhatsApp", text, file, sent: await sentSinceHisLast(tx) }), mode: "queue", clientRequestId: id },
      observation: { at: at.toISOString(), text, wamid: m.id, type: m.type, file: file?.path ?? null },
    };
    await setCursor(tx, name, JSON.stringify(attempt));
    return true;
  });
  if (!prepared) return false;
  return db.begin(async tx => {
    // Serializes independent receivers, not just promises in one Node process.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
    if ((await tx`SELECT 1 FROM observation WHERE id = ${id}`).length) return false;
    const raw = await attemptCursor(tx, name);
    if (!raw) throw new Refused("channel-recovery", "WhatsApp's prepared MCP attempt is missing; inspect recovery state before retrying");
    const attempt = checkAttempt(raw, mcp, id);
    const receipt = await mcp.queue(attempt.call);
    const o = attempt.observation;
    await recordObservation(tx, {
      id, tStart: new Date(o.at), tEnd: new Date(o.at), device: "whatsapp", source: "channel", title: "Message from Sumeet",
      payload: { kind: "channel", direction: "in", text: o.text, wamid: o.wamid, type: o.type, file: o.file, t3: receipt },
    });
    await tx`DELETE FROM sync_cursor WHERE name = ${name}`;
    return true;
  });
}

export interface AskOptions {
  via?: string;
  device?: string;
  replyTo?: ReplyRef | null;
}

/** He asks from the dashboard or in-app inbox. The reply goes to his LoR inbox. */
export async function askFromDashboard(
  db: Sql,
  handoff: Handoff,
  text: string,
  about?: string | null,
  opts?: AskOptions,
): Promise<{ id: string }> {
  const body = text.trim();
  if (!body) throw new BadInput("message text cannot be empty");
  const at = clockNow();
  const via = opts?.via ?? "the dashboard";
  const device = opts?.device ?? "dashboard";
  await handoff(
    wrapInbound({
      at: stamp(at),
      via,
      text: body,
      about,
      replyTo: opts?.replyTo ?? null,
      sent: await sentSinceHisLast(db),
    }),
  );
  return recordObservation(db, {
    tStart: at,
    tEnd: at,
    device,
    source: "channel",
    title: "Message from Sumeet",
    payload: {
      kind: "channel",
      direction: "in",
      text: body,
      about: about ?? null,
      reply_to: opts?.replyTo?.id ?? null,
      type: "text",
    },
  });
}

const MIME: Record<string, string> = {
  ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4",
  ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".txt": "text/plain", ".md": "text/plain",
  ".csv": "text/csv", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function attachmentType(mime: string): "image" | "audio" | "video" | "document" {
  if (mime === "image/jpeg" || mime === "image/png") return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  return "document";
}

// The API does not keep the order of concurrent sends to one person.
let sending: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const next = sending.then(fn, fn);
  sending = next.catch(() => {});
  return next;
}

export interface SendInput {
  text: string;
  thread: string;
  intentId?: string | null;
  /** A file on this box. */
  attach?: string | null;
}

/** Persists an outgoing message to the in-app inbox without touching WhatsApp. */
export async function postInbox(db: Tx, input: SendInput): Promise<{ id: string; parts: number }> {
  if (input.attach) {
    throw new BadInput("in-app inbox does not support file attachments; pass --whatsapp to send a file over WhatsApp");
  }
  const text = input.text.trim();
  if (!text) throw new BadInput("message text cannot be empty");
  const now = clockNow();
  const { id } = await recordObservation(db, {
    tStart: now,
    tEnd: now,
    device: "app",
    source: "channel",
    title: "Message to Sumeet",
    payload: {
      kind: "channel",
      direction: "out",
      text,
      thread: input.thread,
      intent_id: input.intentId ?? null,
      file: null,
    },
  });
  return { id, parts: 1 };
}

export interface InboxMessage {
  id: string;
  t: string;
  direction: "in" | "out";
  text: string;
  thread: string | null;
  read: boolean;
}

export interface InboxView {
  messages: InboxMessage[];
  unread: number;
}

interface InboxRow {
  id: string;
  t_start: Date;
  direction: "in" | "out";
  text: string;
  thread: string | null;
  read: boolean;
}

/**
 * The owner's in-app inbox: recent channel history oldest-first, plus the
 * unread count. Only in-app outbound messages (`device = 'app'`) can be unread,
 * so legacy or fallback WhatsApp messages never flood the inbox as unread.
 */
export async function readInbox(db: Sql, opts?: { limit?: number }): Promise<InboxView> {
  const limit = Math.max(1, Math.min(opts?.limit ?? DEFAULT_INBOX_LIMIT, 200));
  // The history window must not strand older unread messages or let a newer
  // WhatsApp exchange mark them read without showing them. Fetch both sets in
  // the same snapshot, so the badge always agrees with the displayed messages.
  const rows = await db<InboxRow[]>`
    WITH marker AS (
      SELECT o.t_start, o.ingested_at, o.id FROM observation o
      JOIN sync_cursor c ON c.token = o.id::text
      WHERE c.name = ${INBOX_READ} AND o.kind = 'channel'
    ), messages AS (
      SELECT o.id, o.t_start, o.payload->>'direction' AS direction,
        coalesce(o.payload->>'text', '') AS text, o.payload->>'thread' AS thread,
        row_number() OVER (ORDER BY o.t_start DESC, o.ingested_at DESC, o.id DESC) AS recency,
        CASE
          WHEN o.payload->>'direction' <> 'out' OR o.device IS DISTINCT FROM 'app' THEN TRUE
          WHEN EXISTS (SELECT 1 FROM marker m WHERE (o.t_start, o.ingested_at, o.id) <= (m.t_start, m.ingested_at, m.id)) THEN TRUE
          ELSE FALSE
        END AS read
      FROM observation o
      WHERE o.kind = 'channel' AND o.payload->>'direction' IN ('in', 'out')
    )
    SELECT id, t_start, direction, text, thread, read FROM messages
    WHERE recency <= ${limit} OR NOT read ORDER BY recency`;
  return {
    messages: rows.reverse().map((r) => ({
      id: r.id,
      t: r.t_start.toISOString(),
      direction: r.direction,
      text: r.text,
      thread: r.thread,
      read: r.read,
    })),
    unread: rows.filter((m) => !m.read).length,
  };
}

/** Advances the durable in-app read marker monotonically up to `id`. */
export async function markInboxRead(db: Sql, id: string): Promise<{ ok: true }> {
  if (!UUID_RE.test(id)) throw new BadInput("message id must be a UUID");
  const found = await db<{ id: string }[]>`
    SELECT id FROM observation WHERE id = ${id}::uuid AND kind = 'channel'`;
  if (found.length === 0) throw new NotFound("message not found");
  await db`
    INSERT INTO sync_cursor (name, token, updated_at)
    VALUES (${INBOX_READ}, ${id}, now())
    ON CONFLICT (name) DO UPDATE
      SET token = EXCLUDED.token, updated_at = now()
    WHERE NOT EXISTS (
      SELECT 1
      FROM observation cur
      JOIN observation nxt ON nxt.id = ${id}::uuid
      WHERE cur.id = CASE
          WHEN sync_cursor.token ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN sync_cursor.token::uuid
          ELSE NULL
        END
        AND cur.kind = 'channel'
        AND (cur.t_start, cur.ingested_at, cur.id) >= (nxt.t_start, nxt.ingested_at, nxt.id)
    )`;
  return { ok: true };
}

/** Sends an in-app reply to the assistant's T3 thread, optionally quoting a referenced channel message. */
export async function replyInbox(
  db: Sql,
  text: string,
  replyTo?: string | null,
  handoff: Handoff = t3Handoff,
): Promise<{ id: string }> {
  const body = text.trim();
  if (!body) throw new BadInput("message text cannot be empty");
  if (handoff === t3Handoff && !assistantConfigured()) {
    throw new Refused("channel-off", "the assistant thread is not set up: LOR_CHANNEL_THREAD");
  }
  const replyRef = replyTo ? await inboxReplyRef(db, replyTo) : null;
  return askFromDashboard(db, handoff, body, null, { via: "the app", device: "app", replyTo: replyRef });
}

/** Resolve a fresh quote through the same rules for legacy and versioned sends. */
export async function inboxReplyRef(db: Tx, replyTo: string): Promise<ReplyRef> {
  if (!UUID_RE.test(replyTo)) throw new BadInput("reply_to must be a message UUID");
  const rows = await db<{
    id: string;
    t_start: Date;
    direction: "in" | "out";
    text: string;
    thread: string | null;
    intent_id: string | null;
  }[]>`
    SELECT id, t_start, payload->>'direction' AS direction,
      coalesce(payload->>'text', '') AS text,
      payload->>'thread' AS thread,
      payload->>'intent_id' AS intent_id
    FROM observation
    WHERE id = ${replyTo}::uuid AND kind = 'channel'`;
  const ref = rows[0];
  if (!ref) throw new NotFound("referenced message not found");
  return { id: ref.id, at: stamp(ref.t_start), direction: ref.direction, text: ref.text, thread: ref.thread, intentId: ref.intent_id };
}

/** Explicit WhatsApp send (fallback, phone-down emergency, WhatsApp reply). Never retried on unclear failure. */
export function sendMessage(db: Sql, port: ChannelPort, input: SendInput, beforeSend?: () => Promise<void>): Promise<{ id: string; parts: number }> {
  return oneAtATime(async () => {
    const to = await cursor(db, RECIPIENT);
    if (!channelConfigured()) throw new Refused("channel-off", "the channel is not set up: LOR_CHANNEL_KEY and LOR_CHANNEL_THREAD");
    if (!to) throw new Refused("channel-no-recipient", "WhatsApp only lets the agent reply: Sumeet has to message it once first");
    const messages: Outbound[] = [];
    if (input.attach) {
      const mime = MIME[path.extname(input.attach).toLowerCase()] ?? "application/octet-stream";
      const filename = path.basename(input.attach);
      const mediaId = await port.upload(readFileSync(input.attach), mime, filename);
      const type = attachmentType(mime);
      messages.push({ type, mediaId, ...(type === "document" ? { filename } : {}) });
    }
    for (const text of splitMessage(input.text)) messages.push({ type: "text", text });
    await beforeSend?.();
    const wamids: string[] = [];
    for (const m of messages) wamids.push(await port.send(to, m));
    const now = clockNow();
    const { id } = await recordObservation(db, {
      tStart: now,
      tEnd: now,
      device: "whatsapp",
      source: "channel",
      title: "Message to Sumeet",
      payload: {
        kind: "channel", direction: "out", text: input.text, wamid: wamids[0] ?? null, thread: input.thread,
        intent_id: input.intentId ?? null, file: input.attach ?? null,
      },
    });
    return { id, parts: messages.length };
  });
}

// ---- flags ----

/** Flagged tasks not yet sent to him. */
export async function pendingFlags(db: Sql): Promise<{ id: string; title: string; note: string }[]> {
  const rows = await db<{ id: string; title: string; note: string }[]>`
    SELECT id, title, flag_note AS note FROM intent
    WHERE flagged_at IS NOT NULL AND notified_at IS NULL AND status IN ('active', 'waiting') ORDER BY flagged_at`;
  return [...rows];
}

/** Posts flagged tasks to the in-app inbox only, independent of WhatsApp configuration. */
export async function sendFlags(db: Sql): Promise<{ sent: number }> {
  return db.begin(async tx => {
    // A reflag or a second scheduler cannot race the inbox write.
    const flags = await tx<{id:string; title:string; note:string}[]>`
      UPDATE intent SET notified_at=now()
      WHERE flagged_at IS NOT NULL AND notified_at IS NULL AND status IN ('active','waiting')
      RETURNING id, title, flag_note AS note`;
    for (const f of flags) {
      await postInbox(tx, { text: `Needs you: ${f.title}\n${f.note}`, thread: "lor:flag", intentId: f.id });
    }
    return { sent: flags.length };
  });
}

// ---- history ----

export interface ChannelMessage {
  id: string;
  t: string;
  direction: "in" | "out";
  text: string;
  thread: string | null;
  file: string | null;
}

interface HistoryRow {
  id: string;
  t_start: Date;
  direction: "in" | "out";
  text: string;
  thread: string | null;
  file: string | null;
}

const toMessage = (r: HistoryRow): ChannelMessage => ({
  id: r.id, t: r.t_start.toISOString(), direction: r.direction, text: r.text, thread: r.thread, file: r.file,
});

/** Newest last, so it reads as a conversation. */
export async function messageHistory(
  db: Sql,
  q: { since?: Date | null; search?: string | null; around?: string | null; limit?: number },
): Promise<ChannelMessage[]> {
  const limit = Math.min(q.limit ?? 20, 200);
  const columns = db`id, t_start, payload->>'direction' AS direction, payload->>'text' AS text,
    payload->>'thread' AS thread, payload->>'file' AS file`;
  if (q.around) {
    const half = Math.ceil(limit / 2);
    const rows = await db<HistoryRow[]>`
      (SELECT ${columns} FROM observation WHERE kind = 'channel'
        AND t_start <= (SELECT t_start FROM observation WHERE id = ${q.around}) ORDER BY t_start DESC LIMIT ${half + 1})
      UNION ALL
      (SELECT ${columns} FROM observation WHERE kind = 'channel'
        AND t_start > (SELECT t_start FROM observation WHERE id = ${q.around}) ORDER BY t_start LIMIT ${half})
      ORDER BY t_start`;
    return rows.map(toMessage);
  }
  const rows = await db<HistoryRow[]>`
    SELECT ${columns} FROM observation
    WHERE kind = 'channel'
      ${q.since ? db`AND t_start >= ${q.since}` : db``}
      ${q.search ? db`AND search @@ websearch_to_tsquery('english', ${q.search})` : db``}
    ORDER BY t_start DESC LIMIT ${limit}`;
  return rows.reverse().map(toMessage);
}

// ---- the loop ----

// Counted from start, so the health job's first run at boot is not an alarm.
let lastPoll = Date.now();

/** When the channel last heard back from WhatsApp, or when the process started. */
export function lastChannelPoll(): number {
  return lastPoll;
}

/** One poll: every message handed over before the position moves. */
export async function pollOnce(db: Sql, port: ChannelPort, handoff: Handoff, timeoutS = POLL_TIMEOUT_S): Promise<number> {
  // From the start, never from "now": an offset-less poll can miss what arrives between polls, and receive() skips what it has seen.
  const offset = Number((await cursor(db, OFFSET)) ?? 0);
  const updates = await port.updates(offset, timeoutS);
  if (!updates) return 0;
  let handled = 0;
  for (const m of updates.messages) if (await receive(db, port, handoff, m)) handled++;
  await setCursor(db, OFFSET, String(updates.nextOffset));
  return handled;
}

/** Runs for the life of the process. Long-polling, so it is not a scheduler job. */
export async function runChannelLoop(db: Sql): Promise<void> {
  let lastError = "";
  for (;;) {
    const started = Date.now();
    try {
      await pollOnce(db, whatsappChannel, t3Handoff);
      lastPoll = Date.now();
      lastError = "";
    } catch (err) {
      const message = errorMessage(err);
      if (message !== lastError) log("error", "channel poll failed", { err: message });
      lastError = message;
      await new Promise((r) => setTimeout(r, 30_000));
    }
    await new Promise((r) => setTimeout(r, Math.max(0, MIN_POLL_MS - (Date.now() - started))));
  }
}
