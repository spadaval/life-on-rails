// Resume installed ownership only. Operators alone create controls, guards or membership.
import { lstat } from "node:fs/promises";
import path from "node:path";
import type { Sql, Tx } from "../../db/client.js";
import { sql } from "../../db/client.js";
import { env } from "../env.js";
import { Refused } from "../errors.js";
import { registerPageWriter, requirePageWriterUnselected, withEditingDestinations, withPageOmissions, type PageWriter as ClientWriter } from "./client.js";
import { PageWriter, topicGuardsEnabled, datedGuardsEnabled, type CoreOptions } from "../../../scripts/page-writer-core.js";
import { createDatedFiles } from "../../../scripts/dated-files.js";
import { validDatedSlug, fingerprint } from "../../../scripts/dated-contract.js";
import { discoverTopicEvidence, readWriterControls, validateTopicEvidence, possibleTopicMember, validAdditionSlug, topicPath, type TopicMember } from "../../../scripts/topic-admission.js";
import { checkConnection, localDatabase } from "../../../scripts/page-archive.js";

type Group = "topics" | "dated";
type Scope = { topics: boolean; dated: boolean };
export type ServingSettings = Pick<typeof env, "DATABASE_URL" | "LOR_TOPIC_MODE" | "LOR_TOPIC_REPOSITORY" | "LOR_TOPIC_PREFIX" | "LOR_DATED_MODE" | "LOR_DATED_REPOSITORY" | "LOR_DATED_PREFIX">;
type Control = { repository: string; prefix: string; marker: string; format: number; active: boolean; baseline: string; projected: string; database_identity?: string };
type Discovery = { active: boolean; control?: Control; members: TopicMember[]; signature: string; invalid: boolean; legacy: boolean; pending: boolean; inventory: boolean };
type Identity = TopicMember & { entity_id: string | null; intent_id: string | null; in_digest: boolean };
const dateNamespace = (slug: string) => /^(days|weeks)\//.test(slug);
const unavailable = () => new Refused("topic-writer-unavailable", "page storage or settings are unavailable; keep your draft and ask the operator to check this group");
const empty = (): Discovery => ({ active: false, members: [], signature: "", invalid: false, legacy: true, pending: false, inventory: true });

