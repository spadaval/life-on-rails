// /api/v1: the `lor` CLI's backend. One endpoint per verb; each handler calls
// the same function the UI calls, so every write has one implementation.
// Auth is a bearer token: LOR_AGENT_TOKEN for everything, or the cards token
// for /cards alone. The production entry also requires a loopback source
// address for /api/. Everything written here is stamped via=agent.
import { timingSafeEqual } from "node:crypto";
import { z, ZodError } from "zod";
import { sql } from "../../db/client.js";
import type { Json } from "../../shared/json.js";
import {
  pauseRunningBlock, recategorizeBlock, resumeRunningBlock, startManualBlock, stopRunningBlock,
} from "../attribution/blocks.js";
import { excludeTime, pendingDays, reconstructDay, releaseExclusion } from "../attribution/reconstruct.js";
import { env } from "../env.js";
import { BadInput, NotFound, Refused } from "../errors.js";
import { errorMessage, log } from "../log.js";
import { getGraph, getIntentDetail, getProjectCards, renderGraph, taskContextMarkdown } from "../graph.js";
import {
  INTENT_TYPES, LINK_KINDS, getIntent, unflagTask, assignTask, claimTask, nextQueuedTask, queueTask, commitHabit, commitMetric, completeTask, createIntentInTx, flagTask, linkIntents,
  unlinkEnds, updateIntent,
} from "../intents.js";
import { agentLog } from "../memory/agentLog.js";
import { getChanges } from "../memory/changes.js";
import { getContext } from "../memory/context.js";
import { resolveDate } from "../memory/day.js";
import { intentHistory, renderHistory } from "../history.js";
import "../memory/todaySection.js";
import "../memory/peopleSection.js";
import { PEOPLE_FILTERS, type PeopleFilter, birthdayLine, dueLine, listPeople } from "../people.js";
import { ENTITY_KINDS, findEntity, mergeEntities, showEntity, updateEntity, upsertEntity } from "../memory/entities.js";
import { createPage, pageHistory, readPage, searchPages, updatePage } from "../memory/pages.js";
import { SEARCH_KINDS, search } from "../memory/search.js";
import "../memory/worldSections.js";
import { markMailHandled, pendingMail } from "../mail/wake.js";
import { beginMailRun, mailEffect, notifyHeldMail, releaseMail } from "../mail/effects.js";
import { beginWork, captureWork, reportWork, reserveWork, workList } from "../work.js";
import { messageHistory, postInbox, sendMessage } from "../channel/channel.js";
import { whatsappChannel } from "../channel/client.js";
import { createCard, getCard, listCards, markReplyDelivered, replyToCard, setCardState, snoozeCard } from "../cards.js";
import { cardsToken } from "../cardsToken.js";
import { addPlace, addRule, deleteRule, listApps, listPlaces, listRules } from "../places.js";
import { getStatus } from "../status.js";
import { getToday, renderToday } from "../today.js";
import { wallOne } from "../trmnl/device.js";
import { clearPin, getPin, setPin } from "../trmnl/pin.js";
import { localTimeOnDay, localYmd } from "../../shared/localTime.js";
import { clockNow } from "../clock.js";

export interface ApiRequest {
  query: URLSearchParams;
  /** Captures from the route pattern. */
  params: string[];
  body: unknown;
}

type Handler = (req: ApiRequest) => Promise<unknown>;

interface Route {
  method: "GET" | "POST" | "PUT" | "DELETE";
  pattern: RegExp;
  handler: Handler;
}

const routes: Route[] = [];

export function route(method: Route["method"], pattern: RegExp, handler: Handler): void {
  routes.push({ method, pattern, handler });
}

// ---- shared input pieces ----

/** Every agent write names the T3 thread it came from. */
export const Thread = z.string().trim().min(1, "pass --thread <your T3 thread id>");
const Uuid = z.string().uuid();
const OptionalUuid = Uuid.nullish();

