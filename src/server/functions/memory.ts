import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sql } from "../../db/client.js";
import { localYmd } from "../../shared/localTime.js";
import { env } from "../env.js";
import { showEntity, updateEntity } from "../memory/entities.js";
import { PEOPLE_FILTERS, type PeopleFilter, listPeople } from "../people.js";
import { createPage, pageAuthors, readPage, revertPage, searchPages, setInDigest, takeBackVersion, updatePage } from "../memory/pages.js";
import { find } from "../find.js";
import { clockNow } from "../clock.js";
import { withPageRead } from "../memory/client.js";
import { Refused } from "../errors.js";
import { getNotes } from "../memory/notes.js";

const ui = { via: "ui" as const };

// Notes (the wiki), People, and search. Server functions for those three screens.

export const searchNotesFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ q: z.string().trim().min(1) }).parse(d))
  .handler(({ data }) => searchPages(sql, data.q, 30));

export const getNotesFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().optional(), version: z.number().int().optional(), graph: z.boolean().optional() }).parse(d ?? {}))
  .handler(async ({ data }) => {
    try { return await getNotes(sql, data); }
    catch (err) {
      if (!(err instanceof Refused)) throw err;
      return { unavailable: err.message, pages: [], page: null, layout: null, filesEnabled: false };
    }
  });

/** Search's find or act (lor-uh4l): what exists, with what each can do, and what Add and Ask Agent would send. */
export const findFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ q: z.string() }).parse(d))
  .handler(async ({ data }) => find(sql, data.q, { limit: 40, records: true }));

export const getPeopleFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ filter: z.enum(PEOPLE_FILTERS).optional(), q: z.string().optional() }).parse(d ?? {}))
  .handler(async ({ data }) => listPeople(sql, { filter: (data.filter ?? "important") as PeopleFilter, q: data.q, limit: 200, birthdayWindow: 30 }));

/** One person's hub: who they are, their page, when you were last in touch, what was said, and what waits on them. */
export const getPersonFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const entity = await showEntity(sql, data.id);
    const page = entity.page ? await readPage(sql, entity.page) : null;
    const waiting = await sql<{ id: string; title: string; due_at: Date | null; status: string }[]>`
      SELECT id, title, due_at, status FROM intent
      WHERE waiting_on_entity_id = ${data.id} AND status NOT IN ('done', 'archived')
      ORDER BY due_at NULLS LAST, created_at`;
    const [person] = (await listPeople(sql, { filter: "all", q: entity.name, limit: 500 })).people.filter((p) => p.id === data.id);
    const timezone = env.LOR_TZ;
    return {
      entity,
      person: person ?? null,
      page: page ? { slug: page.slug, title: page.title, body: page.body, via: page.via, written_at: page.written_at } : null,
      waiting: waiting.map((w) => ({ id: w.id, title: w.title, status: w.status, due: w.due_at ? localYmd(timezone, w.due_at) : null })),
      today: localYmd(timezone, clockNow()),
      timezone,
    };
  });

export const savePageFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string(), base: z.number().int(), body: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const r = await updatePage(sql, { ...data, ...ui });
    return { version: r.page.version, changed: r.changed, warnings: r.warnings };
  });

/** The page as it is now: what a refused save merges with. */
export const pageHeadFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string() }).parse(d))
  .handler(async ({ data }) => withPageRead(sql, async (sql) => {
    const p = await readPage(sql, data.slug);
    return { version: p.head_version, body: p.body, via: p.via, authors: (await pageAuthors(sql, data.slug)).map((a) => (a.via === "agent" ? a.version : 0)) };
  }, data.slug));

export const takeBackFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string(), version: z.number().int() }).parse(d))
  .handler(async ({ data }) => {
    const r = await takeBackVersion(sql, data.slug, data.version, ui);
    return { version: r.page.version };
  });

export const createPageFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string(), title: z.string(), body: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const p = await createPage(sql, { ...data, ...ui });
    return { slug: p.slug };
  });

export const revertPageFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string(), version: z.number().int() }).parse(d))
  .handler(async ({ data }) => {
    const r = await revertPage(sql, data.slug, data.version, ui);
    return { version: r.page.version };
  });

export const setInDigestFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string(), value: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    await setInDigest(sql, data.slug, data.value);
    return { ok: true };
  });

export const setPersonFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      priority: z.boolean().optional(),
      keepInTouchDays: z.number().int().positive().nullable().optional(),
      birthday: z.string().nullable().optional(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { id, ...patch } = data;
    await updateEntity(sql, id, patch);
    return { ok: true };
  });
