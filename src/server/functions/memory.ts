import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sql } from "../../db/client.js";
import { diffLines, renderDiff } from "../../shared/diff.js";
import { localYmd } from "../../shared/localTime.js";
import { folderOf, wikiLayout, wikiLinks } from "../../shared/wiki.js";
import { env } from "../env.js";
import { NotFound } from "../errors.js";
import { showEntity, updateEntity } from "../memory/entities.js";
import { PEOPLE_FILTERS, type PeopleFilter, listPeople } from "../people.js";
import { createPage, listPages, pageAuthors, pageHistory, readPage, revertPage, searchPages, setInDigest, takeBackVersion, updatePage } from "../memory/pages.js";
import { find } from "../find.js";
import { notebookFilesEnabled } from "../notebookFiles.js";
import { clockNow } from "../clock.js";

const ui = { via: "ui" as const };

// Notes (the wiki), People, and search. Server functions for those three screens.

export const searchNotesFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ q: z.string().trim().min(1) }).parse(d))
  .handler(({ data }) => searchPages(sql, data.q, 30));

export const getNotesFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().optional(), version: z.number().int().optional(), graph: z.boolean().optional() }).parse(d ?? {}))
  .handler(async ({ data }) => {
    const [list, bodies] = await Promise.all([listPages(sql), sql<{ slug: string; body: string; entity_id: string | null; created_via: string }[]>`
      SELECT p.slug, p.body, p.entity_id,
        (SELECT via FROM page_version WHERE page_id = p.id ORDER BY version LIMIT 1) AS created_via
      FROM page p`]);
    const linksOf = new Map(bodies.map((b) => [b.slug, wikiLinks(b.body)]));
    const bySlug = new Map(bodies.map((b) => [b.slug, b]));
    const pages = list.map((p) => ({ ...p, links: (linksOf.get(p.slug) ?? []).filter((l) => linksOf.has(l) && l !== p.slug), entity_id: bySlug.get(p.slug)?.entity_id ?? null, created_via: bySlug.get(p.slug)?.created_via }));

    let page = null;
    if (data.slug) {
      try {
        const view = await readPage(sql, data.slug, data.version);
        const history = await pageHistory(sql, data.slug);
        // What this version changed, against the one before it.
        let diff: string | null = null;
        // Versions can skip numbers (a run of typing is one version), so "before" is the next one down.
        const prev = history.find((h) => h.version < view.version);
        if (prev) {
          const before = await readPage(sql, data.slug, prev.version);
          diff = renderDiff(diffLines(before.body, view.body), 1);
        }
        const backlinks = pages.filter((p) => p.links.includes(view.slug)).map((p) => ({ slug: p.slug, title: p.title }));
        const missing = wikiLinks(view.body).filter((l) => !linksOf.has(l));
        // Who wrote each line now, so the editor can mark the agent's. Only for the newest version.
        const authors = view.version === view.head_version ? (await pageAuthors(sql, data.slug)).map((a) => (a.via === "agent" ? a.version : 0)) : [];
        page = { view, history, diff, backlinks, missing, authors };
      } catch (err) {
        if (!(err instanceof NotFound)) throw err;
      }
    }

    // Placed here rather than in the browser, so the picture is drawn once and the same on both.
    const layout = data.graph
      ? Object.fromEntries(wikiLayout(pages.map((p) => ({ id: p.slug, group: folderOf(p.slug) })), pages.flatMap((p) => p.links.map((l) => [p.slug, l] as [string, string]))))
      : null;
    return { pages, page, layout, filesEnabled: notebookFilesEnabled() };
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
  .handler(async ({ data }) => {
    const p = await readPage(sql, data.slug);
    return { version: p.head_version, body: p.body, via: p.via, authors: (await pageAuthors(sql, data.slug)).map((a) => (a.via === "agent" ? a.version : 0)) };
  });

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