export function intParam(query: URLSearchParams, name: string): number | undefined {
  const raw = query.get(name);
  if (raw === null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new BadInput(`${name} must be a whole number`);
  return n;
}

export function timeParam(query: URLSearchParams, name: string): Date | undefined {
  const raw = query.get(name);
  if (!raw) return undefined;
  const t = new Date(raw);
  if (Number.isNaN(t.getTime())) throw new BadInput(`${name} must be an RFC 3339 time`);
  return t;
}

const slugOf = (params: string[]) => decodeURIComponent(params[0] ?? "");

// ---- the wall display ----

/** "18:00" is that time today, here; anything else must be an RFC 3339 time. */
function untilTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  if (/^\d{1,2}:\d{2}$/.test(value)) return localTimeOnDay(env.LOR_TZ, localYmd(env.LOR_TZ, clockNow()), value.padStart(5, "0"));
  return parseTime(value, "--until");
}

route("GET", /^\/wall$/, async () => {
  const now = clockNow();
  return { one: await wallOne(now), pin: await getPin(sql) };
});
route("POST", /^\/wall\/pin$/, async ({ body }) => {
  const d = z.object({ text: z.string(), why: z.string().nullish(), until: z.string().nullish(), thread: Thread }).parse(body);
  return setPin(sql, { text: d.text, why: d.why, until: untilTime(d.until), sourceRef: d.thread });
});
route("POST", /^\/wall\/unpin$/, async ({ body }) => {
  z.object({ thread: Thread }).parse(body);
  return clearPin(sql);
});

// ---- orientation ----

route("GET", /^\/context$/, async ({ query }) => {
  const task = query.get("task");
  if (task) return { task, markdown: await taskContextMarkdown(sql, Uuid.parse(task)) };
  return getContext(sql);
});
route("GET", /^\/status$/, async () => getStatus());
route("GET", /^\/changes$/, async ({ query }) => {
  const since = timeParam(query, "since");
  if (!since) throw new BadInput("--since <rfc3339> is required");
  return getChanges(sql, since);
});
route("GET", /^\/day$/, async ({ query }) => {
  const date = resolveDate(query.get("date"));
  const day = await getToday(sql, date);
  const page = await sql<{ body: string }[]>`SELECT body FROM page WHERE slug = ${"days/" + date}`;
  const notes = page[0]?.body ?? null;
  return { ...day, page: notes, markdown: renderToday(day) + (notes ? `\n## Day page\n\n${notes.trim()}\n` : "") };
});

// ---- search ----

route("GET", /^\/search$/, async ({ query }) => {
  const kinds = (query.get("in") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const k of kinds) {
    if (!(SEARCH_KINDS as readonly string[]).includes(k)) throw new BadInput(`--in takes ${SEARCH_KINDS.join(",")}`);
  }
  const results = await search(sql, {
    q: query.get("q") ?? "",
    in: kinds as (typeof SEARCH_KINDS)[number][],
    from: timeParam(query, "from"),
    to: timeParam(query, "to"),
    limit: intParam(query, "limit"),
  });
  return { results };
});

// ---- pages ----

route("GET", /^\/pages$/, async ({ query }) => ({
  results: await searchPages(sql, query.get("q") ?? "", intParam(query, "limit") ?? 10),
}));

route("GET", /^\/pages\/(.+)$/, async ({ params, query }) => {
  const slug = slugOf(params);
  if (query.get("history")) return { slug, results: await pageHistory(sql, slug) };
  return readPage(sql, slug, intParam(query, "version"));
});

const CreatePage = z.object({
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  entity_id: OptionalUuid,
  intent_id: OptionalUuid,
  note: z.string().nullish(),
  thread: Thread,
});

route("POST", /^\/pages$/, async ({ body }) => {
  const d = CreatePage.parse(body);
  return createPage(sql, {
    slug: d.slug,
    title: d.title,
    body: d.body,
    entityId: d.entity_id,
    intentId: d.intent_id,
    via: "agent",
    sourceRef: d.thread,
    note: d.note,
  });
});

