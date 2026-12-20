import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sql } from "../../db/client.js";
import { localTimeOnDay } from "../../shared/localTime.js";
import { addCheckin, removeCheckin, updateCheckin } from "../checkins.js";
import { env } from "../env.js";
import { saveWeekNoteOutcome, weeklyReview } from "../review.js";

const ui = { via: "ui" as const };
const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Level = z.number().int().min(1).max(5).nullable();

// The weekly review (lor-0j7o): read when opened, with the owner's mood and energy entries and the week's note.

export const getReviewFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ week: Ymd.optional() }).parse(d ?? {}))
  .handler(async ({ data }) => weeklyReview(sql, data.week));

/** An entry: the local day and time it is about, mood and energy each 1 to 5 or left out, and a note. */
const Entry = z.object({ date: Ymd, time: z.string().regex(/^\d{2}:\d{2}$/), mood: Level, energy: Level, note: z.string().max(500).nullable().optional() });
const entryOf = (d: z.infer<typeof Entry>) => ({ t: localTimeOnDay(env.LOR_TZ, d.date, d.time), mood: d.mood, energy: d.energy, note: d.note ?? null });

export const addCheckinFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => Entry.parse(d))
  .handler(async ({ data }) => addCheckin(sql, entryOf(data), ui));

export const updateCheckinFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => Entry.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => updateCheckin(sql, data.id, entryOf(data)));

export const removeCheckinFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => removeCheckin(sql, data.id));

/** The week's note; see `saveWeekNote`. */
export const saveWeekNoteFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ week: Ymd, base: z.number().int().nullable(), body: z.string(), operation_id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,127}$/).optional() }).parse(d))
  .handler(async ({ data }) => saveWeekNoteOutcome(sql, data.week, data.base, data.body, ui, data.operation_id));
