import type { Tx } from "../../db/client.js";
import { localYmd } from "../../shared/localTime.js";
import { clockNow } from "../clock.js";
import { env } from "../env.js";
import { listPeople } from "../people.js";
import { showEntity } from "./entities.js";
import { readPage } from "./pages.js";

export async function personHub(db: Tx, id: string) {
  const entity = await showEntity(db, id);
  const page = entity.page ? await readPage(db, entity.page) : null;
  const waiting = await db<{ id: string; title: string; due_at: Date | null; status: string }[]>`
    SELECT id, title, due_at, status FROM intent
    WHERE waiting_on_entity_id = ${id} AND status NOT IN ('done', 'archived')
    ORDER BY due_at NULLS LAST, created_at`;
  const [person] = (await listPeople(db, { filter: "all", q: entity.name, limit: 500 })).people.filter((p) => p.id === id);
  const timezone = env.LOR_TZ;
  return {
    entity,
    person: person ?? null,
    page: page ? { slug: page.slug, title: page.title, body: page.body, via: page.via, written_at: page.written_at } : null,
    waiting: waiting.map((w) => ({ id: w.id, title: w.title, status: w.status, due: w.due_at ? localYmd(timezone, w.due_at) : null })),
    today: localYmd(timezone, clockNow()),
    timezone,
  };
}