const UpdatePage = z.object({
  base: z.number().int().optional(),
  body: z.string().optional(),
  find: z.string().optional(),
  replace: z.string().optional(),
  append: z.string().optional(),
  title: z.string().optional(),
  note: z.string().nullish(),
  dry_run: z.boolean().optional(),
  thread: Thread,
});

route("PUT", /^\/pages\/(.+)$/, async ({ params, body }) => {
  const d = UpdatePage.parse(body);
  return updatePage(sql, {
    slug: slugOf(params),
    base: d.base,
    body: d.body,
    find: d.find,
    replace: d.replace,
    append: d.append,
    title: d.title,
    dryRun: d.dry_run,
    via: "agent",
    sourceRef: d.thread,
    note: d.note,
  });
});

// ---- entities ----

const UpsertEntity = z.object({
  kind: z.enum(ENTITY_KINDS),
  name: z.string(),
  emails: z.array(z.string()).optional(),
  aliases: z.array(z.string()).optional(),
  identifiers: z.array(z.object({ kind: z.string(), value: z.string() })).optional(),
  thread: Thread,
});

route("POST", /^\/entities$/, async ({ body }) => {
  const d = UpsertEntity.parse(body);
  return upsertEntity(sql, {
    kind: d.kind,
    name: d.name,
    aliases: d.aliases,
    identifiers: [...(d.identifiers ?? []), ...(d.emails ?? []).map((value) => ({ kind: "email", value }))],
  });
});

route("GET", /^\/entities\/(.+)$/, async ({ params }) => showEntity(sql, slugOf(params)));

const MergeEntity = z.object({ from: z.string().min(1), thread: Thread });

route("POST", /^\/entities\/(.+)\/merge$/, async ({ params, body }) => {
  const d = MergeEntity.parse(body);
  const keep = await findEntity(sql, slugOf(params));
  if (!keep) throw new NotFound(`no entity matches ${JSON.stringify(slugOf(params))}`);
  const from = await findEntity(sql, d.from);
  if (!from) throw new NotFound(`no entity matches ${JSON.stringify(d.from)}`);
  return mergeEntities(sql, keep.id, from.id, d.thread);
});

const SetEntity = z.object({
  name: z.string().nullish(),
  add_aliases: z.array(z.string()).optional(),
  remove_aliases: z.array(z.string()).optional(),
  keep_in_touch_days: z.number().int().positive().nullish(),
  clear_keep_in_touch: z.boolean().optional(),
  birthday: z.string().nullish(),
  clear_birthday: z.boolean().optional(),
  priority: z.boolean().optional(),
  thread: Thread,
});

route("POST", /^\/entities\/(.+)$/, async ({ params, body }) => {
  const d = SetEntity.parse(body);
  const row = await findEntity(sql, slugOf(params));
  if (!row) throw new NotFound(`no entity matches ${JSON.stringify(slugOf(params))}`);
  return updateEntity(sql, row.id, {
    name: d.name ?? undefined,
    addAliases: d.add_aliases,
    removeAliases: d.remove_aliases,
    priority: d.priority,
    keepInTouchDays: d.clear_keep_in_touch ? null : (d.keep_in_touch_days ?? undefined),
    birthday: d.clear_birthday ? null : (d.birthday ?? undefined),
  });
});


route("GET", /^\/people$/, async ({ query }) => {
  const filter = (query.get("filter") ?? "important") as PeopleFilter;
  if (!(PEOPLE_FILTERS as readonly string[]).includes(filter)) throw new BadInput(`filter is one of ${PEOPLE_FILTERS.join(", ")}`);
  const { people, total } = await listPeople(sql, { filter, q: query.get("q") ?? undefined, limit: intParam(query, "limit") ?? 50, birthdayWindow: intParam(query, "days") ?? 7 });
  const lines = people.map((p) =>
    filter === "birthdays" ? `- ${birthdayLine(p)}` : p.keep_in_touch_days ? `- ${dueLine(p)}` : `- ${p.name}: ${p.days_since === null ? "never in touch" : `last in touch ${p.days_since} days ago`} (entity ${p.id})`,
  );
  return { results: people, total, markdown: `${total} ${filter === "important" ? "people who matter" : filter}${total > people.length ? `, first ${people.length}` : ""}\n\n${lines.join("\n")}\n` };
});

