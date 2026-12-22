// Link changes use the same advisory lock as text publication. A disk claim can
// rule out an ordinary SQL update. It cannot authorize a change of subject.
import { isDeepStrictEqual as equal } from "node:util";
import path from "node:path";
import type postgres from "postgres";
import { sql, type Sql, type Tx } from "../../db/client.js";
import { env } from "../env.js";
import { checkConnection, localDatabase } from "../../../scripts/page-archive.js";
import { fingerprint } from "../../../scripts/dated-contract.js";
import { createDatedFiles } from "../../../scripts/dated-files.js";
import {
  admissionDigest, discoverTopicEvidence, saveAdmission, topicOmissions, SubjectTransition, type TopicMember,
} from "../../../scripts/topic-admission.js";
import { lookupSubjects, subjectLinks } from "../../../scripts/subject-links.js";
import { PageWriter, topicGuardsEnabled } from "../../../scripts/page-writer-core.js";
import { Refused } from "../errors.js";

type Location = Pick<typeof env, "DATABASE_URL" | "LOR_TOPIC_MODE" | "LOR_TOPIC_REPOSITORY" | "LOR_TOPIC_PREFIX" | "LOR_DATED_REPOSITORY">;
const locations = new WeakMap<Sql, Location>();
export function registerSubjectLocation(db: Sql, settings: Location) {
  if (db !== sql) locations.set(db, settings);
  return () => { if (db !== sql) locations.delete(db); };
}
const location = (db: Sql) => db === sql ? env : locations.get(db);
const refusal = () => new Refused("topic-writer-unavailable", "the installed subject links could not be verified");
function need(condition: unknown): asserts condition {
  if (!condition) throw refusal();
}

type Transaction = postgres.TransactionSql;
type Inventory = Awaited<ReturnType<typeof discoverTopicEvidence>>;
export type SubjectPage = TopicMember & { in_digest: boolean; entity_id: string | null; intent_id: string | null };
export type SubjectVisibility = (page: SubjectPage) => boolean;

/** Caller owns the topic advisory lock. checkConnection probes PG18 on a separate
 * socket, never on a second slot in the caller's pool. Disk is not an authority here. */
export async function verifySubjectControl(db: Sql, tx: Transaction) {
  const url = location(db)?.DATABASE_URL;
  need(url);
  const target = localDatabase(url);
  await checkConnection(tx, target);
  const proof = await discoverTopicEvidence(tx);
  need(proof.control.database_identity === fingerprint(target) && proof.format === 4 &&
    proof.evidence?.format === 2 && proof.control.active === true && await topicGuardsEnabled(tx));
  return { ...proof, evidence: proof.evidence };
}

