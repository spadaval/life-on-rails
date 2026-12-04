// Committed hours, and nothing else: how much time each intent got in the last
// seven local days, read from `time_spent` commitments. There is no score, no
// decay and no snapshot: the number is computed when it is asked for.
// Hours come from the `[t, t_end]` intervals with a sweep-line merge, so two
// commitments over the same minutes count once; `commitment.value` is display-only.
import type { Tx } from "../db/client.js";
import { addDays, localDayStart, localYmd } from "../shared/localTime.js";
import { clockNow } from "./clock.js";
import { env } from "./env.js";

export interface Span {
  t: number;
  tEnd: number;
}

/** Sweep-line merge of overlapping [t, tEnd] spans. Invalid spans dropped. */
export function mergeIntervals(spans: Span[]): Span[] {
  const valid = spans.filter((s) => Number.isFinite(s.t) && Number.isFinite(s.tEnd) && s.tEnd > s.t);
  valid.sort((a, b) => a.t - b.t);
  const out: Span[] = [];
  for (const s of valid) {
    const last = out[out.length - 1];
    if (last && s.t <= last.tEnd) {
      if (s.tEnd > last.tEnd) last.tEnd = s.tEnd;
    } else {
      out.push({ t: s.t, tEnd: s.tEnd });
    }
  }
  return out;
}

export function mergedHours(spans: Span[]): number {
  return mergeIntervals(spans).reduce((a, s) => a + (s.tEnd - s.t) / 3600_000, 0);
}

export interface Edge {
  /** The child. */
  fromId: string;
  /** The parent it counts toward, when `kind` is `measures`. */
  toId: string;
  kind: string;
}

/** An intent and everything that counts toward it, walking `measures` edges from parent to child; other kinds are ignored. A cycle is walked once. */
export function descendantSet(id: string, edges: Edge[]): Set<string> {
  const children = new Map<string, string[]>();
  for (const e of edges) {
    if (e.kind !== "measures") continue;
    const list = children.get(e.toId) ?? [];
    list.push(e.fromId);
    children.set(e.toId, list);
  }
  const seen = new Set<string>([id]);
  const stack = [id];
  while (stack.length > 0) {
    for (const child of children.get(stack.pop() as string) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      stack.push(child);
    }
  }
  return seen;
}

export interface CommittedSpan extends Span {
  intentId: string;
}

/**
 * Pure: for each id, the hours committed to it or to anything that counts toward it, inside [from, to].
 * A span is clipped to the window, and time two of an intent's descendants both hold counts once.
 */
export function hoursByIntent(ids: string[], edges: Edge[], spans: CommittedSpan[], from: number, to: number): Map<string, number> {
  const own = new Map<string, Span[]>();
  for (const s of spans) {
    const t = Math.max(s.t, from);
    const tEnd = Math.min(s.tEnd, to);
    if (!(tEnd > t)) continue;
    const list = own.get(s.intentId) ?? [];
    list.push({ t, tEnd });
    own.set(s.intentId, list);
  }
  const out = new Map<string, number>();
  for (const id of ids) {
    const all: Span[] = [];
    for (const d of descendantSet(id, edges)) all.push(...(own.get(d) ?? []));
    out.set(id, Number(mergedHours(all).toFixed(2)));
  }
  return out;
}

/** The window "this week" means everywhere: today and the six local days before it, up to now. */
export function weekWindow(now: Date, tz = env.LOR_TZ): { from: Date; to: Date } {
  return { from: localDayStart(tz, addDays(localYmd(tz, now), -6)), to: now };
}

/** Committed hours in the last seven local days for every intent that is not a system one, its descendants' included. */
export async function weekHours(db: Tx, now = clockNow()): Promise<Map<string, number>> {
  const { from, to } = weekWindow(now);
  const intents = await db<{ id: string }[]>`SELECT id FROM intent WHERE NOT system`;
  const links = await db<{ from_id: string; to_id: string; kind: string }[]>`SELECT from_id, to_id, kind FROM intent_link`;
  const rows = await db<{ intent_id: string; t: Date; t_end: Date }[]>`
    SELECT intent_id, t, t_end FROM commitment
    WHERE kind = 'time_spent' AND t_end IS NOT NULL AND t < ${to} AND t_end > ${from}`;
  return hoursByIntent(
    intents.map((i) => i.id),
    links.map((l) => ({ fromId: l.from_id, toId: l.to_id, kind: l.kind })),
    rows.map((r) => ({ intentId: r.intent_id, t: r.t.getTime(), tEnd: r.t_end.getTime() })),
    from.getTime(),
    to.getTime(),
  );
}