// ---- log ----

const LogEntry = z.object({ text: z.string().trim().min(1), intent_id: OptionalUuid, thread: Thread });

route("POST", /^\/log$/, async ({ body }) => {
  const d = LogEntry.parse(body);
  return agentLog(sql, { text: d.text, intentId: d.intent_id, thread: d.thread });
});

// ---- places, apps, and rules: what phone and place time stands for ----

route("GET", /^\/places$/, async () => listPlaces(sql));

const AddPlace = z.object({
  name: z.string(), lat: z.number(), lon: z.number(), radius_m: z.number().nullish(), intent_id: Uuid.nullish(), thread: Thread,
});

route("POST", /^\/places$/, async ({ body }) => {
  const d = AddPlace.parse(body);
  return addPlace(sql, { name: d.name, lat: d.lat, lon: d.lon, radiusM: d.radius_m, intentId: d.intent_id });
});

route("GET", /^\/apps$/, async ({ query }) => listApps(sql, Number(query.get("days") ?? 14) || 14));

route("GET", /^\/rules$/, async () => listRules(sql));

const AddRule = z.object({ app: z.string().nullish(), title: z.string().nullish(), place: z.string().nullish(), intent_id: Uuid, thread: Thread });

route("POST", /^\/rules$/, async ({ body }) => {
  const d = AddRule.parse(body);
  return addRule(sql, { app: d.app, title: d.title, place: d.place, intentId: d.intent_id });
});

route("DELETE", /^\/rules\/([0-9a-f-]{36})$/, async ({ params }) => deleteRule(sql, params[0]!));

// ---- mail waiting for the agent ----

route("GET", /^\/mail\/pending$/, async () => pendingMail(sql, { quietS: env.LOR_WAKE_QUIET_S, maxS: env.LOR_WAKE_MAX_S }));

const MailDone = z.object({ observation_ids: z.array(Uuid).min(1), thread: Thread });

route("POST", /^\/mail\/done$/, async ({ body }) => {
  const d = MailDone.parse(body);
  return markMailHandled(sql, d.observation_ids, d.thread);
});

route("POST", /^\/mail\/notify-held$/, async ({ body }) =>
  notifyHeldMail(sql, z.object({ thread: Thread }).parse(body).thread));

route("POST", /^\/mail\/begin$/, async ({ body }) => {
  const d = z.object({ gmail_ids: z.array(z.string().min(1)).min(1), thread: Thread }).parse(body);
  return beginMailRun(sql, d.thread, d.gmail_ids);
});

route("POST", /^\/mail\/retry$/, async ({ body }) => {
  const d = z.object({ observation_id: Uuid, note: z.string().trim().min(1), thread: Thread }).parse(body);
  return releaseMail(sql, d.observation_id, d.thread, d.note);
});

route("POST", /^\/intents\/([0-9a-f-]{36})\/unflag$/, async ({ params, body }) => {
  z.object({ thread: Thread }).parse(body);
  await unflagTask(sql, params[0]!);
  return getIntent(sql, params[0]!);
});

route("GET", /^\/work$/, async ({ query }) => ({ work: await workList(sql, query.has("all")) }));
route("POST", /^\/work\/capture$/, async ({ body }) => captureWork(sql, body));
route("POST", /^\/work\/reserve$/, async ({ body }) => {
  z.object({ thread: Thread }).parse(body);
  return { work: await reserveWork(sql) };
});
route("POST", /^\/work\/begin$/, async ({ body }) => beginWork(sql, body));
route("POST", /^\/work\/report$/, async ({ body }) => reportWork(sql, body));

// ---- follow-up cards ----
// `lor card` and T3's sidebar both use these. T3 has no thread of its own, so a writer is named by
// `created_by` on the create alone, and `thread` there is the card's original thread, not the writer.

