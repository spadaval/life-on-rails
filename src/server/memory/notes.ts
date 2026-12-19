import type { Tx } from "../../db/client.js";
import { diffLines, renderDiff } from "../../shared/diff.js";
import { folderOf, wikiLayout, wikiLinks } from "../../shared/wiki.js";
import { NotFound } from "../errors.js";
import { notebookFilesEnabled } from "../notebookFiles.js";
import { listPages, pageAuthors, pageHistory, readPage } from "./pages.js";
import { datedDestination, withPageRead } from "./client.js";

/** The existing editor/index/history view, held inside the selected writers' freshness gates. */
export function getNotes(db: Tx, data: { slug?: string; version?: number; graph?: boolean }) {
  return withPageRead(db, async (sql) => {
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
        page = { destination: datedDestination(view.slug), view, history, diff, backlinks, missing, authors };
      } catch (err) {
        if (!(err instanceof NotFound)) throw err;
      }
    }

    // Placed here rather than in the browser, so the picture is drawn once and the same on both.
    const layout = data.graph
      ? Object.fromEntries(wikiLayout(pages.map((p) => ({ id: p.slug, group: folderOf(p.slug) })), pages.flatMap((p) => p.links.map((l) => [p.slug, l] as [string, string]))))
      : null;
    return { unavailable: null as string | null, pages, page, layout, filesEnabled: notebookFilesEnabled() };
  });
}
