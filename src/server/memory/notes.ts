import type { Sql, Tx } from "../../db/client.js";
import { diffLines, renderDiff } from "../../shared/diff.js";
import { folderOf, wikiLayout, wikiLinks } from "../../shared/wiki.js";
import { BadInput, NotFound, Refused } from "../errors.js";
import { notebookFilesEnabled } from "../notebookFiles.js";
import { listPages, pageAuthors, pageHistory, readPage, updatePage } from "./pages.js";

/** A refusal is an answer the editor acts on; only a lost reply is an error to it. */
export async function saveNote(db: Sql, data: { slug: string; base: number; body: string }) {
  try {
    const r = await updatePage(db, { ...data, via: "ui" });
    return { status: "saved" as const, version: r.page.version, changed: r.changed, warnings: r.warnings };
  } catch (err) {
    if (err instanceof Refused || err instanceof BadInput || err instanceof NotFound) {
      return {
        status: "refused" as const,
        code: err instanceof Refused ? err.code : err instanceof NotFound ? "not-found" : "bad-input",
        message: err.message,
      };
    }
    throw err;
  }
}

export async function getNotes(db: Tx, data: { slug?: string; version?: number; graph?: boolean }) {
  const [list, bodies] = await Promise.all([listPages(db), db<{ slug: string; body: string; entity_id: string | null; created_via: string }[]>`
    SELECT p.slug, p.body, p.entity_id,
      (SELECT via FROM page_version WHERE page_id = p.id ORDER BY version LIMIT 1) AS created_via
    FROM page p`]);
  const linksOf = new Map(bodies.map((b) => [b.slug, wikiLinks(b.body)]));
  const bySlug = new Map(bodies.map((b) => [b.slug, b]));
  const pages = list.map((p) => ({ ...p, links: (linksOf.get(p.slug) ?? []).filter((l) => linksOf.has(l) && l !== p.slug), entity_id: bySlug.get(p.slug)?.entity_id ?? null, created_via: bySlug.get(p.slug)?.created_via }));

  let page = null;
  if (data.slug) {
    try {
      const view = await readPage(db, data.slug, data.version);
      const history = await pageHistory(db, data.slug);
      // What this version changed, against the one before it.
      let diff: string | null = null;
      // Versions can skip numbers (a run of typing is one version), so "before" is the next one down.
      const prev = history.find((h) => h.version < view.version);
      if (prev) {
        const before = await readPage(db, data.slug, prev.version);
        diff = renderDiff(diffLines(before.body, view.body), 1);
      }
      const backlinks = pages.filter((p) => p.links.includes(view.slug)).map((p) => ({ slug: p.slug, title: p.title }));
      const missing = wikiLinks(view.body).filter((l) => !linksOf.has(l));
      // Who wrote each line now, so the editor can mark the agent's. Only for the newest version.
      const authors = view.version === view.head_version ? (await pageAuthors(db, data.slug)).map((a) => (a.via === "agent" ? a.version : 0)) : [];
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
}
