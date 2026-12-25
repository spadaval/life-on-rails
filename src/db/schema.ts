// Drizzle schema. Source for `pnpm db:generate`; queries are written as SQL
// with postgres.js, so this file exists for migrations, not for an ORM layer.
//
// Deletes (spec: Data model):
//   RESTRICT  commitment.intent_id, commitment.time_block_id, time_block.intent_id
//   SET NULL  time_block.commitment_id, time_block.rule_id, observation.intent_hint
// time_block → commitment → time_block is a cycle; drizzle-kit emits the
// constraints after both tables exist.
//
// Kept for their rows, with no code that reads or writes them (lor-00gq):
// the tables `proposal`, `score_snapshot` and `money_*`, and the columns
// `intent.completion_weight`, `intent.goal_mix`, `intent.google_task_id` and
// `commitment.proposal_id`. They stay declared here so `pnpm db:generate`
// never writes a DROP for them.
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

export const intentType = pgEnum("intent_type", ["goal", "project", "habit", "task", "metric"]);
// `waiting` = a task blocked on someone else. `later` = hidden by Reset Visibility.
export const intentStatus = pgEnum("intent_status", ["active", "waiting", "paused", "later", "done", "archived"]);
export const horizon = pgEnum("horizon", ["day", "week"]);
export const metricKind = pgEnum("metric_kind", ["five_point", "numeric", "duration_hours", "derived"]);
export const linkKind = pgEnum("link_kind", ["measures", "blocks", "derived_from"]);
export const proposalKind = pgEnum("proposal_kind", ["time_attribution"]);
export const proposalStatus = pgEnum("proposal_status", ["pending", "accepted", "rejected", "expired"]);
export const commitmentKind = pgEnum("commitment_kind", [
  "habit_completion",
  "metric_value",
  "time_spent",
  "task_done",
  "note",
]);
// auto_activity: phone app use; place: time at a known place. Both are fill, like calendar.
// `inferred`: a block the nightly reconstruction wrote from evidence (src/server/attribution/reconstruct.ts).
export const blockOrigin = pgEnum("block_origin", ["auto_activity", "calendar", "manual", "merged", "place", "inferred"]);

