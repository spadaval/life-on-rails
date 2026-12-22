import type { Tx } from "../../db/client.js";
import { localYmd } from "../../shared/localTime.js";
import { wikiLinks } from "../../shared/wiki.js";
import { clockNow } from "../clock.js";
import { env } from "../env.js";
import { listPeople } from "../people.js";
import { pageOmissionGroups, pageOmitted, withSubjectRead } from "./client.js";
import { showEntity } from "./entities.js";
import { readPage } from "./pages.js";

/** A transfer cannot change which person owns the page between these queries. */
export function personHub(db: Tx, id: string) {
  return withSubjectRead(db, async tx => {
    const entity = await showEntity(tx, id);
    const page = entity.page ? await readPage(tx, entity.page) : null;
    const waiting = await tx<{ id: string; title: string; due_at: Date | null; status: string }[]>`
      SELECT id, title, due_at, status FROM intent
      WHERE waiting_on_entity_id = ${id} AND status NOT IN ('done', 'archived')
      ORDER BY due_at NULLS LAST, created_at`;
    const [person] = (await listPeople(tx, { filter: "all", q: entity.name, limit: 500 })).people.filter((p) => p.id === id);
    const timezone = env.LOR_TZ;
    return {
      entity,
      person: person ?? null,
      // A missing reference during an outage does not establish an empty page.
      notesUnavailable: !page && !!pageOmissionGroups(tx)?.topics,
      page: page ? { slug: page.slug, title: page.title, body: page.body, via: page.via, written_at: page.written_at,
        links: wikiLinks(page.body).filter(slug => !pageOmitted(tx, slug)) } : null,
      waiting: waiting.map((w) => ({ id: w.id, title: w.title, status: w.status, due: w.due_at ? localYmd(timezone, w.due_at) : null })),
      today: localYmd(timezone, clockNow()),
      timezone,
    };
  }, "wiki-links");
}
