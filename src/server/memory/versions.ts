// Every change to a page's text is a numbered version, whoever made it.
import type { Tx } from "../../db/client.js";
import { clockNow } from "../clock.js";

export type Via = "ui" | "agent" | "seed" | "file";

export interface VersionInput {
  title: string;
  body: string;
  via: Via;
  sourceRef?: string | null;
  note?: string | null;
}

/** An editor saves as its owner types. A run of that typing is one version. */
const TYPED: Via[] = ["ui", "file"];
const RUN_MS = 10 * 60_000;

/**
 * Store new text as the head. A run of typing rewrites the head and renumbers it, so a
 * reader holding the old number is still refused as stale. Returns the new number.
 */
export async function writeVersion(tx: Tx, pageId: string, input: VersionInput, mayAmend = true): Promise<number> {
  const at = clockNow();
  const [head] = await tx<{ version: number; via: string; note: string | null; created_at: Date }[]>`
    SELECT v.version, v.via, v.note, v.created_at FROM page p
    JOIN page_version v ON v.page_id = p.id AND v.version = p.head_version WHERE p.id = ${pageId}`;
  const next = (head?.version ?? 0) + 1;
  const age = head ? at.getTime() - head.created_at.getTime() : -1;
  const amend = mayAmend && head && TYPED.includes(input.via) && head.via === input.via && !head.note && !input.note
    && age >= 0 && age < RUN_MS;
  if (amend) {
    await tx`UPDATE page_version SET version = ${next}, title = ${input.title}, body = ${input.body}, created_at = ${at}
      WHERE page_id = ${pageId} AND version = ${head.version}`;
  } else {
    await tx`INSERT INTO page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${pageId}, ${next}, ${input.title}, ${input.body}, ${input.via}, ${input.sourceRef ?? null}, ${input.note ?? null}, ${at})`;
  }
  await tx`UPDATE page SET title = ${input.title}, body = ${input.body}, head_version = ${next}, updated_at = ${at} WHERE id = ${pageId}`;
  return next;
}
