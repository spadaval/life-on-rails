// Resume installed ownership only. The operators alone create controls, guards or membership.
import type { Sql, Tx } from "../../db/client.js";
import { sql } from "../../db/client.js";
import { env } from "../env.js";
import { Refused } from "../errors.js";
import { registerPageWriter, requirePageWriterUnselected, withEditingDestinations, type PageWriter as ClientWriter } from "./client.js";
import { PageWriter, topicGuardsEnabled, datedGuardsEnabled, type CoreOptions } from "../../../scripts/page-writer-core.js";
import { createDatedFiles } from "../../../scripts/dated-files.js";
import { validDatedSlug } from "../../../scripts/dated-contract.js";
import { validTopicSlug } from "../../../scripts/topic-contract.js";
import { refuseTopicExtension, possibleTopicMember } from "../../../scripts/topic-admission.js";
import { fingerprint } from "../../../scripts/dated-contract.js";
import { checkConnection, localDatabase } from "../../../scripts/page-archive.js";

type Group = "topics" | "dated";
type Scope = { topics: boolean; dated: boolean };
export type ServingSettings = Pick<typeof env, "DATABASE_URL" | "LOR_TOPIC_MODE" | "LOR_TOPIC_REPOSITORY" | "LOR_TOPIC_PREFIX" | "LOR_DATED_MODE" | "LOR_DATED_REPOSITORY" | "LOR_DATED_PREFIX">;
type Control = { repository: string; prefix: string; marker: string; format: number; active: boolean; baseline: string; projected: string; database_identity?: string };
type Discovery = { active: boolean; control?: Control; members: string[]; signature: string; invalid: boolean };
const dateNamespace = (slug: string) => /^(days|weeks)\//.test(slug);
const unavailable = () => new Refused("topic-writer-unavailable", "page storage or settings are unavailable; keep your draft and ask the operator to check this group");
const empty = (): Discovery => ({ active: false, members: [], signature: "", invalid: false });

