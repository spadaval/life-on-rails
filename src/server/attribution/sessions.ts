// Reading reconstructed time: the nightly writes a stretch of work as several inferred blocks (pieces
// cut around a timer, an exclusion, a gap in the evidence). Time groups the pieces of one stretch into
// a session for reading. Grouping never bridges the minutes between pieces: a session counts the
// seconds of its pieces and says how many minutes between them it does not count.
import { MAX_POINT_GAP_MS } from "./reconstruct.js";

/** Pieces of the same label at most this far apart read as one session. */
export const SESSION_GAP_MS = MAX_POINT_GAP_MS;

export interface SessionBlock {
  id: string;
  t: number;
  tEnd: number | null;
  origin: string;
  intent_id: string | null;
  committed: boolean;
}

export interface SessionGroup {
  /** The inferred blocks of the session, in time order. */
  blocks: string[];
  intent_id: string;
  t: number;
  tEnd: number;
  /** Seconds the pieces count. */
  counted_s: number;
  /** Seconds between the first piece's start and the last one's end that no piece covers. */
  between_s: number;
  /** Exclusions that overlap or touch the session: time the owner said to leave unknown. */
  excluded: string[];
}

/**
 * Pure: group a day's inferred blocks into sessions. Two pieces join when they carry the same label, at
 * most `SESSION_GAP_MS` apart, and nothing counted for another label lies between them.
 */
export function groupSessions(
  blocks: SessionBlock[],
  exclusions: { id: string; t: number; tEnd: number }[],
): SessionGroup[] {
  const sorted = [...blocks].filter((b) => b.tEnd !== null).sort((a, b) => a.t - b.t);
  const pieces = sorted.filter((b) => b.origin === "inferred" && b.intent_id !== null);
  const groups: { blocks: SessionBlock[] }[] = [];
  for (const p of pieces) {
    const last = groups.at(-1)?.blocks.at(-1);
    const joins =
      last &&
      last.intent_id === p.intent_id &&
      p.t - last.tEnd! <= SESSION_GAP_MS &&
      !sorted.some((o) => o.committed && o.intent_id !== p.intent_id && o.t < p.t && o.tEnd! > last.tEnd!);
    if (joins) groups.at(-1)!.blocks.push(p);
    else groups.push({ blocks: [p] });
  }
  return groups.map(({ blocks: g }) => {
    const t = g[0]!.t;
    const tEnd = Math.max(...g.map((b) => b.tEnd!));
    const counted = g.filter((b) => b.committed).reduce((a, b) => a + (b.tEnd! - b.t), 0);
    const covered = g.reduce((a, b) => a + (b.tEnd! - b.t), 0);
    return {
      blocks: g.map((b) => b.id),
      intent_id: g[0]!.intent_id!,
      t,
      tEnd,
      counted_s: Math.round(counted / 1000),
      between_s: Math.round((tEnd - t - covered) / 1000),
      excluded: exclusions.filter((x) => x.t <= tEnd && x.tEnd >= t).map((x) => x.id),
    };
  });
}

/** Pure: whether a piece of evidence bears on [t, tEnd]: a point inside it, or an interval that overlaps it. */
export function evidenceTouches(e: { t: number; tEnd: number | null }, t: number, tEnd: number): boolean {
  return e.tEnd === null || e.tEnd <= e.t ? e.t >= t && e.t <= tEnd : e.t < tEnd && e.tEnd > t;
}
