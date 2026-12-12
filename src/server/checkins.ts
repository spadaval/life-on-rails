// Mood and energy, noted when the owner chose to (lor-0j7o). Each is 1 to 5 and either may be left out.
// Nothing asks for an entry, nothing reminds, and nothing turns entries into a score: the weekly review
// lists them beside the day's activity and, with enough of them, describes what they had in common.
import type { Sql, Tx } from "../db/client.js";
import { uuidv7 } from "../shared/ids.js";
import { clockNow } from "./clock.js";
import { BadInput, NotFound } from "./errors.js";

export interface Checkin {
  id: string;
  t: string;
  mood: number | null;
  energy: number | null;
  note: string | null;
  via: string;
}

export interface CheckinInput {
  t: Date;
  mood: number | null;
  energy: number | null;
  note?: string | null;
}

interface Row {
  id: string;
  t: Date;
  mood: number | null;
  energy: number | null;
  note: string | null;
  via: string;
}

const view = (r: Row): Checkin => ({ id: r.id, t: r.t.toISOString(), mood: r.mood, energy: r.energy, note: r.note, via: r.via });

/** A minute of slack, for a phone or browser clock a little ahead of the box. */
const AHEAD_MS = 60_000;

function check(input: CheckinInput): { mood: number | null; energy: number | null; note: string | null } {
  for (const [name, v] of [["mood", input.mood], ["energy", input.energy]] as const) {
    if (v !== null && !(Number.isInteger(v) && v >= 1 && v <= 5)) throw new BadInput(`${name} is 1 to 5, or left out`);
  }
  if (input.mood === null && input.energy === null) throw new BadInput("give a mood, an energy, or both");
  if (Number.isNaN(input.t.getTime())) throw new BadInput("bad time");
  if (input.t.getTime() > clockNow().getTime() + AHEAD_MS) throw new BadInput("that time has not happened yet");
  const note = input.note?.trim() || null;
  return { mood: input.mood, energy: input.energy, note };
}

export async function addCheckin(db: Sql, input: CheckinInput, who: { via: string }): Promise<Checkin> {
  const c = check(input);
  const rows = await db<Row[]>`
    INSERT INTO checkin (id, t, mood, energy, note, via) VALUES (${uuidv7()}, ${input.t}, ${c.mood}, ${c.energy}, ${c.note}, ${who.via})
    RETURNING id, t, mood, energy, note, via`;
  return view(rows[0]!);
}

/** A correction: the whole entry as it should be. */
export async function updateCheckin(db: Sql, id: string, input: CheckinInput): Promise<Checkin> {
  const c = check(input);
  const rows = await db<Row[]>`
    UPDATE checkin SET t = ${input.t}, mood = ${c.mood}, energy = ${c.energy}, note = ${c.note}, updated_at = ${clockNow()}
    WHERE id = ${id} RETURNING id, t, mood, energy, note, via`;
  if (!rows[0]) throw new NotFound(`no entry ${id}`);
  return view(rows[0]);
}

export async function removeCheckin(db: Sql, id: string): Promise<{ id: string }> {
  const rows = await db<{ id: string }[]>`DELETE FROM checkin WHERE id = ${id} RETURNING id`;
  if (!rows[0]) throw new NotFound(`no entry ${id}`);
  return { id };
}

/** Entries in [from, to), oldest first. */
export async function listCheckins(db: Tx, from: Date, to: Date): Promise<Checkin[]> {
  const rows = await db<Row[]>`SELECT id, t, mood, energy, note, via FROM checkin WHERE t >= ${from} AND t < ${to} ORDER BY t, id`;
  return rows.map(view);
}