/** Public server bootstrap for a caller-owned pool. Does not repair until the selected read. */
export function installPageServing(db: Sql, settings: ServingSettings) {
  requirePageWriterUnselected(db);
  const config = settings;
  let closed = false;
  const handles = new Map<Group, { key: string; writer: PageWriter }>();
  const active = new Map<Group, boolean>();
  const known = new Map<Group, { signature: string; members: string[] }>();
  let topicSlugs: readonly string[] = [], topicNamespace = false;
  const open = () => { if (closed) throw unavailable(); };
  const values = (group: Group) => group === "topics"
    ? [config.LOR_TOPIC_MODE, config.LOR_TOPIC_REPOSITORY, config.LOR_TOPIC_PREFIX]
    : [config.LOR_DATED_MODE, config.LOR_DATED_REPOSITORY, config.LOR_DATED_PREFIX];

  async function discover(tx: Tx, group: Group): Promise<Discovery> {
    const schema = group === "topics" ? "lor_topic_writer" : "lor_dated_writer";
    const [mode, repository, prefix] = values(group);
    // Savepoints keep a missing table in one partial restore from aborting healthy scopes.
    const result = await (tx as import("postgres").TransactionSql).savepoint(async q => {
      const [trace] = await q`SELECT to_regnamespace(${schema}) IS NOT NULL OR
        EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=${schema}) OR
        EXISTS (SELECT 1 FROM pg_trigger WHERE tgname LIKE ${group === "topics" ? 'lor_topic_%' : 'lor_dated_%'}) AS present,
        to_regnamespace('lor_topic_trial') IS NOT NULL AS trial,
        to_regnamespace(${schema}) IS NOT NULL AS installation`;
      if (!trace?.present && !(group === "topics" && trace?.trial)) {
        return { ...empty(), invalid: !!(mode || repository || prefix) };
      }
      if (group === "topics" && trace?.trial) {
        // Preserve the old disposable reversal route without treating a trial
        // as an installation or opening its publisher during normal serving.
        if (!trace.installation && !mode && !repository && !prefix) {
          const old = await q`SELECT active FROM lor_topic_trial.control`;
          if (old.length === 1 && old[0]?.active === false) return empty();
        }
        throw unavailable();
      }
      const controls = await q`SELECT * FROM ${q.unsafe(schema + '.control')}`;
      const c = controls[0] as Control | undefined;
      if (controls.length !== 1 || !c || typeof c.active !== "boolean" || c.format !== (group === "topics" ? 2 : 1) ||
        !c.marker || !c.repository?.startsWith('/') || !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(c.prefix)) throw unavailable();
      if (!c.active && (!/^[a-f0-9]{40}$/.test(c.baseline ?? "") || !/^[a-f0-9]{40}$/.test(c.projected ?? ""))) throw unavailable();
      if (group === "topics" && c.database_identity !== fingerprint(localDatabase(config.DATABASE_URL))) throw unavailable();
      const members = await q<{ id: string; slug: string }[]>`SELECT id, slug FROM ${q.unsafe(schema + '.member')} ORDER BY slug COLLATE "C"`;
      // Installed topic sets are never empty, even after reversal.
      if (group === "topics" && members.length === 0) throw unavailable();
      if (members.some(m => !(group === "topics" ? validTopicSlug(m.slug) : validDatedSlug(m.slug))) ||
        new Set(members.map(m => m.slug)).size !== members.length || new Set(members.map(m => m.id)).size !== members.length) throw unavailable();
      if (c.active && !(await (group === "topics" ? topicGuardsEnabled(q) : datedGuardsEnabled(q)))) throw unavailable();
      const configured = !!(mode || repository || prefix);
      const matching = repository === c.repository && prefix === c.prefix;
      const invalid = c.active ? mode !== "git" || !matching
        : configured && (mode !== "off" || !matching);
      return { active: c.active, control: c, members: members.map(m => m.slug),
        signature: JSON.stringify([c.marker, c.repository, c.prefix, members]), invalid };
    }).catch(() => ({ ...empty(), active: true, invalid: true }));
    active.set(group, result.active && !result.invalid);
    if (group === "topics") {
      const prior = known.get(group);
      topicSlugs = result.active ? prior?.signature === result.signature ? prior.members : [] : [];
      topicNamespace = result.invalid && !result.active || (result.active || result.invalid) && prior?.signature !== result.signature;
    }
    return result;
  }
  async function handle(tx: import("postgres").TransactionSql, group: Group, found: Discovery) {
    if (found.invalid) throw unavailable();
    if (!found.active) return undefined;
    const c = found.control!;
    const key = JSON.stringify([c.marker, c.repository, c.prefix]);
    const previous = handles.get(group);
    if (previous?.key === key) return previous.writer;
    if (previous) { handles.delete(group); await previous.writer.close(); }
    const target = localDatabase(config.DATABASE_URL);
    if (!config.DATABASE_URL || (db === sql && process.env.DATABASE_URL !== config.DATABASE_URL)) throw unavailable();
    const opts: CoreOptions = { databaseUrl: config.DATABASE_URL, repository: c.repository,
      ...(group === "topics" ? { topic: { prefix: c.prefix, files: createDatedFiles({ repository: c.repository, prefix: c.prefix, group: "topic" }) } }
        : { dated: { prefix: c.prefix, files: createDatedFiles({ repository: c.repository, prefix: c.prefix }) } }) };
    // No open()/status(): either would reconcile independently before the mixed transaction.
    await checkConnection(tx, target);
    const writer = await PageWriter.connectForCoordinator(opts);
    if (closed) { await writer.close(); throw unavailable(); }
    handles.set(group, { key, writer });
    return writer;
  }
  async function readScoped<T>(reader: (tx: Tx, verified: Map<Group, Discovery>) => Promise<T>, scope: Scope, exact?: string): Promise<T> {
    open();
    return await db.begin(async tx => {
      const groups: Group[] = [...(scope.topics ? ["topics" as const] : []), ...(scope.dated ? ["dated" as const] : [])];
      // Both locks precede every control, membership and page access.
      if (scope.topics) await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
      if (scope.dated) await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
      if (scope.topics) await refuseTopicExtension(tx);
      const verified = new Map<Group, Discovery>();
      try {
        const selected = [];
        for (const group of groups) {
          // The temporary format 3 gate above already refuses extension traces.
          // Earlier installations never owned non-topic SQL notes, even when
          // their own control/member tables need operator recovery. Keep their
          // former dispatch scope while still taking the candidate lock first.
          if (group === "topics" && exact !== undefined && !exact.startsWith("topics/")) {
            verified.set(group, empty()); continue;
          }
          const found = await discover(tx, group);
          verified.set(group, found);
          // A verified unchanged inventory proves a later topic is SQL-owned,
          // even while that installation's marker or settings are unavailable.
          const membership = known.get(group);
          const ordinaryTopic = group === "topics" && exact !== undefined && found.active &&
            membership?.signature === found.signature && !membership.members.includes(exact);
          selected.push({ group, found, writer: ordinaryTopic ? undefined : await handle(tx, group, found) });
        }
        for (const { group, found, writer } of selected) {
          if (!writer) continue;
          // A pending date can become a member in this very transaction.
          found.members = await writer.prepareRead(tx);
          open();
          known.set(group, { signature: found.signature, members: found.members });
          if (group === "topics") { topicSlugs = found.members; topicNamespace = false; }
        }
      } catch { throw unavailable(); }
      return withEditingDestinations(tx, slug => {
        const group = dateNamespace(slug) ? "dated" : "topics", found = verified.get(group);
        if (!found?.active || !found.members.includes(slug)) return null;
        return { path: `${found.control!.prefix}/${slug}.md`, command: `${group === "topics" ? "lor-topic" : "lor-journal"} review ${slug}` };
      }, () => reader(tx, verified));
    }) as T;
  }
  const scopeFor = (slug?: string): Scope => ({ topics: slug === undefined || possibleTopicMember(slug), dated: slug === undefined || dateNamespace(slug) });
  const owns = (slug: string) => (dateNamespace(slug) && active.get("dated")) || (slug.startsWith("topics/") && (topicNamespace || topicSlugs.includes(slug)));
  function selectedHandle(group: Group) {
    open();
    const handle = handles.get(group);
    if (!handle) throw unavailable();
    return handle.writer;
  }
  const writer: ClientWriter = {
    managesAllReads: true,
    notesScope: { get topicSlugs() { return topicSlugs; }, get topicNamespace() { return topicNamespace; }, read: readScoped },
    read: (reader, slug) => readScoped(reader, scopeFor(slug), slug),
    async select(slug) {
      if (!slug.startsWith("topics/") && !dateNamespace(slug)) return false;
      return readScoped(async (_tx, verified) => {
        const found = verified.get(dateNamespace(slug) ? "dated" : "topics");
        return !!found?.active && (dateNamespace(slug) ? validDatedSlug(slug) : found.members.includes(slug));
      }, scopeFor(slug), slug);
    },
    async update(input, operationId) {
      const group = dateNamespace(input.slug) ? "dated" : "topics";
      // Revalidate before dispatch; stale handles cannot revive reversed ownership.
      if (!await writer.select!(input.slug)) throw unavailable();
      return selectedHandle(group).update(input, operationId);
    },
    async create(input, operationId) {
      if (!await writer.select!(input.slug)) throw unavailable();
      if (!dateNamespace(input.slug)) throw new Refused("page-exists", `that slug is taken: update ${input.slug} instead`, { existing: input.slug });
      return selectedHandle("dated").create(input, operationId);
    },
  };
  const detach = registerPageWriter(db, writer, owns);
  return { writer, detach, async close() {
    if (closed) return;
    closed = true; detach();
    await Promise.all([...handles.values()].map(h => h.writer.close())); handles.clear();
  } };
}
let current: ReturnType<typeof installPageServing> | undefined;
export async function initializePageServing(probe: Tx = sql) {
  if (current) return;
  const configured = env.LOR_TOPIC_MODE || env.LOR_TOPIC_REPOSITORY || env.LOR_TOPIC_PREFIX ||
    env.LOR_DATED_MODE || env.LOR_DATED_REPOSITORY || env.LOR_DATED_PREFIX;
  const [trace] = await probe`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL OR
    to_regnamespace('lor_topic_trial') IS NOT NULL OR to_regnamespace('lor_dated_writer') IS NOT NULL OR
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname LIKE 'lor_topic_%' OR tgname LIKE 'lor_dated_%') AS present`;
  // Do not reserve the pool for an ordinary SQL installation. Never cache this absence.
  if (!configured && !trace?.present) return;
  current ??= installPageServing(sql, env);
}
export async function closePageServing() {
  await current?.close(); current = undefined;
}
