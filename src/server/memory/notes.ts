import type { Sql, Tx } from "../../db/client.js";
import { diffLines, renderDiff } from "../../shared/diff.js";
import { folderOf, wikiLayout, wikiLinks } from "../../shared/wiki.js";
import { BadInput, NotFound, Refused } from "../errors.js";
import { notebookFilesEnabled } from "../notebookFiles.js";
import { listOrdinaryPages, listVisiblePages, listPages, pageAuthors, pageHistory, readPage, updateNotePage } from "./pages.js";
import { pageDestination, pageOmitted, pageOmissionGroups, notesReadScope, pageWriter, withPageRead, withSqlRead } from "./client.js";

/** Only an uncertain publication needs the original request on retry. */
export async function saveNote(db: Sql, data: { slug: string; base: number; body: string; operationId?: string }) {
  const { operationId, ...input } = data;
  const identified = operationId || undefined;
  try {
    const r = await updateNotePage(db, { ...input, via: "ui" }, identified);
    return { status: "saved" as const, version: r.page.version, changed: r.changed, warnings: r.warnings };
  } catch (err) {
    // Only the publisher's exact request receipt can acknowledge a lost reply.
    if (identified && err instanceof Refused && err.code === "already-published" && typeof err.detail.version === "number") {
      return { status: "saved" as const, version: err.detail.version, changed: false, warnings: [] as string[] };
    }
    if (err instanceof Refused || err instanceof BadInput || err instanceof NotFound) {
      return {
        status: err instanceof Refused && err.code === "publication-pending" ? "pending" as const : "refused" as const,
        code: err instanceof Refused ? err.code : err instanceof NotFound ? "not-found" : "bad-input",
        message: err.message,
      };
    }
    throw err;
  }
}

type Selection = { slug?: string; version?: number; graph?: boolean };
const dated = (slug: string) => /^(days|weeks)\//.test(slug);
type UnavailableGroups = { topics: readonly string[]; topicNamespace?: boolean; topicCandidates?: boolean; topicExceptions?: string[]; dated: boolean };
const available: UnavailableGroups = { topics: [], dated: false };
/** A mixed refusal may degrade only with the coordinator's exact frozen membership. */
export async function getNotes(db: Tx, data: Selection) {
  const previousScope = notesReadScope(db);
  try { return await withPageRead(db, (tx) => notesView(tx, data, null, available)); }
  catch (err) {
    if (!(err instanceof Refused) || ["installed-topic-serving-unavailable", "installed-topic-admission-unavailable"].includes(err.code)) throw err;
    const scoped = notesReadScope(db);
    if (scoped === undefined || previousScope && scoped !== previousScope) {
      throw new Refused("installed-topic-serving-unavailable", "the page writer changed during this read; reopen the page");
    }
    if (scoped) {
      if (err.code !== "topic-writer-unavailable") throw err;
      for (const scope of [{ topics: true, dated: false }, { topics: false, dated: true }, { topics: false, dated: false }]) {
        try {
          const view = (tx: Tx) => notesView(tx, data, err.message,
            { topics: scope.topics ? [] : scoped.topicSlugs, ...(!scope.topics && scoped.topicNamespace ? { topicNamespace: true } : {}), dated: !scope.dated }, false, scoped.verifiedOmissions);
          return await scoped.read(scoped.verifiedOmissions ? view : tx => withSqlRead(tx, view), scope);
        } catch (failure) {
          if (!(failure instanceof Refused) || failure.code !== "topic-writer-unavailable") throw failure;
        }
      }
      throw err;
    }
    return notesView(db, data, err.message, { topics: [], dated: true }, true);
  }
}

async function notesView(sql: Tx, data: Selection, unavailable: string | null, unavailableGroups: UnavailableGroups, legacy = false, verifiedOmissions = false) {
  const excluded = (slug: string) => verifiedOmissions ? pageOmitted(sql, slug) : (unavailableGroups.topicNamespace && slug.startsWith("topics/")) || unavailableGroups.topics.includes(slug) || (unavailableGroups.dated && dated(slug));
  const [allPages, allBodies] = await Promise.all([legacy ? listOrdinaryPages(sql) : verifiedOmissions ? listVisiblePages(sql) : listPages(sql), sql<{ slug: string; body: string; entity_id: string | null; created_via: string }[]>`
    SELECT p.slug, p.body, p.entity_id,
      (SELECT via FROM page_version WHERE page_id = p.id ORDER BY version LIMIT 1) AS created_via
    FROM page p`]);
  const list = allPages.filter(p => !excluded(p.slug)), bodies = allBodies.filter(p => !excluded(p.slug));
  // This fallback excludes the dated group only. A separately registered
  // topic trial must retain its own refusal rather than expose stale rows.
  if (legacy && list.some(p => pageWriter(sql, p.slug))) {
    throw new Refused("topic-writer-unavailable", unavailable!);
  }
  const linksOf = new Map(bodies.map((b) => [b.slug, wikiLinks(b.body)]));
  const bySlug = new Map(bodies.map((b) => [b.slug, b]));
  const pages = list.map((p) => ({ ...p, links: (linksOf.get(p.slug) ?? []).filter((l) => linksOf.has(l) && l !== p.slug), entity_id: bySlug.get(p.slug)?.entity_id ?? null, created_via: bySlug.get(p.slug)?.created_via }));

  let page = null;
  if (data.slug && !excluded(data.slug)) {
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
      const missing = wikiLinks(view.body).filter((l) => !linksOf.has(l) && !excluded(l));
      // Who wrote each line now, so the editor can mark the agent's. Only for the newest version.
      const authors = view.version === view.head_version ? (await pageAuthors(sql, data.slug)).map((a) => (a.via === "agent" ? a.version : 0)) : [];
      const destination = view.version === view.head_version ? pageDestination(sql, view.slug) : null;
      page = { destination: destination?.path ?? null, fileCommand: destination?.command ?? null, view, history, diff, backlinks, missing, authors };
    } catch (err) {
      if (!(err instanceof NotFound)) throw err;
    }
  }

  // Placed here rather than in the browser, so the picture is drawn once and the same on both.
  const layout = data.graph
    ? Object.fromEntries(wikiLayout(pages.map((p) => ({ id: p.slug, group: folderOf(p.slug) })), pages.flatMap((p) => p.links.map((l) => [p.slug, l] as [string, string]))))
    : null;
  if (verifiedOmissions) {
    // Return broad scope plus only visible exceptions. Hidden inventory names
    // must not leak through outage metadata or missing-link creation offers.
    const exceptions = new Set([...pages.map(p => p.slug), ...bodies.flatMap(p => wikiLinks(p.body))].filter(slug => !excluded(slug)));
    const groups = pageOmissionGroups(sql);
    unavailableGroups = { topics: [], topicNamespace: groups.topics, topicCandidates: groups.topicCandidates, topicExceptions: [...exceptions], dated: groups.dated };
  }
  return { unavailable, unavailableGroups, pages, page, layout, filesEnabled: notebookFilesEnabled() };
}