route("GET", /^\/cards$/, async ({ query }) => {
  const state = query.get("state") ?? "open";
  if (state !== "open" && state !== "all") throw new BadInput("state is open or all");
  return { cards: await listCards(sql, { all: state === "all", replied: query.get("replied") === "1" }) };
});
route("POST", /^\/cards$/, async ({ body }) => createCard(sql, body));
route("GET", /^\/cards\/([^/]+)$/, async ({ params }) => ({ card: await getCard(sql, params[0]!) }));
route("POST", /^\/cards\/([^/]+)\/state$/, async ({ params, body }) => ({ card: await setCardState(sql, params[0]!, body) }));
route("POST", /^\/cards\/([^/]+)\/snooze$/, async ({ params, body }) => ({ card: await snoozeCard(sql, params[0]!, body) }));
route("POST", /^\/cards\/([^/]+)\/reply$/, async ({ params, body }) => ({ card: await replyToCard(sql, params[0]!, body) }));
route("POST", /^\/cards\/([^/]+)\/delivered$/, async ({ params, body }) => ({ card: await markReplyDelivered(sql, params[0]!, body) }));

// ---- the agent's own work ----

route("GET", /^\/work\/next$/, async () => ({ task: await nextQueuedTask(sql) }));
route("POST", /^\/intents\/([0-9a-f-]{36})\/queue$/, async ({ params, body }) => {
  z.object({ thread: Thread }).parse(body);
  return queueTask(sql, params[0]!);
});
route("POST", /^\/intents\/([0-9a-f-]{36})\/claim$/, async ({ params, body }) =>
  claimTask(sql, params[0]!, z.object({ thread: Thread }).parse(body).thread),
);

// ---- the channel ----

const MessageSend = z.object({
  whatsapp: z.boolean().default(false),
  text: z.string().trim().min(1),
  attach: z.string().min(1).nullish(),
  intent_id: Uuid.nullish(),
  thread: Thread,
  mail_id: z.string().min(1).nullish(),
});

route("POST", /^\/messages$/, async ({ body }) => {
  const d = MessageSend.parse(body);
  const input = { text: d.text, thread: d.thread, intentId: d.intent_id, attach: d.attach };
  return mailEffect(sql, d, d.whatsapp ? "whatsapp" : "inbox",
    (tx, beforeSend) => d.whatsapp ? sendMessage(sql, whatsappChannel, input, beforeSend) : postInbox(tx, input), d.whatsapp);
});

route("GET", /^\/messages$/, async ({ query }) => {
  const around = query.get("around");
  const since = query.get("since");
  return {
    results: await messageHistory(sql, {
      since: since ? new Date(since) : null,
      search: query.get("q"),
      around: around ? Uuid.parse(around) : null,
      limit: query.get("limit") ? z.coerce.number().int().min(1).parse(query.get("limit")) : undefined,
    }),
  };
});

// ---- the world model ----

route("GET", /^\/graph$/, async ({ query }) => {
  const graph = await getGraph(sql);
  const cards = await getProjectCards(sql, graph);
  const nodes = query.get("waiting") ? graph.nodes.filter((n) => n.status === "waiting") : graph.nodes;
  const categories = await sql<{ id: string; title: string }[]>`SELECT id, title FROM intent WHERE system ORDER BY title`;
  return { results: nodes, cards, categories: categories.map((c) => ({ id: c.id, title: c.title })), markdown: renderGraph(nodes, cards, categories) };
});

route("GET", /^\/intents\/([0-9a-f-]{36})$/, async ({ params }) => {
  return getIntentDetail(sql, params[0]!);
});

// Four weeks of a goal, project or habit: weekly hours, where they came from, sessions, logs.
route("GET", /^\/intents\/([0-9a-f-]{36})\/history$/, async ({ params }) => {
  const h = await intentHistory(sql, params[0]!);
  return { ...h, markdown: renderHistory(h) };
});