// An application URL can include options which the publisher refuses.
// Match the local database actually used by the caller for vetoes only.
// This must never supply a writer connection or grant ownership.
export async function claimRepository(db: Sql, probe: Tx) {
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

// The journal can share the topic checkout. A configured path is
// sufficient for a veto. For a path found only in the local journal
// control, first match its marker, prefix and enrollment on disk.
export async function journalTopicClaims(db: Sql, probe: Tx, cfg: Location | undefined) {
  const settings = cfg?.LOR_DATED_REPOSITORY;
  const tip = settings && settings !== cfg?.LOR_TOPIC_REPOSITORY
    ? await PageWriter.topicRefClaims(settings).catch(() => null) : null;
  const members = tip?.members ?? [];
  const { host: hosts, database } = db.options;
  if (hosts.length !== 1 || !hosts[0] || !path.isAbsolute(hosts[0])) return members;
  const [journal] = await probe`SELECT to_regclass('lor_dated_writer.control') IS NOT NULL AS installed`;
  if (!journal?.installed) return members;
  const controls = await probe`SELECT to_jsonb(c) AS control FROM lor_dated_writer.control c
    WHERE inet_server_addr() IS NULL AND current_database()=${database}`;
  const c = controls[0]?.control;
  if (controls.length === 1 && c?.format === 1 && typeof c.repository === "string" &&
    c.repository !== settings && c.repository !== cfg?.LOR_TOPIC_REPOSITORY && typeof c.baseline === "string") {
    const shared = await PageWriter.topicRefClaims(c.repository, c).catch(() => null);
    if (shared) members.push(...shared.members);
  }
  return members;
}

// The guard and SQL approval can still identify a conflicting page even if a
// different part of discovery failed. None of these partial claims grants access.
async function survivingClaims(tx: Transaction, subjects: Set<string>) {
  const members: TopicMember[] = [];
  await tx.savepoint(async q => {
    members.push(...await q<TopicMember[]>`SELECT id, slug FROM lor_topic_writer.member`);
  }).catch(() => {});
  await tx.savepoint(async q => {
    for (const { evidence } of await q`SELECT evidence FROM lor_topic_writer.admission`) {
      // Damaged evidence cannot make a lost binding look like a page-free
      // contact. Preserve only vetoes, including later transfer targets.
      const remember = (subject: unknown) => {
        if (subject && typeof subject === "object" && "table" in subject && "id" in subject &&
          typeof subject.table === "string" && typeof subject.id === "string")
          subjects.add(subject.table + "/" + subject.id);
      };
      const inspect = (a: { additions?: unknown } | undefined) => {
        if (Array.isArray(a?.additions)) for (const page of a.additions) remember(page?.subject);
      };
      inspect(evidence?.pending);
      if (Array.isArray(evidence?.records)) for (const record of evidence.records) inspect(record?.approval);
      if (Array.isArray(evidence?.transitions)) for (const t of evidence.transitions) remember(t?.to);
      for (const rows of [evidence?.settled, evidence?.pending?.additions]) {
        if (Array.isArray(rows)) for (const p of rows) {
          if (typeof p?.id === "string" && typeof p.slug === "string") members.push({ id: p.id, slug: p.slug });
        }
      }
    }
  }).catch(() => {});
  return members;
}

async function projectionVisible(db: Sql, tx: Transaction, proof: Inventory) {
  const cfg = location(db), c = proof.control;
  if (!cfg || cfg.LOR_TOPIC_MODE !== "git" || cfg.LOR_TOPIC_REPOSITORY !== c.repository ||
    cfg.LOR_TOPIC_PREFIX !== c.prefix || !cfg.DATABASE_URL || !c.active || proof.pending) return false;
  return tx.savepoint(async q => {
    const repository = c.repository, prefix = c.prefix;
    await PageWriter.verifySubjectProjection(db, q, {
      databaseUrl: cfg.DATABASE_URL!, repository,
      topic: { prefix, files: createDatedFiles({ repository, prefix, group: "topic", expanded: true }) },
    });
    return true;
  }).catch(() => false);
}

interface Scope {
  proof?: Inventory;
  uncertain?: Set<string>;
  claimed: (page: SubjectPage) => boolean;
  visible: SubjectVisibility;
}
const ordinary: Scope = { claimed: () => false, visible: () => true };

/** Take only at the outer transaction, before locking a contact, project or
 * page. A stale Git projection withholds the slug but never reconciles here. */
export async function lockSubjectPages(db: Sql, tx: Transaction): Promise<Scope> {
  await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
  const cfg = location(db);
  const [trace] = await tx`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL AS installed,
    to_regclass('lor_topic_writer.control') IS NOT NULL AS control,
    to_regnamespace('lor_topic_trial') IS NOT NULL AS trial`;
  const shared = trace?.control ? [] : await journalTopicClaims(db, tx, cfg);
  if (!trace?.installed && !shared.length && !cfg?.LOR_TOPIC_REPOSITORY && !cfg?.LOR_TOPIC_PREFIX && !cfg?.LOR_TOPIC_MODE) return ordinary;
  const proof = trace?.control && !trace.trial
    ? await tx.savepoint(discoverTopicEvidence).catch(() => undefined) : undefined;
  const uncertain = new Set<string>();
  const claims = proof ? [...proof.settled, ...(proof.pending?.additions ?? [])] : await survivingClaims(tx, uncertain);
  claims.push(...shared);
  const repositories = new Set([cfg?.LOR_TOPIC_REPOSITORY]);
  if (trace?.control) repositories.add(await tx.savepoint(q => claimRepository(db, q)).catch(() => undefined));
  let coherent = proof !== undefined && typeof proof.control.active === "boolean";
  for (const path of repositories) {
    if (!path) continue;
    const disk = await PageWriter.topicRefClaims(path).catch(() => null);
    if (!disk) continue;
    if (disk.installation !== proof?.control.marker || disk.prefix !== proof?.control.prefix ||
      disk.members.some(p => !claims.some(s => s.id === p.id && s.slug === p.slug))) coherent = false;
    claims.push(...disk.members);
  }
  if (proof && !proof.control.active && coherent) return ordinary;
  const omit = topicOmissions(claims, coherent ? "complete" : "subject-possible");
  const claimed = (p: SubjectPage) => omit(p.slug, p);
  const current = coherent && proof?.format === 4 && await projectionVisible(db, tx, proof) ? proof.links : null;
  return { proof: coherent ? proof : undefined, claimed, uncertain,
    visible: p => !claimed(p) || current?.get(p.id)?.slug === p.slug };
}

type LockedPage = SubjectPage & { rest: string };
type Change = { from: string; keep: string } | { project: string };

/** Called after the relevant subject rows are locked. No caller can supply
 * a destination page, transition record, arbitrary column or edited text. */
export async function changeSubjectLink(db: Sql, tx: Transaction, scope: Scope, change: Change) {
  const merge = "keep" in change;
  const column = merge ? "entity_id" : "intent_id";
  const from = merge ? change.from : change.project;
  const ids = merge ? [from, change.keep] : [from];
  need(!ids.some(id => scope.uncertain?.has((merge ? "entity/" : "intent/") + id)));
  const pages = await tx<LockedPage[]>`SELECT id, slug, entity_id, intent_id, in_digest,
      (to_jsonb(p) - ${column}::text)::text AS rest
    FROM public.page p WHERE ${tx(column)} IN ${tx(ids)} ORDER BY id FOR UPDATE`;
  need(pages.length <= ids.length && new Set(pages.map(p => p[column])).size === pages.length);
  const source = pages.find(p => p[column] === from);
  const kept = merge ? pages.find(p => p.entity_id === change.keep) : undefined;
  const next = merge && !kept ? change.keep : null;
  const result = { page: source?.slug ?? null, detached: source && kept ? source : null };
  const enrolled = pages.filter(scope.claimed);
  // Even a retained page must agree with its recorded identity. Never
  // switch to the ordinary path on missing, pending or untrusted metadata.
  let checked: Awaited<ReturnType<typeof verifySubjectControl>> | undefined;
  if (enrolled.length) {
    need(scope.proof?.format === 4);
    checked = await verifySubjectControl(db, tx).catch(() => { throw refusal(); });
    need(!checked.pending && equal(checked.control, scope.proof.control) && equal(checked.evidence, scope.proof.evidence));
    for (const page of enrolled) {
      const link = checked.links.get(page.id);
      need(link && link.slug === page.slug && link.current?.id === page[column]);
    }
  }
  if (!source) return result;
  if (!checked || !scope.claimed(source)) {
    await setLink(tx, source, column, next, false);
    if (kept) await checkPage(tx, kept, column, kept[column]);
    return result;
  }
  const link = checked.links.get(source.id)!;
  const evidence = checked.evidence;
  const common = { installation: evidence.installation, approvalPin: link.approvalPin,
    pageId: source.id, from: link.current, revision: evidence.transitions.length + 1 };
  const successor = merge ? (await lookupSubjects(tx, [{ table: "entity", id: change.keep }]))
    .get("entity/" + change.keep)?.subject : null;
  const transition = SubjectTransition.parse(!merge ? { ...common, kind: "project-delete", to: null }
    : kept ? { ...common, kind: "merge-detach", to: null, keptSubject: successor, keptPage: { id: kept.id, slug: kept.slug } }
    : { ...common, kind: "transfer", to: successor });
  const updated = { ...evidence, transitions: [...evidence.transitions, transition] };
  subjectLinks(updated);
  await setLink(tx, source, column, next, true);
  if (kept) await checkPage(tx, kept, column, kept[column]);
  await saveAdmission(tx, updated, 4);
  const saved = await discoverTopicEvidence(tx);
  need(equal(saved.evidence, updated) &&
    equal(saved.control, { ...checked.control, admission_digest: admissionDigest(updated) }));
  return result;
}

async function setLink(tx: Transaction, source: LockedPage, column: "entity_id" | "intent_id", next: string | null,
  guarded: boolean) {
  // The only statement that can use the exemption is the binding update.
  // PostgreSQL rolls back the local setting if that statement aborts.
  if (guarded) await tx`SELECT set_config('lor_topic_writer.writing', txid_current()::text, true)`;
  const changed = await tx`UPDATE public.page p SET ${tx(column)} = ${next}
    WHERE id = ${source.id} AND ${tx(column)} = ${source[column]} RETURNING id`;
  if (guarded) await tx`SELECT set_config('lor_topic_writer.writing', '', true)`;
  need(changed.length === 1 && changed[0]?.id === source.id);
  // RETURNING can predate an AFTER trigger. Check the resulting row, including
  // microseconds and any columns added later, before recording the move.
  await checkPage(tx, source, column, next);
}
async function checkPage(tx: Transaction, page: LockedPage, column: "entity_id" | "intent_id", target: string | null) {
  const [row] = await tx`SELECT ${tx(column)} AS target, (to_jsonb(p) - ${column}::text)::text AS rest
    FROM public.page p WHERE p.id = ${page.id}`;
  need(row && row.target === target && row.rest === page.rest);
}
