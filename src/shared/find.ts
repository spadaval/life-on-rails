// Find or act (lor-uh4l): one search box that finds what exists and offers what can be done with
// it. Pure: the words that ask for an action, and which actions each kind of thing takes. Typing
// never acts; these only decide which buttons a result shows.

/** What a found thing can be asked to do: start a timer on it, log it (a habit), or open it. */
export type FindAction = "start" | "log" | "open";

/** What the first word asked for: one of the [FindAction]s, a new task, or the agent. */
export type FindVerb = FindAction | "add" | "ask";

/** The words that ask for an action, lower case. Anything else is part of what is searched for. */
const VERBS: Record<string, FindVerb> = {
  start: "start",
  time: "start",
  track: "start",
  log: "log",
  did: "log",
  open: "open",
  show: "open",
  add: "add",
  capture: "add",
  todo: "add",
  remind: "add",
  ask: "ask",
};

/**
 * Splits a leading verb off [query]: "start gym" is `start` and "gym". A verb alone, or a query
 * whose first word is no verb, searches for all of it. The term keeps the owner's spacing and case.
 */
export function splitVerb(query: string): { verb: FindVerb | null; term: string } {
  const q = query.trim();
  const m = /^(\S+)\s+(\S[\s\S]*)$/.exec(q);
  const verb = m ? VERBS[m[1]!.toLowerCase().replace(/:$/, "")] : undefined;
  return verb ? { verb, term: m![2]!.trim() } : { verb: null, term: q };
}

export type FindKind = "goal" | "project" | "habit" | "task" | "metric" | "person" | "note" | "record";

/**
 * What a found thing can do. A goal, project or open task the owner holds can have a timer started
 * on it (as Goals' Time this does); a habit can be logged; everything opens. Closed intents and the
 * agent's tasks only open.
 */
export function actionsFor(kind: FindKind, status: string | null = null, assignee: string | null = null): FindAction[] {
  const open = status === null || status === "active" || status === "waiting";
  if ((kind === "goal" || kind === "project") && open) return ["start", "open"];
  if (kind === "task" && open && assignee !== "agent") return ["start", "open"];
  if (kind === "habit" && open) return ["log", "open"];
  return ["open"];
}