const CreateIntent = z.object({
  type: z.enum(INTENT_TYPES),
  title: z.string(),
  description: z.string().nullish(),
  parent_id: OptionalUuid,
  due_at: z.string().nullish(),
  waiting_on_entity_id: OptionalUuid,
  assignee: z.enum(["owner", "agent"]).nullish(),
  weight: z.number().nullish(),
  weekly_hour_target: z.number().nullish(),
  frequency: z.number().int().nullish(),
  frequency_horizon: z.enum(["day", "week"]).nullish(),
  estimate_hours: z.number().nullish(),
  /** Why it needs Sumeet: also flags it (see flagTask). */
  flag: z.string().trim().min(1).nullish(),
  /** With `flag`: Needs you only, no inbox message (the brief already says it). */
  quiet: z.boolean().nullish(),
  mail_id: z.string().min(1).nullish(),
  thread: Thread,
});

function parseTime(value: string | null | undefined, name: string): Date | null {
  if (!value) return null;
  const t = new Date(value);
  if (Number.isNaN(t.getTime())) throw new BadInput(`${name} must be an RFC 3339 time`);
  return t;
}

route("POST", /^\/intents$/, async ({ body }) => {
  const d = CreateIntent.parse(body);
  if (d.flag && d.type !== "task") throw new BadInput("only a task can be flagged");
  if (d.quiet && !d.flag) throw new BadInput("--quiet goes with --flag");
  return mailEffect(sql, d, d.flag ? "create_flag" : "create_task", async tx => {
    const created = await createIntentInTx(
      tx,
      {
        type: d.type,
        title: d.title,
        description: d.description,
        parentId: d.parent_id,
        dueAt: parseTime(d.due_at, "--due"),
        waitingOnEntityId: d.waiting_on_entity_id,
        assignee: d.assignee ?? undefined,
        threadRef: d.assignee === "agent" ? d.thread : null,
        weight: d.weight ?? undefined,
        weeklyHourTarget: d.weekly_hour_target,
        frequency: d.frequency,
        frequencyHorizon: d.frequency_horizon,
        estimateHours: d.estimate_hours,
      },
      { via: "agent", sourceRef: d.thread },
    );
    return d.flag ? flagTask(tx, created.id, d.flag, { quiet: d.quiet === true }) : created;
  });
});

const CreateLink = z.object({ from_id: Uuid, to_id: Uuid, kind: z.enum(LINK_KINDS), weight: z.number().min(0).nullish(), thread: Thread });

route("POST", /^\/links$/, async ({ body }) => {
  const d = CreateLink.parse(body);
  return linkIntents(sql, { fromId: d.from_id, toId: d.to_id, kind: d.kind, weight: d.weight ?? undefined }, { via: "agent", sourceRef: d.thread });
});

route("POST", /^\/links\/remove$/, async ({ body }) => {
  const d = CreateLink.omit({ weight: true }).parse(body);
  return unlinkEnds(sql, { fromId: d.from_id, toId: d.to_id, kind: d.kind });
});

route("POST", /^\/intents\/([0-9a-f-]{36})\/assign$/, async ({ params, body }) => {
  const d = z.object({ assignee: z.enum(["owner", "agent"]), thread: Thread }).parse(body);
  return assignTask(sql, params[0]!, d.assignee, d.thread);
});

route("POST", /^\/intents\/([0-9a-f-]{36})\/flag$/, async ({ params, body }) => {
  const d = z.object({ note: z.string(), quiet: z.boolean().nullish(), thread: Thread, mail_id: z.string().min(1).nullish() }).parse(body);
  return mailEffect(sql, d, "flag", tx => flagTask(tx, params[0]!, d.note, { quiet: d.quiet === true }));
});

// Only when Sumeet asks in the thread: pause, shelve, archive, or bring back a goal, project, or task.
route("POST", /^\/intents\/([0-9a-f-]{36})\/status$/, async ({ params, body }) => {
  const d = z.object({ status: z.enum(["active", "paused", "later", "archived"]), thread: Thread }).parse(body);
  return updateIntent(sql, params[0]!, { status: d.status });
});
// Only when Sumeet asks in the thread: move a task's due time, or clear it with "off".
route("POST", /^\/intents\/([0-9a-f-]{36})\/due$/, async ({ params, body }) => {
  const d = z.object({ due_at: z.string().nullable(), thread: Thread }).parse(body);
  return updateIntent(sql, params[0]!, { dueAt: parseTime(d.due_at, "<t>") });
});

