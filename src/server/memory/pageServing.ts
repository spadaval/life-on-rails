// Resume installed ownership only. Operators alone create controls, guards or membership.
import { refuseSubjectInstallation } from "../../../scripts/subject-boundary.js";
import { lstat } from "node:fs/promises";
import path from "node:path";
import type { Sql, Tx } from "../../db/client.js";
import { sql } from "../../db/client.js";
import { env } from "../env.js";
import { Refused } from "../errors.js";
import { registerSubjectLocation } from "./subjectControl.js";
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
type Discovery = { active: boolean; control?: Control; members: TopicMember[]; signature: string; invalid: boolean; legacy: boolean; pending: boolean; pendingStart?: number; inventory: boolean };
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
  const retiring = new Set<Promise<void>>();
  let topicSlugs: readonly string[] = [], topicNamespace = true, originalOnly = false;
  // Synchronous owns() can only describe the last discovery. Keep the same
  // conservative scope as exact selection until a publisher proves its head.
  function rememberTopics(found: Discovery) {
    const guarded = found.active || found.invalid;
    topicSlugs = guarded ? found.members.map(m => m.slug) : [];
    originalOnly = found.legacy;
    topicNamespace = guarded && (!found.inventory || found.legacy && known.get("topics") !== found.signature);
  }
  const open = () => { if (closed) throw unavailable(); };
  const values = (group: Group) => group === "topics"
    ? [config.LOR_TOPIC_MODE, config.LOR_TOPIC_REPOSITORY, config.LOR_TOPIC_PREFIX]
    : [config.LOR_DATED_MODE, config.LOR_DATED_REPOSITORY, config.LOR_DATED_PREFIX];

  // An application URL can include options which the publisher refuses.
  // Match the local database actually used by the caller for vetoes only.
  // This must never supply a writer connection or grant ownership.
  async function claimRepository(probe: Tx) {
    const { host: hosts, database } = db.options;
    const host = hosts[0];
    if (hosts.length !== 1 || !host || !path.isAbsolute(host)) return;
    const controls = await probe`SELECT to_jsonb(c)->>'repository' AS path,
      to_jsonb(c)->>'database_identity' AS identity, current_setting('port')::int AS port
      FROM lor_topic_writer.control c
      WHERE inet_server_addr() IS NULL AND current_database()=${database}`;
    const row = controls[0];
    if (controls.length !== 1 || !row || typeof row.path !== "string" || !path.isAbsolute(row.path)) return;
    if (row.identity === fingerprint({ host, database, port: row.port })) return row.path;
  }

  async function discover(tx: import("postgres").TransactionSql, group: Group): Promise<Discovery> {
    const schema = group === "topics" ? "lor_topic_writer" : "lor_dated_writer";
    const [mode, repository, prefix] = values(group);
    // Retain claims even if validation fails. A bound/digest row is not an
    // exclusion when surviving independent evidence claims its ID or slug.
    let found: Discovery = { ...empty(), legacy: group !== "topics" };
    const result = await tx.savepoint(async q => {
      const [trace] = await q`SELECT to_regnamespace(${schema}) IS NOT NULL OR
        EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=${schema}) OR
        EXISTS (SELECT 1 FROM pg_trigger WHERE tgname LIKE ${group === "topics" ? 'lor_topic_%' : 'lor_dated_%'}) AS present,
        to_regnamespace('lor_topic_trial') IS NOT NULL AS trial,
        to_regnamespace(${schema}) IS NOT NULL AS installation,
        to_regclass('lor_topic_writer.admission') IS NOT NULL OR EXISTS (
          SELECT 1 FROM information_schema.columns WHERE table_schema='lor_topic_writer'
          AND table_name='control' AND column_name='admission_digest') AS expanded`;
      if (!trace?.present && !(group === "topics" && trace?.trial)) {
        return { ...found, invalid: !!(mode || repository || prefix), inventory: !(mode || repository || prefix) };
      }
      found.active = true; found.inventory = false;
      if (group === "topics" && trace?.trial && !trace.installation) {
        if (!mode && !repository && !prefix) {
          const old = await q`SELECT active FROM lor_topic_trial.control`;
          if (old.length === 1 && old[0]?.active === false) return empty();
        }
        throw unavailable();
      }
      // Read surviving member claims before any fallible control/evidence check.
      await q.savepoint(async r => {
        found.members = [...await r<TopicMember[]>`SELECT id, slug FROM ${r.unsafe(schema + '.member')} ORDER BY slug COLLATE "C", id`];
      }).catch(() => {});
      if (group === "topics" && trace?.expanded) await q.savepoint(async r => {
        const rows = await r`SELECT evidence FROM lor_topic_writer.admission`;
        // Only strict, validated evidence is authority. These surviving claims
        // merely prevent exclusions from exposing a conflicting SQL row.
        for (const row of rows) {
          const e = row.evidence;
          const claims = [...(Array.isArray(e?.settled) ? e.settled : []), ...(Array.isArray(e?.pending?.additions) ? e.pending.additions : [])];
          found.members.push(...claims.filter(m => typeof m?.id === "string" && typeof m?.slug === "string").map(({id,slug}) => ({id,slug})));
        }
      }).catch(() => {});
      if (group === "topics" && trace?.trial) throw unavailable();
      const controls = await readWriterControls(q, schema);
      const c = controls[0] as Control | undefined;
      if (controls.length !== 1 || !c || typeof c.active !== "boolean" ||
        !c.marker || !c.repository?.startsWith('/') || !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(c.prefix)) throw unavailable();
      if (!c.active && (!/^[a-f0-9]{40}$/.test(c.baseline ?? "") || !/^[a-f0-9]{40}$/.test(c.projected ?? ""))) throw unavailable();
      if (group === "topics" && c.database_identity !== fingerprint(localDatabase(config.DATABASE_URL))) throw unavailable();
      found.control = c; // Keep the verified local locator even if later inventory checks fail.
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
        legacy: group !== "topics" || proof.format === 2, pending: !!proof.pending, pendingStart: proof.settled.length, inventory: true };
      return found;
    }).catch(() => ({ ...found, invalid: true, inventory: false }));
    active.set(group, result.active && !result.invalid);
    if (group === "topics") rememberTopics(result);
    return result;
  }
  // A partial configuration can still point to a surviving private
  // history. Collect its claims even without a usable prefix or marker.
  async function retainClaims(found: Discovery, repository: string) {
    const tip = await PageWriter.topicRefClaims(repository).catch(() => null);
    if (tip) found.members = [...found.members, ...tip.members];
    return false;
  }
  // Prove just the original scope, even when a missing guard table or row
  // prevents ordinary verification. The topic group itself stays withheld.
  async function originalScope(tx: import("postgres").TransactionSql, found: Discovery) {
    const [mode, configuredRepository, configuredPrefix] = values("topics");
    const repository = found.control?.repository ?? configuredRepository, prefix = found.control?.prefix ?? configuredPrefix;
    if (!repository) return false;
    if (!prefix) return retainClaims(found, repository);
    return tx.savepoint(async q => {
      const [trace] = await q`SELECT to_regclass('lor_topic_writer.control') IS NOT NULL AS control,
        to_regclass('lor_topic_writer.member') IS NOT NULL AS member,
        to_regclass('lor_topic_writer.admission') IS NOT NULL OR EXISTS (
          SELECT 1 FROM information_schema.columns WHERE table_schema='lor_topic_writer'
          AND table_name='control' AND column_name='admission_digest') AS expanded`;
      const publisher = await PageWriter.connectForCoordinator({
        databaseUrl: config.DATABASE_URL, repository,
        topic: { prefix, files: createDatedFiles({ repository, prefix, group: "topic" }) },
      });
      try {
        const { marker, members, pin, revisions, original } = await publisher.topicHistoryScope(q);
        const surviving = found.members;
        // One surviving claim is enough to prevent a stale SQL binding or
        // digest flag from making the same page look ineligible for Git.
        found.members = [...surviving, ...members];
        if (mode !== "git" || configuredRepository !== repository || configuredPrefix !== prefix ||
            !original || !trace || trace.expanded || !(trace.control || trace.member)) return false;
        if (!trace.control) {
          return surviving.length === members.length &&
            members.every(p => surviving.some(r => r.id === p.id && r.slug === p.slug)) && await topicGuardsEnabled(q);
        }
        const controls = await readWriterControls(q, "lor_topic_writer"), c = controls[0];
        const checks = await q`SELECT 1 FROM pg_constraint WHERE conrelid='lor_topic_writer.control'::regclass
          AND contype='c' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((format = 2))'`;
        return controls.length === 1 && checks.length === 1 && c?.format === 2 && c.active === true &&
          c.marker === marker.id && c.baseline === marker.baseline && c.prefix === prefix && c.repository === repository &&
          c.database_identity === marker.database && c.enrollment_pin === pin && revisions.has(c.projected);
      } finally { await publisher.close(); }
    }).catch(() => retainClaims(found, repository));
  }
  async function checkDiskInventory(tx: import("postgres").TransactionSql, found: Discovery, retire: (writer: PageWriter) => void) {
    if (!found.inventory) {
      if (!found.control && found.active) {
        // A damaged or incomplete configuration must not hide a surviving
        // Git claim. Keep this location out of the verified control.
        const repository = await tx.savepoint(probe => claimRepository(probe)).catch(() => undefined);
        if (repository && repository !== config.LOR_TOPIC_REPOSITORY) await retainClaims(found, repository);
      }
      found.legacy = await originalScope(tx, found);
      rememberTopics(found);
      return;
    }
    if (!found.control) return;
    const c = found.control;
    try {
      await tx.savepoint(async probe => {
        // Only paths which will not prepare this publisher need a separate
        // history check. prepareRead verifies disk and SQL in its own transaction.
        const present = await lstat(path.join(c.repository, ".git/lor-topic-writer.json")).then(() => true, error => {
          if (["ENOENT", "ENOTDIR"].includes(error.code)) return false;
          throw error;
        });
        if (!present) {
          // The marker can be missing while Git still proves the SQL copy
          // predates an admission. A tip can veto SQL, never authorize writes.
          const tip = await PageWriter.topicRefClaims(c.repository).catch(error => {
            if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
            throw error;
          });
          if (tip) {
            const expected = found.pending && tip.head === c.projected ? found.members.slice(0, found.pendingStart) : found.members;
            const extra = tip.members.some(p => !expected.some(m => m.id === p.id && m.slug === p.slug));
            if (extra || tip.installation !== c.marker || tip.prefix !== c.prefix ||
                tip.members.length !== expected.length) {
              found.members = [...found.members, ...tip.members];
              throw unavailable();
            }
          }
          return;
        }
        const coordinator = c.active && !found.invalid && !found.pending;
        const publisher = coordinator ? await handle(probe, "topics", found, retire) : await PageWriter.connectForCoordinator({
          databaseUrl: config.DATABASE_URL, repository: c.repository,
          topic: { prefix: c.prefix, files: createDatedFiles({ repository: c.repository, prefix: c.prefix, group: "topic", expanded: c.format === 3 }) },
        });
        try {
          if (found.pending) await publisher!.checkPendingForServing(probe);
          else await publisher!.checkInventoryForServing(probe);
        }
        finally { if (!coordinator) await publisher!.close(); }
      });
    } catch {
      // SQL alone may have been restored to the original format. A present
      // marker with newer membership invalidates that narrower scope too.
      found.invalid = true; found.inventory = false;
      found.legacy = await originalScope(tx, found);
      rememberTopics(found); active.set("topics", false);
    }
  }
  async function handle(tx: import("postgres").TransactionSql, group: Group, found: Discovery, retire: (writer: PageWriter) => void) {
    if (found.invalid || found.pending) throw unavailable();
    if (!found.active) return undefined;
    const c = found.control!;
    const key = JSON.stringify([c.marker, c.repository, c.prefix, c.format]);
    const previous = handles.get(group);
    if (previous?.key === key) return previous.writer;
    open();
    if (previous) { handles.delete(group); retire(previous.writer); }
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

  // An excluded root or a generated slug stays independent of the topic
  // publisher. A row moved there with an enrolled ID is not such a page.
  // Use the supplied transaction (especially on inbox capture), without
  // checking out a second connection or acquiring the topic advisory lock.
  async function checkExcludedId(probe: Tx, slug: string) {
    const [trace] = await probe`SELECT p.id, to_regclass('lor_topic_writer.member') IS NOT NULL AS members,
      to_regclass('lor_topic_writer.control') IS NOT NULL AS installed,
      to_regclass('lor_topic_writer.admission') IS NOT NULL AS evidence FROM public.page p WHERE p.slug=${slug}`;
    if (!trace) return;
    if (trace.members && (await probe`SELECT 1 FROM lor_topic_writer.member m WHERE to_jsonb(m)->>'id'=${trace.id} LIMIT 1`).length) throw unavailable();
    if (trace.evidence && (await probe`SELECT 1 FROM lor_topic_writer.admission a WHERE
      to_jsonb(a)->'evidence'->'settled' @> jsonb_build_array(jsonb_build_object('id', ${trace.id}::text))
      OR to_jsonb(a)->'evidence'->'pending'->'additions' @> jsonb_build_array(jsonb_build_object('id', ${trace.id}::text)) LIMIT 1`).length) throw unavailable();
    // A partial SQL restore can predate the membership row as well as
    // the slug change. The remaining private ref can only veto a claimed
    // ID. Missing storage cannot make an unrelated root unavailable.
    const repositories = new Set<string>();
    if (config.LOR_TOPIC_REPOSITORY) repositories.add(config.LOR_TOPIC_REPOSITORY);
    if (trace.installed) {
      const location = await claimRepository(probe);
      if (location) repositories.add(location);
    }
    for (const repository of repositories) {
      const tip = await PageWriter.topicRefClaims(repository).catch(() => null);
      if (tip?.members.some(p => p.id === trace.id)) throw unavailable();
    }
  }

  async function readScoped<T>(reader: (tx: Tx, verified: Map<Group, Discovery>) => Promise<T>, scope: Scope, exact?: string,
    operation: "read" | "create" | "update" | "digest" = "read"): Promise<T> {
    open();
    // A direct update already queued on an old handle can need this same
    // transaction's advisory lock. Drain the old connection only after release.
    const drains: Promise<void>[] = [];
    function retire(writer: PageWriter) {
      const close = () => writer.close();
      const done = transaction.then(close, close);
      drains.push(done);
      retiring.add(done);
    }
    const transaction = db.begin(async tx => {
      await refuseSubjectInstallation(tx);
      if (!scope.topics && exact !== undefined) await checkExcludedId(tx, exact);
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
              await checkDiskInventory(tx, found, retire);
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
          if (group === "topics" && exact === undefined && !found.active) await checkDiskInventory(tx, found, retire);
          if (group === "topics" && exact !== undefined) {
            const [row] = await tx<Identity[]>`SELECT id, slug, entity_id, intent_id, in_digest FROM public.page WHERE slug=${exact} FOR SHARE`;
            if (!claims(found, exact, row) || !found.active) await checkDiskInventory(tx, found, retire);
            const member = claims(found, exact, row);
            if (!member && found.inventory && (!found.active || !found.legacy || !exact.startsWith("topics/") || known.get(group) === found.signature)) {
              // A provable SQL sibling needs no disk handle or serving settings.
              continue;
            }
            if (!member && !found.inventory && !(found.legacy ? exact.startsWith("topics/") : possibleTopicMember(exact)) ) continue;
            if (!member && !found.inventory && validAdditionSlug(exact) && row && (row.entity_id || row.intent_id || row.in_digest) &&
              (operation === "read" || operation === "update")) continue;
          }
          const publisher = await handle(tx, group, found, retire);
          if (!publisher) continue;
          const slugs = await publisher.prepareRead(tx);
          open();
          // Dated membership can grow while reconciling its publication.
          if (group === "dated") found.members = slugs.map(slug => ({id: "", slug}));
          known.set(group, found.signature);
          if (group === "topics") rememberTopics(found);
        }
      } catch { throw unavailable(); }
      return withPageOmissions(tx, omit, omittedGroups, () => withEditingDestinations(tx, slug => {
        const group = dateNamespace(slug) ? "dated" : "topics", found = verified.get(group);
        if (!scope[group] || !found?.active || !found.members.some(m => m.slug === slug)) return null;
        return { path: group === "topics" ? topicPath(found.control!.prefix, slug) : `${found.control!.prefix}/${slug}.md`,
          command: `${group === "topics" ? "lor-topic" : "lor-journal"} review ${slug}` };
      }, () => reader(tx, verified)));
    });
    try { return await transaction as T; }
    finally {
      try { await Promise.all(drains); }
      finally { for (const done of drains) retiring.delete(done); }
    }
  }
  const scopeFor = (slug?: string): Scope => ({ topics: slug === undefined || possibleTopicMember(slug), dated: slug === undefined || dateNamespace(slug) });
  const owns = (slug: string) => !!((dateNamespace(slug) && active.get("dated")) || topicSlugs.includes(slug) || topicNamespace && (originalOnly ? slug.startsWith("topics/") : possibleTopicMember(slug)));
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
    async select(slug, operation = "read", probe = db) {
      open();
      if (!possibleTopicMember(slug) && !dateNamespace(slug)) {
        await refuseSubjectInstallation(probe);
        await checkExcludedId(probe, slug);
        return false;
      }
      return readScoped(async (tx, verified) => {
        const found = verified.get(dateNamespace(slug) ? "dated" : "topics");
        if (!found?.active) return false;
        const [row] = await tx<Identity[]>`SELECT id, slug, entity_id, intent_id, in_digest FROM public.page WHERE slug=${slug} FOR SHARE`;
        return dateNamespace(slug) ? validDatedSlug(slug) : claims(found, slug, row);
      }, scopeFor(slug), slug, operation);
    },
    async update(input, operationId) {
      await refuseSubjectInstallation(db);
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
  const unregister = registerPageWriter(db, writer, owns);
  const forget = registerSubjectLocation(db, config.DATABASE_URL);
  let detached = false;
  function detach() {
    if (detached) return;
    detached = true;
    unregister();
    forget();
  }
  return { writer, detach, async close() {
    if (closed) return;
    closed = true; detach();
    await Promise.all([...retiring, ...Array.from(handles.values(), h => h.writer.close())]); handles.clear();
  } };
}
let current: ReturnType<typeof installPageServing> | undefined;
export async function initializePageServing(probe: Tx = sql) {
  await refuseSubjectInstallation(probe);
  if (current) return current.writer;
  const configured = env.LOR_TOPIC_MODE || env.LOR_TOPIC_REPOSITORY || env.LOR_TOPIC_PREFIX ||
    env.LOR_DATED_MODE || env.LOR_DATED_REPOSITORY || env.LOR_DATED_PREFIX;
  const [trace] = await probe`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL OR
    to_regnamespace('lor_topic_trial') IS NOT NULL OR to_regnamespace('lor_dated_writer') IS NOT NULL OR
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname LIKE 'lor_topic_%' OR tgname LIKE 'lor_dated_%') AS present`;
  if (!configured && !trace?.present) return;
  current ??= installPageServing(sql, env);
  return current.writer;
}
export async function closePageServing() { await current?.close(); current = undefined; }
