// Observation writes. Sensors write these; nothing here is ever scored.
import { createHash } from "node:crypto";
import type { Tx } from "../db/client.js";
import { uuidv7 } from "../shared/ids.js";
import type { ObservationSource } from "../shared/observation.js";
import { localYmd } from "../shared/localTime.js";
import { clockNow } from "./clock.js";
import { env } from "./env.js";

/** Evidence spanning more days than this queues only its last ones: a sanity bound, not a policy. */
export const MAX_QUEUE_SPAN_DAYS = 62;

export interface ObservationInput {
  id?: string;
  tStart: Date;
  tEnd?: Date | null;
  device: string;
  source: ObservationSource;
  app?: string | null;
  calendarId?: string | null;
  title?: string | null;
  url?: string | null;
  payload?: Record<string, unknown>;
  intentHint?: string | null;
}

/**
 * A stable UUID for something that has its own identity elsewhere (a Gmail
 * message, a calendar event), so recording it twice is one row.
 */
export function stableId(kind: string, key: string): string {
  const h = createHash("sha256").update(`${kind}\n${key}`).digest("hex");
  // Shaped as a version-8 (custom) UUID.
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Insert, or extend. Sending an id again with a later t_end extends the row;
 * it never shortens it and never reopens a closed one. `changed` is true when
 * the row is new or was extended.
 *
 * A new or extended observation that could be evidence of what the owner did
 * (not the agent's or the timer's own record, not something someone else sent)
 * queues every completed local day it touches for reconstruction, at any age,
 * in the same statement: the evidence and its queue entry are written together.
 */
export async function recordObservation(tx: Tx, o: ObservationInput): Promise<{ id: string; inserted: boolean; changed: boolean }> {
  const id = o.id ?? uuidv7();
  const tz = env.LOR_TZ;
  const today = localYmd(tz, clockNow());
  const rows = await tx<{ inserted: boolean }[]>`
    WITH o AS (
      INSERT INTO observation (id, t_start, t_end, device, source, app, calendar_id, title, url, payload, intent_hint)
      VALUES (${id}, ${o.tStart}, ${o.tEnd ?? null}, ${o.device}, ${o.source}, ${o.app ?? null},
        ${o.calendarId ?? null}, ${o.title ?? null}, ${o.url ?? null}, ${tx.json((o.payload ?? {}) as never)},
        ${o.intentHint ?? null})
      ON CONFLICT (id) DO UPDATE SET t_end = EXCLUDED.t_end, payload = EXCLUDED.payload
        WHERE EXCLUDED.t_end IS NOT NULL AND (observation.t_end IS NULL OR EXCLUDED.t_end > observation.t_end)
      RETURNING (xmax = 0) AS inserted, t_start, coalesce(t_end, t_start) AS t_last, source, author
    ),
    span AS (
      SELECT (o.t_start AT TIME ZONE ${tz})::date AS first,
             (greatest(o.t_start, o.t_last - interval '1 millisecond') AT TIME ZONE ${tz})::date AS last
      FROM o WHERE o.source NOT IN ('agent', 'manual') AND o.author IS NULL
    ),
    queued AS (
      INSERT INTO reconstruct_queue (day, token)
      SELECT to_char(d, 'YYYY-MM-DD'), gen_random_uuid()
      FROM span, generate_series(greatest(span.first, span.last - ${MAX_QUEUE_SPAN_DAYS}::int), least(span.last, ${today}::date - 1), interval '1 day') AS d
      ON CONFLICT (day) DO UPDATE SET token = EXCLUDED.token, queued_at = now()
      RETURNING 1
    )
    SELECT inserted FROM o`;
  return { id, inserted: rows[0]?.inserted ?? false, changed: rows.length > 0 };
}