/** Public server bootstrap for a caller-owned pool. Does not repair until the selected read. */
export function installPageServing(db: Sql, settings: ServingSettings) {
  requirePageWriterUnselected(db);
  const config = settings;
  let closed = false;
  const handles = new Map<Group, { key: string; writer: PageWriter }>();
  const active = new Map<Group, boolean>();
  const known = new Map<Group, string>();
  let topicSlugs: readonly string[] = [], topicNamespace = true;
  const open = () => { if (closed) throw unavailable(); };
  const values = (group: Group) => group === "topics"
    ? [config.LOR_TOPIC_MODE, config.LOR_TOPIC_REPOSITORY, config.LOR_TOPIC_PREFIX]
    : [config.LOR_DATED_MODE, config.LOR_DATED_REPOSITORY, config.LOR_DATED_PREFIX];

  async function discover(tx: import("postgres").TransactionSql, group: Group): Promise<Discovery> {
    const schema = group === "topics" ? "lor_topic_writer" : "lor_dated_writer";
    const [mode, repository, prefix] = values(group);
    // Retain claims even if validation fails. A bound/digest row is not an
    // exclusion when surviving independent evidence claims its ID or slug.
    let found = empty();
    const result = await tx.savepoint(async q => {
      const [trace] = await q`SELECT to_regnamespace(${schema}) IS NOT NULL OR
        EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=${schema}) OR
        EXISTS (SELECT 1 FROM pg_trigger WHERE tgname LIKE ${group === "topics" ? 'lor_topic_%' : 'lor_dated_%'}) AS present,
        to_regnamespace('lor_topic_trial') IS NOT NULL AS trial,
        to_regnamespace(${schema}) IS NOT NULL AS installation,
        to_regclass('lor_topic_writer.admission') IS NOT NULL OR EXISTS (
          SELECT 1 FROM information_schema.columns WHERE table_schema='lor_topic_writer'
          AND table_name='control' AND column_name='admission_digest') AS expanded`;
      found.legacy = group !== "topics" || !trace?.expanded;
      if (!trace?.present && !(group === "topics" && trace?.trial)) {
        return { ...found, invalid: !!(mode || repository || prefix), inventory: !(mode || repository || prefix) };
      }
      found.active = true; found.inventory = false;
      if (group === "topics" && trace?.trial) {
        if (!trace.installation && !mode && !repository && !prefix) {
          const old = await q`SELECT active FROM lor_topic_trial.control`;
          if (old.length === 1 && old[0]?.active === false) return empty();
        }
        throw unavailable();
      }
      // Read surviving member claims before any fallible control/evidence check.
      await q.savepoint(async r => {
        found.members = [...await r<TopicMember[]>`SELECT id, slug FROM ${r.unsafe(schema + '.member')} ORDER BY slug COLLATE "C", id`];
      }).catch(() => {});
      if (group === "topics" && !found.legacy) await q.savepoint(async r => {
        const rows = await r`SELECT evidence FROM lor_topic_writer.admission`;
        // Only strict, validated evidence is authority. These surviving claims
        // merely prevent exclusions from exposing a conflicting SQL row.
        for (const row of rows) {
          const e = row.evidence;
          const claims = [...(Array.isArray(e?.settled) ? e.settled : []), ...(Array.isArray(e?.pending?.additions) ? e.pending.additions : [])];
          found.members.push(...claims.filter(m => typeof m?.id === "string" && typeof m?.slug === "string").map(({id,slug}) => ({id,slug})));
        }
      }).catch(() => {});
      const controls = await readWriterControls(q, schema);
      const c = controls[0] as Control | undefined;
      if (controls.length !== 1 || !c || typeof c.active !== "boolean" ||
        !c.marker || !c.repository?.startsWith('/') || !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(c.prefix)) throw unavailable();
      if (!c.active && (!/^[a-f0-9]{40}$/.test(c.baseline ?? "") || !/^[a-f0-9]{40}$/.test(c.projected ?? ""))) throw unavailable();
      if (group === "topics" && c.database_identity !== fingerprint(localDatabase(config.DATABASE_URL))) throw unavailable();
      const proof = group === "topics" ? await discoverTopicEvidence(q) : validateTopicEvidence({ group: "dated", control: c, members: found.members });
      const members = group === "topics" ? [...proof.settled, ...(proof.pending?.additions.map(({id,slug}) => ({id,slug})) ?? [])] : found.members;
      // ID and slug must agree on the first read as well as a warm fallback.
      if (group === "topics") {
        const rows = await q<Identity[]>`SELECT id, slug, entity_id, intent_id, in_digest FROM public.page
          WHERE id IN ${q(members.map(m => m.id))} OR slug IN ${q(members.map(m => m.slug))} FOR SHARE`;
        if (rows.length !== members.length || members.some(m => !rows.some(p => p.id === m.id && p.slug === m.slug)) ||
          c.active && rows.some(p => p.entity_id || p.intent_id || p.in_digest)) throw unavailable();
      }
      if (c.active && !(await (group === "topics" ? topicGuardsEnabled(q) : datedGuardsEnabled(q)))) throw unavailable();
      const configured = !!(mode || repository || prefix), matching = repository === c.repository && prefix === c.prefix;
      const invalid = c.active ? mode !== "git" || !matching : configured && (mode !== "off" || !matching);
      found = { active: c.active, control: c, members, signature: JSON.stringify([c, members]), invalid,
        legacy: group !== "topics" || proof.format === 2, pending: !!proof.pending, inventory: true };
      return found;
    }).catch(() => ({ ...found, invalid: true, inventory: false }));
    active.set(group, result.active && !result.invalid);
    if (group === "topics") {
      topicSlugs = result.active ? result.members.map(m => m.slug) : [];
      topicNamespace = !result.inventory;
    }
    return result;
  }
  async function checkDiskInventory(tx: import("postgres").TransactionSql, found: Discovery) {
    if (!found.inventory || found.legacy || found.invalid || found.pending || !found.control) return;
    const c = found.control;
    try {
      await tx.savepoint(async probe => {
        // Only paths which will not prepare this publisher need a separate
        // history check. prepareRead verifies disk and SQL in its own transaction.
        const present = await lstat(path.join(c.repository, ".git/lor-topic-writer.json")).then(() => true, error => {
          if (["ENOENT", "ENOTDIR"].includes(error.code)) return false;
          throw error;
        });
        if (!present) return;
        const publisher = c.active ? await handle(probe, "topics", found) : await PageWriter.connectForCoordinator({
          databaseUrl: config.DATABASE_URL, repository: c.repository,
          topic: { prefix: c.prefix, files: createDatedFiles({ repository: c.repository, prefix: c.prefix, group: "topic", expanded: true }) },
        });
        try { await publisher!.inspectForCapture(probe); }
        finally { if (!c.active) await publisher!.close(); }
      });
    } catch { found.invalid = true; found.inventory = false; topicNamespace = true; active.set("topics", false); }
  }
  async function handle(tx: import("postgres").TransactionSql, group: Group, found: Discovery) {
    if (found.invalid || found.pending) throw unavailable();
    if (!found.active) return undefined;
    const c = found.control!;
    const key = JSON.stringify([c.marker, c.repository, c.prefix, c.format]);
    const previous = handles.get(group);
    if (previous?.key === key) return previous.writer;
    if (previous) { handles.delete(group); await previous.writer.close(); }
    const target = localDatabase(config.DATABASE_URL);
    if (!config.DATABASE_URL || (db === sql && process.env.DATABASE_URL !== config.DATABASE_URL)) throw unavailable();
    const opts: CoreOptions = { databaseUrl: config.DATABASE_URL, repository: c.repository,
      ...(group === "topics" ? { topic: { prefix: c.prefix, files: createDatedFiles({ repository: c.repository, prefix: c.prefix, group: "topic", expanded: c.format === 3 }) } }
        : { dated: { prefix: c.prefix, files: createDatedFiles({ repository: c.repository, prefix: c.prefix }) } }) };
    await checkConnection(tx, target);
    const writer = await PageWriter.connectForCoordinator(opts);
    if (closed) { await writer.close(); throw unavailable(); }
    handles.set(group, { key, writer });
    return writer;
  }
  const claims = (found: Discovery, slug: string, row?: Identity) => found.members.some(m => m.slug === slug || row?.id === m.id);
  const excluded = (found: Discovery, slug: string, row?: Identity) => claims(found, slug, row) ||
    (!found.inventory && (found.legacy ? slug.startsWith("topics/") : possibleTopicMember(slug)) &&
      !(validAdditionSlug(slug) && row && (row.entity_id || row.intent_id || row.in_digest)));

  async function readScoped<T>(reader: (tx: Tx, verified: Map<Group, Discovery>) => Promise<T>, scope: Scope, exact?: string,
    operation: "read" | "create" | "update" | "digest" = "read"): Promise<T> {
    open();
    return await db.begin(async tx => {
      // Partial Notes reads also hold both locks before discovery and all rows.
      if (scope.topics || exact === undefined) await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
      if (scope.dated || exact === undefined) await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
      const verified = new Map<Group, Discovery>();
      let omit = (_slug: string) => false;
      const omittedGroups = { topics: false, topicCandidates: false, dated: false };
      try {
        for (const group of ["topics", "dated"] as const) {
          const selected = scope[group];
          if (!selected && exact !== undefined) continue;
          const found = await discover(tx, group);
          verified.set(group, found);
          if (!selected) {
            omittedGroups[group] = found.active || found.invalid;
            if (group === "topics") {
              await checkDiskInventory(tx, found);
              omittedGroups.topics = found.active || found.invalid;
              omittedGroups.topicCandidates = omittedGroups.topics && !found.legacy;
              const rows = await tx<Identity[]>`SELECT id, slug, entity_id, intent_id, in_digest FROM public.page FOR SHARE`;
              const bySlug = new Map(rows.map(p => [p.slug, p]));
              const priorOmit = omit;
              omit = slug => priorOmit(slug) || (found.active || found.invalid) && (excluded(found, slug, bySlug.get(slug)) ||
                found.legacy && known.get(group) !== found.signature && slug.startsWith("topics/"));
            } else {
              const priorOmit = omit;
              omit = slug => priorOmit(slug) || (found.active || found.invalid) && dateNamespace(slug);
            }
            continue;
          }
          if (group === "topics" && exact === undefined && !found.active) await checkDiskInventory(tx, found);
          if (group === "topics" && exact !== undefined) {
            const [row] = await tx<Identity[]>`SELECT id, slug, entity_id, intent_id, in_digest FROM public.page WHERE slug=${exact} FOR SHARE`;
            const member = claims(found, exact, row);
            if (!member || !found.active) await checkDiskInventory(tx, found);
            if (!member && found.inventory && (!found.active || !found.legacy || !exact.startsWith("topics/") || known.get(group) === found.signature)) {
              // A provable SQL sibling needs no disk handle or serving settings.
              continue;
            }
            if (!member && !found.inventory && !(found.legacy ? exact.startsWith("topics/") : possibleTopicMember(exact)) ) continue;
            if (!member && !found.inventory && validAdditionSlug(exact) && row && (row.entity_id || row.intent_id || row.in_digest) &&
              (operation === "read" || operation === "update")) continue;
          }
          const publisher = await handle(tx, group, found);
          if (!publisher) continue;
          const slugs = await publisher.prepareRead(tx);
          open();
          // Dated membership can grow while reconciling its publication.
          if (group === "dated") found.members = slugs.map(slug => ({id: "", slug}));
          known.set(group, found.signature);
        }
      } catch { throw unavailable(); }
      return withPageOmissions(tx, omit, omittedGroups, () => withEditingDestinations(tx, slug => {
        const group = dateNamespace(slug) ? "dated" : "topics", found = verified.get(group);
        if (!scope[group] || !found?.active || !found.members.some(m => m.slug === slug)) return null;
        return { path: group === "topics" ? topicPath(found.control!.prefix, slug) : `${found.control!.prefix}/${slug}.md`,
          command: `${group === "topics" ? "lor-topic" : "lor-journal"} review ${slug}` };
      }, () => reader(tx, verified)));
    }) as T;
  }
  const scopeFor = (slug?: string): Scope => ({ topics: slug === undefined || possibleTopicMember(slug), dated: slug === undefined || dateNamespace(slug) });
  const owns = (slug: string) => !!((dateNamespace(slug) && active.get("dated")) || topicSlugs.includes(slug) || topicNamespace && possibleTopicMember(slug));
  function selectedHandle(group: Group) {
    open();
    const handle = handles.get(group);
    if (!handle) throw unavailable();
    return handle.writer;
  }
  const writer: ClientWriter = {
    managesAllReads: true,
    notesScope: { get topicSlugs() { return topicSlugs; }, get topicNamespace() { return topicNamespace; }, verifiedOmissions: true, read: readScoped },
    read: (reader, slug) => readScoped(reader, scopeFor(slug), slug),
    async select(slug, operation = "read") {
      if (!possibleTopicMember(slug) && !dateNamespace(slug)) return false;
      return readScoped(async (tx, verified) => {
        const found = verified.get(dateNamespace(slug) ? "dated" : "topics");
        if (!found?.active) return false;
        const [row] = await tx<Identity[]>`SELECT id, slug, entity_id, intent_id, in_digest FROM public.page WHERE slug=${slug} FOR SHARE`;
        return dateNamespace(slug) ? validDatedSlug(slug) : claims(found, slug, row);
      }, scopeFor(slug), slug, operation);
    },
    async update(input, operationId) {
      const group = dateNamespace(input.slug) ? "dated" : "topics";
      // Selection routes the public request. The publisher then rechecks
      // current ownership, guards and evidence under its mutation lock.
      if (!handles.has(group) && !await writer.select!(input.slug, "update")) throw unavailable();
      return selectedHandle(group).update(input, operationId);
    },
    async create(input, operationId) {
      if (!await writer.select!(input.slug, "create")) throw unavailable();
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
  if (!configured && !trace?.present) return;
  current ??= installPageServing(sql, env);
}
export async function closePageServing() { await current?.close(); current = undefined; }
