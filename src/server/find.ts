// Find or act (lor-uh4l): what the dashboard's search and the launcher's search show for a query.
// The things that exist, each with what it can do, and what a new task or a question for the agent
// would be. Nothing here writes: an action is taken only by the owner's tap or click on it.
import type { Tx } from "../db/client.js";
import { type FindAction, type FindKind, type FindVerb, actionsFor, splitVerb } from "../shared/find.js";
import { type Ymd, localYmd } from "../shared/localTime.js";
import { parseQuickAdd } from "../shared/quickAdd.js";
import { clockNow } from "./clock.js";
import { env } from "./env.js";
import { entityNames } from "./memory/entities.js";
import { type SearchHit, type SearchKind, search } from "./memory/search.js";

export interface FindHit {
  kind: FindKind;
  /** A page's slug; otherwise the row's id. */
  id: string;
  title: string;
  /** One line under the title: what it counts toward, an entity's kind, a snippet. */
  sub: string;
  /** Where it opens on the dashboard. */
  path: string;
  actions: FindAction[];
}

export interface Found {
  query: string;
  /** The action the first word asked for, if any ("start gym"). */
  verb: FindVerb | null;
  /** What was searched for: the query without its verb. */
  term: string;
  hits: FindHit[];
  /** The hits can all take the verb's action; false when none could and these are what was found instead. */
  fits: boolean;
  /**
   * The verb names an action that more than one hit can take ("start gym" with two gym projects):
   * the hits are the choices, and none is taken for the owner.
   */
  choices: boolean;
  /** The task an explicit Add would create: the term read as quick add reads it (a date in words, `#parent`). */
  capture: {
    title: string; due: Ymd | null; parentId: string | null; parentName: string | null;
    /** `@agent`: the agent's task. */
    assignee: "owner" | "agent";
    /** `@Person`: waiting on them. */
    waitingOnId: string | null; waitingOnName: string | null;
  } | null;
  /** What Ask Agent would send. */
  ask: string | null;
}

const KINDS_WEB: SearchKind[] = ["intent", "entity", "page", "obs"];

/** Search's hits as Find's: each intent with its kind, state, first parent and actions. */
async function hitsFor(db: Tx, raw: SearchHit[]): Promise<FindHit[]> {
  const intentIds = raw.filter((h) => h.kind === "intent").map((h) => h.id);
  const intents = intentIds.length
    ? await db<{ id: string; type: string; status: string; assignee: string; parent: string | null }[]>`
        SELECT i.id, i.type::text, i.status::text, i.assignee::text,
               (SELECT p.title FROM intent_link l JOIN intent p ON p.id = l.to_id
                 WHERE l.from_id = i.id AND l.kind = 'measures' AND p.status <> 'archived' ORDER BY p.title LIMIT 1) AS parent
        FROM intent i WHERE i.id = ANY(${intentIds}::uuid[])`
    : [];
  const byId = new Map(intents.map((i) => [i.id, i]));
  const hits: FindHit[] = [];
  for (const h of raw) {
    if (h.kind === "intent") {
      const i = byId.get(h.id);
      if (!i) continue;
      const kind = i.type as FindKind;
      const sub = [i.status === "active" ? null : i.status, i.assignee === "agent" ? "with the agent" : null, i.parent].filter(Boolean).join(" · ");
      hits.push({ kind, id: h.id, title: h.title, sub: `${kind}${sub ? ` · ${sub}` : ""}`, path: `/goals?id=${h.id}`, actions: actionsFor(kind, i.status, i.assignee) });
    } else if (h.kind === "entity") {
      hits.push({ kind: "person", id: h.id, title: h.title, sub: h.snippet.split(" · ")[0] ?? "", path: `/people?id=${h.id}`, actions: ["open"] });
    } else if (h.kind === "page") {
      hits.push({ kind: "note", id: h.id, title: h.title, sub: "note", path: `/notes?slug=${encodeURIComponent(h.id)}`, actions: ["open"] });
    } else {
      hits.push({ kind: "record", id: h.id, title: h.title || "(untitled)", sub: h.snippet.slice(0, 120), path: `/?obs=${h.id}`, actions: ["open"] });
    }
  }
  return hits;
}

/**
 * Finds [query]: up to [limit] hits over intents, people and notes (and the record, with
 * `records`), each with its actions. A leading verb keeps the hits that can take it.
 */
export async function find(db: Tx, query: string, opts: { limit?: number; records?: boolean } = {}): Promise<Found> {
  const { verb, term } = splitVerb(query);
  const limit = opts.limit ?? 12;
  if (!term) return { query, verb, term, hits: [], fits: true, choices: false, capture: null, ask: null };

  const kinds = opts.records ? KINDS_WEB : KINDS_WEB.filter((k) => k !== "obs");
  // "start …" and "log …" look first among what can be started or logged, before any limit. When
  // nothing can ("start run" for a habit), everything found shows, each with its own actions.
  // Open, add and ask keep everything.
  const actionable = verb === "start" ? (["goal", "project", "task"] as const) : verb === "log" ? (["habit"] as const) : null;
  let hits = actionable ? await hitsFor(db, await search(db, { q: term, in: ["intent"], actionable: [...actionable], limit })) : [];
  const fits = !actionable || hits.length > 0;
  if (!hits.length) hits = await hitsFor(db, await search(db, { q: term, in: kinds, limit }));
  hits = hits.slice(0, limit);
  const choices = fits && (verb === "start" || verb === "log" || verb === "open") && hits.length > 1;

  const today = localYmd(env.LOR_TZ, clockNow());
  const [parents, people] = await Promise.all([
    db<{ id: string; name: string }[]>`
      SELECT id, title AS name FROM intent
      WHERE NOT system AND type IN ('goal', 'project', 'habit') AND status IN ('active', 'waiting') ORDER BY lower(title)`,
    entityNames(db),
  ]);
  const parsed = parseQuickAdd(term, { today, parents, people });
  // Words that start with "ask" are a question for the agent, not a task to add.
  const capture = parsed.title && verb !== "ask"
    ? {
        title: parsed.title, due: parsed.due, parentId: parsed.parentId, parentName: parents.find((p) => p.id === parsed.parentId)?.name ?? null,
        assignee: parsed.assignee, waitingOnId: parsed.waitingOnId, waitingOnName: people.find((p) => p.id === parsed.waitingOnId)?.name ?? null,
      }
    : null;
  return { query, verb, term, hits, fits, choices, capture, ask: term };
}