export const intent = pgTable(
  "intent",
  {
    id: uuid("id").primaryKey(),
    type: intentType("type").notNull(),
    title: text("title").notNull(),
    // Goals: the few words the wall display prints where the title would not fit.
    shortTitle: text("short_title"),
    description: text("description"),
    status: intentStatus("status").notNull().default("active"),
    weight: real("weight").notNull().default(1),
    weeklyHourTarget: real("weekly_hour_target"),
    frequency: integer("frequency"),
    frequencyHorizon: horizon("frequency_horizon").default("day"),
    // Habits: which sensor's evidence is shown beside it (src/server/habitEvidence.ts). Null reads it from the
    // title; `none` shows none. Evidence is only shown: it never logs, counts toward or advances the habit.
    evidenceSource: text("evidence_source"),
    // Habit mix α only.
    // Historical: the decay scorer's mixes. Nothing reads them.
    completionWeight: real("completion_weight").default(0.7),
    goalMix: real("goal_mix").default(0.7),
    // Uncategorized / Meetings: cannot be archived or deleted.
    system: boolean("system").notNull().default(false),
    metricKind: metricKind("metric_kind"),
    metricMin: real("metric_min"),
    metricMax: real("metric_max"),
    estimateHours: real("estimate_hours"),
    dueAt: ts("due_at"),
    snoozedUntil: ts("snoozed_until"),
    // status=waiting: who owes the next move, and since when.
    waitingOnEntityId: uuid("waiting_on_entity_id").references((): AnyPgColumn => entity.id, { onDelete: "set null" }),
    waitingSince: ts("waiting_since"),
    // Set for tasks imported from Google Tasks. A column, not meta: code branches on it.
    googleTaskId: text("google_task_id"),
    // Tasks: who is doing it. `agent` is all that delegated work is.
    assignee: text("assignee").notNull().default("owner"),
    threadRef: text("thread_ref"), // the T3 thread working an agent-assigned task
    // Tasks: the agent asked for the owner's attention ("Needs you"), and why.
    // notified_at: when the phone was handed it, so it notifies once.
    flaggedAt: ts("flagged_at"),
    flagNote: text("flag_note"),
    notifiedAt: ts("notified_at"),
    // Waiting for the work run to start a thread on it; cleared when one does.
    queuedAt: ts("queued_at"),
    // Projects: the card's two sentences, written by the owner or the agent. Unset, the card reads them
    // from the tasks and committed time instead (src/server/projectCards.ts). last_change_at: when it was said.
    lastChangeSummary: text("last_change_summary"),
    lastChangeAt: ts("last_change_at"),
    nextStepSummary: text("next_step_summary"),
    via: text("via").notNull().default("ui"), // ui | agent | job: who created it
    sourceRef: text("source_ref"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    archivedAt: ts("archived_at"),
  },
  (t) => [
    index("intent_type_status_idx").on(t.type, t.status),
    uniqueIndex("intent_google_task_idx").on(t.googleTaskId).where(sql`google_task_id is not null`),
    check("intent_weight_nonneg", sql`${t.weight} >= 0`),
    check("intent_assignee_known", sql`${t.assignee} IN ('owner', 'agent')`),
    check("intent_evidence_source_known", sql`${t.evidenceSource} IN ('movement', 'calls', 'messages', 'none')`),
  ],
);

// from_id = child / source, to_id = parent / target.
export const intentLink = pgTable(
  "intent_link",
  {
    id: uuid("id").primaryKey(),
    fromId: uuid("from_id")
      .notNull()
      .references(() => intent.id, { onDelete: "cascade" }),
    toId: uuid("to_id")
      .notNull()
      .references(() => intent.id, { onDelete: "cascade" }),
    kind: linkKind("kind").notNull(),
    weight: real("weight").notNull().default(1),
    meta: jsonb("meta").notNull().default({}),
    via: text("via").notNull().default("ui"),
    sourceRef: text("source_ref"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("intent_link_unique").on(t.fromId, t.toId, t.kind),
    index("intent_link_to_idx").on(t.toId),
    index("intent_link_from_idx").on(t.fromId),
    check("intent_link_weight_nonneg", sql`${t.weight} >= 0`),
    check("intent_link_not_self", sql`${t.fromId} <> ${t.toId}`),
  ],
);

export const tag = pgTable("tag", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const intentTag = pgTable(
  "intent_tag",
  {
    intentId: uuid("intent_id")
      .notNull()
      .references(() => intent.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.intentId, t.tagId] })],
);

export const observation = pgTable(
  "observation",
  {
    id: uuid("id").primaryKey(),
    tStart: ts("t_start").notNull(),
    tEnd: ts("t_end"),
    device: text("device").notNull(),
    source: text("source").notNull(),
    app: text("app"),
    calendarId: text("calendar_id"),
    title: text("title"),
    url: text("url"),
    payload: jsonb("payload").notNull().default({}),
    intentHint: uuid("intent_hint").references(() => intent.id, { onDelete: "set null" }),
    ingestedAt: ts("ingested_at").notNull().defaultNow(),
    // Message text (texts, WhatsApp) is searchable along with the title.
    search: tsvector("search").generatedAlwaysAs(sql`to_tsvector('english', coalesce(title, '') || ' ' || coalesce(payload->>'text', ''))`),
    // What it is: app, launch, location, steps, call, sms, whatsapp, mail; null for calendar, agent and manual rows.
    kind: text("kind").generatedAlwaysAs(sql`CASE WHEN source = 'gmail' THEN 'mail' ELSE payload->>'kind' END`),
    // Who a call, text, WhatsApp message or mail was with, as entity identifiers ("phone:+1415…",
    // "email:a@b.com", "domain:b.com", "whatsapp_group:…@g.us"). A group message is with the group,
    // not with everyone in it. Derived by observation_parties() (migration 0010).
    parties: text("parties").array().generatedAlwaysAs(sql`observation_parties(source, payload)`),
    // Who wrote an incoming message or mail, as an identifier; null when the owner did.
    author: text("author").generatedAlwaysAs(sql`observation_author(source, payload)`),
  },
  (t) => [
    index("observation_time_idx").on(t.tStart),
    index("observation_source_time_idx").on(t.source, t.tStart),
    index("observation_kind_time_idx").on(t.kind, t.tStart),
    index("observation_parties_idx").using("gin", t.parties),
    index("observation_author_idx").on(t.author),
    index("observation_ingested_idx").on(t.ingestedAt),
    index("observation_search_idx").using("gin", t.search),
  ],
);

// Historical: the suggestions the evening confirm accepted or rejected. Nothing reads or writes it.
export const proposal = pgTable(
  "proposal",
  {
    id: uuid("id").primaryKey(),
    kind: proposalKind("kind").notNull().default("time_attribution"),
    status: proposalStatus("status").notNull().default("pending"),
    confidence: real("confidence").notNull(),
    timeBlockId: uuid("time_block_id")
      .notNull()
      .references((): AnyPgColumn => timeBlock.id, { onDelete: "cascade" }),
    // Null only after the intent was deleted; a live proposal always has one.
    intentId: uuid("intent_id").references(() => intent.id, { onDelete: "set null" }),
    payload: jsonb("payload").notNull().default({}),
    reason: text("reason"),
    via: text("via").notNull().default("ui"), // ui | agent | rule | job
    sourceRef: text("source_ref"), // for agent writes, the T3 thread id
    createdAt: ts("created_at").notNull().defaultNow(),
    resolvedAt: ts("resolved_at"),
  },
  (t) => [
    index("proposal_pending_idx").on(t.status, t.createdAt).where(sql`status = 'pending'`),
    index("proposal_block_idx").on(t.timeBlockId),
    check("proposal_confidence_range", sql`${t.confidence} BETWEEN 0 AND 1`),
  ],
);

export const commitment = pgTable(
  "commitment",
  {
    id: uuid("id").primaryKey(),
    kind: commitmentKind("kind").notNull(),
    intentId: uuid("intent_id")
      .notNull()
      .references(() => intent.id, { onDelete: "restrict" }),
    t: ts("t").notNull(),
    tEnd: ts("t_end"),
    // Display-only for time_spent; hours are recomputed from [t, t_end].
    value: real("value"),
    memo: text("memo"),
    proposalId: uuid("proposal_id").references((): AnyPgColumn => proposal.id, { onDelete: "set null" }),
    timeBlockId: uuid("time_block_id").references((): AnyPgColumn => timeBlock.id, { onDelete: "restrict" }),
    via: text("via").notNull().default("ui"),
    sourceRef: text("source_ref"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("commitment_intent_t_idx").on(t.intentId, t.t),
    index("commitment_kind_t_idx").on(t.kind, t.t),
    uniqueIndex("commitment_one_time_spent_per_block").on(t.timeBlockId).where(sql`kind = 'time_spent'`),
  ],
);

export const timeBlock = pgTable(
  "time_block",
  {
    id: uuid("id").primaryKey(),
    tStart: ts("t_start").notNull(),
    tEnd: ts("t_end"), // null = open (running or paused)
    pausedAt: ts("paused_at"),
    origin: blockOrigin("origin").notNull(),
    intentId: uuid("intent_id").references(() => intent.id, { onDelete: "restrict" }),
    calendarId: text("calendar_id"),
    calendarEventId: text("calendar_event_id"), // several fragments of one event share it
    title: text("title"),
    note: text("note"),
    idleS: integer("idle_s").notNull().default(0),
    // Denormalized; the truth is `commitment`.
    committed: boolean("committed").notNull().default(false),
    commitmentId: uuid("commitment_id").references((): AnyPgColumn => commitment.id, { onDelete: "set null" }),
    // The rule that gave an uncommitted fill block its label; `applyAutoRules` commits the block when that rule is auto-apply.
    ruleId: uuid("rule_id").references((): AnyPgColumn => attributionRule.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("time_block_day_idx").on(t.tStart),
    uniqueIndex("time_block_one_open").on(sql`(true)`).where(sql`t_end is null`),
    index("time_block_calendar_event_idx")
      .on(t.calendarId, t.calendarEventId)
      .where(sql`origin = 'calendar'`),
  ],
);

export const timeBlockObservation = pgTable(
  "time_block_observation",
  {
    blockId: uuid("block_id")
      .notNull()
      .references(() => timeBlock.id, { onDelete: "cascade" }),
    observationId: uuid("observation_id")
      .notNull()
      .references(() => observation.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.blockId, t.observationId] })],
);

// What reconstruction wrote, one row per `inferred` block: the bounds, label and commitment it
// committed, and why. The block is the process's own ("untouched") only while it still has exactly
// these bounds, this label and this commitment; any owner edit makes it the owner's.
export const timeInference = pgTable("time_inference", {
  blockId: uuid("block_id")
    .primaryKey()
    .references(() => timeBlock.id, { onDelete: "cascade" }),
  commitmentId: uuid("commitment_id").notNull(),
  intentId: uuid("intent_id").notNull(),
  tStart: ts("t_start").notNull(),
  tEnd: ts("t_end").notNull(),
  source: text("source").notNull(),
  reason: text("reason").notNull(),
  // [{kind: "t3_message", thread, message, at} | {kind: "observation", id}]
  evidence: jsonb("evidence").notNull().default([]),
  sourceRef: text("source_ref"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// Time the owner said to leave unknown: reconstruction never writes into it, whatever blocks fill it later.
export const timeExclusion = pgTable(
  "time_exclusion",
  {
    id: uuid("id").primaryKey(),
    tStart: ts("t_start").notNull(),
    tEnd: ts("t_end").notNull(),
    note: text("note"),
    via: text("via").notNull().default("ui"),
    sourceRef: text("source_ref"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("time_exclusion_span_idx").on(t.tStart, t.tEnd), check("time_exclusion_order", sql`${t.tEnd} > ${t.tStart}`)],
);

// Mood and energy, when the owner chose to note them (lor-0j7o). Each 1 to 5, either may be left out.
// Nothing asks for an entry and nothing scores them; the weekly review shows them beside the activity.
export const checkin = pgTable(
  "checkin",
  {
    id: uuid("id").primaryKey(),
    t: ts("t").notNull(),
    mood: integer("mood"),
    energy: integer("energy"),
    note: text("note"),
    via: text("via").notNull().default("ui"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("checkin_t_idx").on(t.t),
    check("checkin_something", sql`${t.mood} IS NOT NULL OR ${t.energy} IS NOT NULL`),
    check("checkin_mood_range", sql`${t.mood} BETWEEN 1 AND 5`),
    check("checkin_energy_range", sql`${t.energy} BETWEEN 1 AND 5`),
  ],
);

// Local days whose evidence changed after they ended, waiting for the nightly reconstruction.
// `token` is new on every change and never reused, so a run that read an older change does not
// clear a newer one, even after the entry was cleared and queued again.
export const reconstructQueue = pgTable("reconstruct_queue", {
  day: text("day").primaryKey(), // YYYY-MM-DD, local
  token: uuid("token").notNull(),
  queuedAt: ts("queued_at").notNull().defaultNow(),
});

export const attributionRule = pgTable("attribution_rule", {
  id: uuid("id").primaryKey(),
  matchDevice: text("match_device"),
  matchApp: text("match_app"), // exact, or a * / ? glob
  matchTitle: text("match_title"), // case-insensitive regex; ≤200 chars, must compile
  matchUrl: text("match_url"), // * glob on origin + path
  matchPlace: uuid("match_place").references((): AnyPgColumn => entity.id, { onDelete: "cascade" }), // a place entity
  intentId: uuid("intent_id")
    .notNull()
    .references(() => intent.id, { onDelete: "cascade" }),
  autoApply: boolean("auto_apply").notNull().default(false),
  priority: integer("priority").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const googleSyncState = pgTable("google_sync_state", {
  calendarId: text("calendar_id").primaryKey(),
  summary: text("summary"),
  lastPolledAt: ts("last_polled_at"),
  lastError: text("last_error"),
});

export const googleEvent = pgTable(
  "google_event",
  {
    calendarId: text("calendar_id")
      .notNull()
      .references(() => googleSyncState.calendarId, { onDelete: "cascade" }),
    eventId: text("event_id").notNull(), // the instance id; recurring instances differ
    title: text("title"),
    tStart: ts("t_start").notNull(), // all-day events store their local-day bounds
    tEnd: ts("t_end").notNull(),
    allDay: boolean("all_day").notNull().default(false),
    status: text("status").notNull().default("confirmed"), // confirmed | tentative | cancelled
    // What decides whether an event fills the actual lane (see calendarSync.fillsActual).
    transparency: text("transparency").notNull().default("opaque"), // opaque | transparent ("free")
    eventType: text("event_type").notNull().default("default"),
    selfResponse: text("self_response"), // the owner's RSVP, when the event has attendees
    // The other attendees' addresses, lowercased: who the owner met.
    attendees: text("attendees").array().notNull().default(sql`'{}'::text[]`),
    htmlLink: text("html_link"),
    payload: jsonb("payload").notNull().default({}),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.calendarId, t.eventId] }), index("google_event_span_idx").on(t.tStart, t.tEnd)],
);

export const jobRun = pgTable(
  "job_run",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
    status: text("status").notNull(), // running | ok | error
    error: text("error"),
    stats: jsonb("stats").notNull().default({}),
  },
  (t) => [index("job_run_name_started_idx").on(t.name, t.startedAt)],
);

// Historical: the decay scorer's daily snapshots. Nothing reads or writes it.
export const scoreSnapshot = pgTable(
  "score_snapshot",
  {
    intentId: uuid("intent_id")
      .notNull()
      .references(() => intent.id, { onDelete: "cascade" }),
    asOf: date("as_of").notNull(), // local date
    score: real("score"), // null = undefined (nothing to score yet)
    parts: jsonb("parts").notNull(), // the terms the score was mixed from
  },
  (t) => [primaryKey({ columns: [t.intentId, t.asOf] })],
);

// ---- Memory: entities and the wiki ----

export const entity = pgTable(
  "entity",
  {
    id: uuid("id").primaryKey(),
    kind: text("kind").notNull(), // person | org | place | thing | group
    name: text("name").notNull(),
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    // Mail from this entity skips the wake debounce.
    priority: boolean("priority").notNull().default(false),
    // Set for people imported from Google Contacts ("people/c123..."). Google is the source for their name and birthday.
    googleContactId: text("google_contact_id").unique(),
    // Birthday: month and day, year when known.
    birthdayMonth: integer("birthday_month"),
    birthdayDay: integer("birthday_day"),
    birthdayYear: integer("birthday_year"),
    // Keep in touch at least this often; null = no expectation.
    keepInTouchDays: integer("keep_in_touch_days"),
    // The name was chosen in LoR: a contacts sync keeps it and files Google's name as an alias.
    namePinned: boolean("name_pinned").notNull().default(false),
    // Places: where, and how near counts as being there.
    lat: real("lat"),
    lon: real("lon"),
    radiusM: real("radius_m"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("entity_name_trgm").using("gin", t.name.op("gin_trgm_ops")),
    check("entity_kind_known", sql`${t.kind} IN ('person', 'org', 'place', 'thing', 'group')`),
    check("entity_birthday_valid", sql`(${t.birthdayMonth} IS NULL) = (${t.birthdayDay} IS NULL) AND (${t.birthdayMonth} IS NULL OR (${t.birthdayMonth} BETWEEN 1 AND 12 AND ${t.birthdayDay} BETWEEN 1 AND 31))`),
    check("entity_keep_in_touch_positive", sql`${t.keepInTouchDays} IS NULL OR ${t.keepInTouchDays} > 0`),
  ],
);

// Where an incremental sync got to (the Google Contacts sync token).
export const syncCursor = pgTable("sync_cursor", {
  name: text("name").primaryKey(),
  token: text("token"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// How an entity is recognised in raw data (a mail From:, a calendar attendee).
export const entityIdentifier = pgTable(
  "entity_identifier",
  {
    entityId: uuid("entity_id")
      .notNull()
      .references(() => entity.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // email | phone | handle | domain | whatsapp_group
    value: text("value").notNull(), // lowercased
  },
  (t) => [primaryKey({ columns: [t.kind, t.value] }), index("entity_identifier_entity_idx").on(t.entityId)],
);

// Who belongs to a group, by identifier. Matched to people at read time, so a
// member LoR does not know yet counts once they are added. Replaced on each import.
export const entityMember = pgTable(
  "entity_member",
  {
    entityId: uuid("entity_id")
      .notNull()
      .references(() => entity.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.entityId, t.kind, t.value] }), index("entity_member_value_idx").on(t.kind, t.value)],
);

// One page per subject. Plain markdown, complete in itself.
export const page = pgTable(
  "page",
  {
    id: uuid("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    entityId: uuid("entity_id")
      .unique()
      .references(() => entity.id, { onDelete: "set null" }),
    intentId: uuid("intent_id")
      .unique()
      .references(() => intent.id, { onDelete: "set null" }),
    headVersion: integer("head_version").notNull(),
    body: text("body").notNull(), // copy of the head version, kept here for search
    file: text("file").unique(), // the Markdown original, under LOR_VAULT_DIR; null for a page kept only here
    inDigest: boolean("in_digest").notNull().default(false), // included in every `lor context`
    search: tsvector("search").generatedAlwaysAs(
      sql`setweight(to_tsvector('english', title), 'A') || to_tsvector('english', body)`,
    ),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("page_search_idx").using("gin", t.search),
    index("page_title_trgm").using("gin", t.title.op("gin_trgm_ops")),
    check("page_slug_shape", sql`${t.slug} ~ '^[a-z0-9][a-z0-9/-]*$'`),
    check("page_one_subject", sql`num_nonnulls(${t.entityId}, ${t.intentId}) <= 1`),
  ],
);

// Every write is a whole new copy, so history, diff, and revert need no machinery.
export const pageVersion = pgTable(
  "page_version",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    via: text("via").notNull(), // ui | agent | seed | file
    sourceRef: text("source_ref"), // T3 thread id
    note: text("note"), // one-line edit summary
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.version] })],
);

// Durable acceptance evidence, independent of page replacement or amended history.
// No foreign keys: deleting a page or version must never erase a receipt.
export const noteReceipt = pgTable("note_receipt", {
  operationId: uuid("operation_id").primaryKey(),
  inboxId: uuid("inbox_id").notNull(),
  requestDigest: text("request_digest").notNull(),
  acceptedVersion: integer("accepted_version").notNull(),
  acceptedAt: ts("accepted_at").notNull().defaultNow(),
}, t => [
  check("note_receipt_digest", sql`${t.requestDigest} ~ '^[0-9a-f]{64}$'`),
  check("note_receipt_version", sql`${t.acceptedVersion} > 0`),
]);

// ---- Mail: notifications, not a mirror ----

// One row: where the last check got to, and the health of the push path.
export const mailState = pgTable(
  "mail_state",
  {
    id: boolean("id").primaryKey().default(true),
    historyId: text("history_id"),
    lastCheckAt: ts("last_check_at"),
  },
  (t) => [check("mail_state_one_row", sql`${t.id}`)],
);

// Arrivals waiting to wake the agent, one row per Gmail thread.
export const wakeQueue = pgTable("wake_queue", {
  gmailThreadId: text("gmail_thread_id").primaryKey(),
  observationIds: uuid("observation_ids").array().notNull(),
  firstSeen: ts("first_seen").notNull(),
  lastSeen: ts("last_seen").notNull(),
  priority: boolean("priority").notNull().default(false),
});

// ---- The wall display ----

// One row at most: what the agent pinned as the one thing on the wall's Today,
// over the automatic choice, until `until` (or until unpinned).
export const wallPin = pgTable(
  "wall_pin",
  {
    id: boolean("id").primaryKey().default(true),
    text: text("text").notNull(),
    why: text("why"),
    until: ts("until"),
    sourceRef: text("source_ref"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [check("wall_pin_one_row", sql`${t.id}`)],
);

// ---- Money: what Plaid reported. Historical: the Plaid code is gone, and nothing reads or writes these ----

// One login at one institution. The access token is not here: it is in
// PLAID_ITEMS_FILE (0600), which LoR writes when the login is linked.
export const moneyItem = pgTable("money_item", {
  id: text("id").primaryKey(),
  institutionId: text("institution_id"),
  institution: text("institution").notNull(),
  // Where /transactions/sync got to; null before the first sync.
  cursor: text("cursor"),
  // Plaid's error code from the last sync (ITEM_LOGIN_REQUIRED: re-link on /plaid/link); null when healthy.
  error: text("error"),
  linkedAt: ts("linked_at").notNull().defaultNow(),
  syncedAt: ts("synced_at"),
});

export const moneyAccount = pgTable(
  "money_account",
  {
    id: text("id").primaryKey(),
    itemId: text("item_id").notNull().references(() => moneyItem.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    officialName: text("official_name"),
    mask: text("mask"),
    // depository, credit, loan, investment, other
    type: text("type").notNull(),
    subtype: text("subtype"),
    current: numeric("current", { precision: 14, scale: 2 }),
    available: numeric("available", { precision: 14, scale: 2 }),
    creditLimit: numeric("credit_limit", { precision: 14, scale: 2 }),
    currency: text("currency"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("money_account_item_idx").on(t.itemId)],
);

// Plaid's sign: a positive amount is money out of the account, negative is money in.
export const moneyTxn = pgTable(
  "money_txn",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull().references(() => moneyAccount.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    authorizedDate: date("authorized_date"),
    // When the institution gives a time; most give only a date.
    at: ts("at"),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency"),
    name: text("name").notNull(),
    merchant: text("merchant"),
    // Plaid's personal finance category: primary (FOOD_AND_DRINK) and detailed (FOOD_AND_DRINK_COFFEE).
    category: text("category"),
    categoryDetail: text("category_detail"),
    pending: boolean("pending").notNull().default(false),
    channel: text("channel"),
    // Plaid's transaction as it came, for fields not given a column (location, counterparties, website).
    payload: jsonb("payload").notNull().default({}),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("money_txn_date_idx").on(t.date), index("money_txn_account_date_idx").on(t.accountId, t.date)],
);

// A follow-up can exist before it becomes a commitment. Its origin key survives
// dismissal and completion, so replaying a nightly sweep cannot recreate it.
export const assistantWork = pgTable("assistant_work", {
  id: uuid("id").primaryKey(),
  originKey: text("origin_key").notNull().unique(),
  sourceThread: text("source_thread"),
  sourceLink: text("source_link"),
  project: text("project"),
  title: text("title").notNull(),
  why: text("why").notNull(),
  priority: text("priority").notNull(),
  state: text("state").notNull(),
  automatic: boolean("automatic").notNull().default(false),
  workerThread: text("worker_thread"),
  result: text("result"),
  version: integer("version").notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  startedAt: ts("started_at"),
  history: jsonb("history").notNull().default([]),
}, (t) => [
  check("work_state", sql`${t.state} in ('proposed','ready','needs_you','later','running','done','dismissed')`),
  check("work_priority", sql`${t.priority} in ('high','normal','low')`),
  index("work_dispatch").on(t.state, t.priority, t.createdAt),
]);

// What still needs the owner after a conversation is finished: a decision, something to look at,
// a warning. T3's sidebar shows these and delivers the replies (src/server/cards.ts). Separate from
// `assistant_work`, which is work for the agent. A card points at its thread and copies no state from it.
export const followUpCard = pgTable("follow_up_card", {
  id: uuid("id").primaryKey(),
  originKey: text("origin_key").unique(),
  kind: text("kind").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  // [{ label, url }]
  links: jsonb("links").notNull().default([]),
  projectName: text("project_name").notNull(),
  projectRoot: text("project_root"),
  // The one T3 environment holding both the project and the original thread.
  t3EnvironmentId: text("t3_environment_id"),
  t3ProjectId: text("t3_project_id"),
  t3ThreadId: text("t3_thread_id"),
  threadTitle: text("thread_title"),
  // `agent`, or `settle` for T3's "Settle and keep follow-up".
  source: text("source").notNull(),
  state: text("state").notNull().default("open"),
  snoozedUntil: ts("snoozed_until"),
  // The owner's last reply. The client makes reply_id, so a retry is recognised.
  replyId: uuid("reply_id"),
  replyText: text("reply_text"),
  repliedAt: ts("replied_at"),
  replyDeliveredAt: ts("reply_delivered_at"),
  replyThreadId: text("reply_thread_id"),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  settledAt: ts("settled_at"),
}, (t) => [
  check("follow_up_card_kind", sql`${t.kind} in ('decide','look','warning')`),
  check("follow_up_card_state", sql`${t.state} in ('open','settled')`),
]);