// A project's card: the last concrete change and the one next step, each a sentence. Null clears one;
// a field left out stays as it is.
route("POST", /^\/intents\/([0-9a-f-]{36})\/set$/, async ({ params, body }) => {
  const d = z.object({ last_change: z.string().nullish(), next_step: z.string().nullish(), thread: Thread }).parse(body);
  if (d.last_change === undefined && d.next_step === undefined) throw new BadInput("give last_change, next_step or both");
  return updateIntent(sql, params[0]!, {
    ...(d.last_change !== undefined ? { lastChangeSummary: d.last_change } : {}),
    ...(d.next_step !== undefined ? { nextStepSummary: d.next_step } : {}),
  });
});

// A goal's few words for the wall display, or "off" to go back to its title.
route("POST", /^\/intents\/([0-9a-f-]{36})\/short$/, async ({ params, body }) => {
  const d = z.object({ short_title: z.string().nullable(), thread: Thread }).parse(body);
  return updateIntent(sql, params[0]!, { shortTitle: d.short_title });
});

route("POST", /^\/intents\/([0-9a-f-]{36})\/done$/, async ({ params, body }) => {
  const d = z.object({ memo: z.string().nullish(), thread: Thread }).parse(body);
  return completeTask(sql, params[0]!, { memo: d.memo, via: "agent", sourceRef: d.thread });
});

const Dated = z.object({ date: z.string().nullish(), memo: z.string().nullish(), thread: Thread });

route("POST", /^\/intents\/([0-9a-f-]{36})\/habit$/, async ({ params, body }) => {
  const d = Dated.parse(body);
  return commitHabit(sql, params[0]!, { date: d.date ? resolveDate(d.date) : undefined, memo: d.memo, via: "agent", sourceRef: d.thread });
});

route("POST", /^\/intents\/([0-9a-f-]{36})\/metric$/, async ({ params, body }) => {
  const d = Dated.extend({ value: z.number() }).parse(body);
  return commitMetric(sql, params[0]!, d.value, { date: d.date ? resolveDate(d.date) : undefined, memo: d.memo, via: "agent", sourceRef: d.thread });
});

// ---- time ----

const agentWho = (thread: string) => ({ via: "agent" as const, sourceRef: thread });

route("POST", /^\/timer\/(start|stop|pause|resume)$/, async ({ params, body }) => {
  const d = z.object({ intent_id: OptionalUuid, title: z.string().nullish(), thread: Thread }).parse(body);
  switch (params[0]) {
    case "start":
      return startManualBlock(sql, { intentId: d.intent_id, title: d.title }, agentWho(d.thread));
    case "stop":
      return { id: (await stopRunningBlock(sql, agentWho(d.thread))).id };
    case "pause":
      return pauseRunningBlock(sql);
    default:
      return resumeRunningBlock(sql, agentWho(d.thread));
  }
});

route("POST", /^\/blocks\/([0-9a-f-]{36})\/recategorize$/, async ({ params, body }) => {
  const d = z.object({ intent_id: Uuid, thread: Thread }).parse(body);
  await recategorizeBlock(sql, params[0]!, d.intent_id, agentWho(d.thread));
  return { ok: true };
});

// ---- reconstruction ----

const Instant = z.string().datetime({ offset: true }).transform((v) => new Date(v));
const EvidenceItem = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("t3_message"), thread: z.string().min(1).max(200), message: z.string().min(1).max(200), at: z.string().datetime({ offset: true }) }),
  z.object({ kind: z.literal("observation"), id: Uuid }),
  z.object({ kind: z.literal("calendar_event"), calendar_id: z.string().min(1).max(300), event_id: z.string().min(1).max(300) }),
  z.object({ kind: z.literal("block"), id: Uuid }),
]);
const Slice = z.object({
  t_start: Instant,
  t_end: Instant,
  intent_id: Uuid,
  source: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(1).max(500),
  evidence: z.array(EvidenceItem).min(1).max(500),
});

route("GET", /^\/reconstruct\/pending$/, async () => pendingDays(sql));

route("POST", /^\/reconstruct$/, async ({ body }) => {
  const d = z.object({ date: z.string(), base: z.string().min(1), slices: z.array(Slice).max(200), thread: Thread }).parse(body);
  return reconstructDay(sql, { date: resolveDate(d.date), base: d.base, slices: d.slices, thread: d.thread });
});

route("POST", /^\/exclusions$/, async ({ body }) => {
  const d = z.object({ t_start: Instant, t_end: Instant, note: z.string().max(200).nullish(), thread: Thread }).parse(body);
  return excludeTime(sql, { tStart: d.t_start, tEnd: d.t_end, note: d.note }, agentWho(d.thread));
});

route("DELETE", /^\/exclusions\/([0-9a-f-]{36})$/, async ({ params, body }) => {
  Thread.parse((body as { thread?: unknown }).thread);
  return releaseExclusion(sql, params[0]!);
});

// ---- dispatch ----

/** Content-Length is set here because nothing below adds it, and T3's preview tunnel (HTTP/1.0) needs it to know a reply is whole. */
function json(status: number, body: Json): Response {
  const bytes = Buffer.from(JSON.stringify(body));
  return new Response(bytes, { status, headers: { "content-type": "application/json", "content-length": String(bytes.length) } });
}

const refusal = (err: Refused): Response => json(409, { error: { code: err.code, message: err.message, detail: err.detail } });

const CARDS = /^\/cards(\/|$)/;

const sameToken = (given: Buffer, token: string): boolean => {
  const b = Buffer.from(token);
  return b.length > 0 && given.length === b.length && timingSafeEqual(given, b);
};

/** With LOR_CARDS_READ_ONLY on, every card write is refused here, before its body is read or its card looked up. */
const cardsMoved = (request: Request, path: string): boolean => env.LOR_CARDS_READ_ONLY && request.method === "POST" && CARDS.test(path);

/** `path` must be the very string the routes are matched on, so that no spelling is a card here and something else there. */
function authorized(request: Request, path: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  return sameToken(given, env.LOR_AGENT_TOKEN) || (CARDS.test(path) && sameToken(given, cardsToken()));
}

export async function handleApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/v1/, "") || "/";
  if (!authorized(request, path)) {
    return json(401, { error: { code: "unauthorized", message: "missing or wrong bearer token" } });
  }
  if (cardsMoved(request, path)) {
    return refusal(new Refused("cards-moved", "follow-up cards have moved from LoR to Atelier, and LoR no longer changes them; use `atelier card` instead"));
  }
  let body: unknown = undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const text = await request.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return json(400, { error: { code: "bad-json", message: "request body is not JSON" } });
      }
    }
  }
  for (const r of routes) {
    if (r.method !== request.method) continue;
    const m = r.pattern.exec(path);
    if (!m) continue;
    try {
      const data = await r.handler({ query: url.searchParams, params: m.slice(1), body: body ?? {} });
      return json(200, (data ?? {}) as Json);
    } catch (err) {
      if (err instanceof Refused) return refusal(err);
      if (err instanceof NotFound) return json(404, { error: { code: "not-found", message: err.message } });
      if (err instanceof BadInput) return json(400, { error: { code: "bad-input", message: err.message } });
      if (err instanceof ZodError) {
        const message = err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
        return json(400, { error: { code: "bad-input", message } });
      }
      log("error", "api error", { path, method: request.method, err: errorMessage(err) });
      return json(500, { error: { code: "server-error", message: errorMessage(err) } });
    }
  }
  return json(404, { error: { code: "no-such-endpoint", message: `${request.method} ${path}` } });
}
