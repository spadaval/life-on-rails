// Shared installed-topic wire contracts. No application config, startup, or authority from files.
import { isDeepStrictEqual as equal } from "node:util";
import { z } from "zod";
import type postgres from "postgres";
import { ArchivePage, ArchiveVersion, validateSnapshot, type Snapshot } from "./page-archive.js";
import { validDatedSlug, fingerprint as serializedFingerprint } from "./dated-contract.js";
import { validTopicSlug } from "./topic-contract.js";
import {
  SubjectSelection, SubjectTransition, checkLiveLinks, reviewedLinks, subjectLinks, subjectTextSnapshot, type SubjectMap,
} from "./subject-links.js";
export { subjectTextSnapshot, SubjectSelection, SubjectTransition } from "./subject-links.js";
import { Refused } from "../src/server/errors.js";

// jsonb and JSON object property order must produce the same authority digest.
const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : v !== null && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,x]) => [k,canonical(x)])) : v;
export const admissionDigest = (v: unknown) => serializedFingerprint(canonical(v));
const fingerprint = admissionDigest;

const reserved = new Set(["topics", "days", "weeks", "briefs", "inbox", "agent", "me", "messaging-rules", "generated"]);
export const validAdditionSlug = (slug: string) => /^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9-]+)+$/.test(slug) &&
  slug.length <= 3500 && slug.split("/").every(p => p.length <= 240) && !reserved.has(slug.split("/")[0]!);
export const possibleTopicMember = (slug: string) => slug.startsWith("topics/") || validAdditionSlug(slug);
export const validInstalledTopicSlug = (slug: string) => validTopicSlug(slug) || validAdditionSlug(slug);
export function topicPath(prefix: string, slug: string) {
  need(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix) && validInstalledTopicSlug(slug), "unsafe installed path");
  const name = `${prefix}/${validTopicSlug(slug) ? "" : "authored/"}${slug}.md`;
  need(Buffer.byteLength(name) < 4096, "installed path exceeds portable bounds");
  return name;
}
export const ADMISSION_CONFIRMATION = "add exactly these reviewed existing notes to this topic history";
const oid = z.string().regex(/^[a-f0-9]{40}$/), digest = z.string().regex(/^[a-f0-9]{64}$/);
const operation = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,127}$/);
export const TopicMember = z.object({ id: ArchivePage.shape.id, slug: z.string() }).strict();
export type TopicMember = z.infer<typeof TopicMember>;
/** Use only inside the locked read which collected these rows. A surviving
 * claim vetoes both a renamed ID and an impostor at the old slug. Missing
 * inventory is not permission to read a bound page on a possible SQL 4 copy. */
export function topicOmissions(claims: readonly TopicMember[],
  inventory: "complete" | "original-only" | "unbound-possible" | "subject-possible") {
  const ids = new Set(claims.map(m => m.id));
  const names = new Set(claims.map(m => m.slug));
  return (slug: string, row?: { id: string; in_digest: boolean; entity_id: string | null; intent_id: string | null }) => {
    if (names.has(slug) || row && ids.has(row.id)) return true;
    if (inventory === "complete") return false;
    if (slug.startsWith("topics/")) return true;
    if (inventory === "original-only" || !validAdditionSlug(slug) || row?.in_digest) return false;
    return inventory === "subject-possible" || !(row?.entity_id || row?.intent_id);
  };
}

export const AdmissionSelection = TopicMember.extend({ purpose: z.enum(["authored-note", "working-draft"]) }).strict();
export type AdmissionSelection = z.infer<typeof AdmissionSelection>;
const snapshot = z.object({ pages: z.array(ArchivePage), versions: z.array(ArchiveVersion) }).strict();
export const TopicAdmission = z.object({
  kind: z.literal("lor-note-admission-1"), installation: z.string().uuid(), operationId: operation,
  parent: oid, prefix: z.string(), additions: z.array(AdmissionSelection).min(1), snapshot,
  additionDigest: digest, priorMembers: z.array(TopicMember).min(1), priorInventoryDigest: digest,
  destinations: z.array(z.object({ slug: z.string(), path: z.string(), state: z.literal("absent") }).strict()), pin: digest,
}).strict();
export type TopicAdmission = z.infer<typeof TopicAdmission>;
export const SubjectAdmission = TopicAdmission.extend({
  kind: z.literal("lor-subject-admission-1"), additions: z.array(SubjectSelection).min(1),
  originDatabase: digest, subjectRevision: z.number().int().nonnegative(),
}).strict();
export type SubjectAdmission = z.infer<typeof SubjectAdmission>;
export const PublisherAdmission = z.discriminatedUnion("kind", [TopicAdmission, SubjectAdmission]);
export type PublisherAdmission = z.infer<typeof PublisherAdmission>;
export const TopicAdmissionEvidence = z.object({
  format: z.literal(1), installation: z.string().uuid(), baseline: oid, enrollmentPin: digest,
  initial: z.array(TopicMember).min(1), settled: z.array(TopicMember).min(1),
  records: z.array(z.object({ approval: TopicAdmission, child: oid.nullable() }).strict()),
  pending: TopicAdmission.nullable(),
}).strict();
export type TopicAdmissionEvidence = z.infer<typeof TopicAdmissionEvidence>;
export const SubjectEvidence = TopicAdmissionEvidence.extend({
  format: z.literal(2), originDatabase: digest,
  records: z.array(z.strictObject({ approval: PublisherAdmission, child: oid.nullable() })),
  pending: PublisherAdmission.nullable(), transitions: z.array(SubjectTransition),
}).strict();
export type SubjectEvidence = z.infer<typeof SubjectEvidence>;
export type AdmissionEvidence = TopicAdmissionEvidence | SubjectEvidence;
export const SUBJECT_CONFIRMATION = "add exactly these reviewed subject notes and preserve their SQL links";

export function reserveAdmission(prior: AdmissionEvidence, approval: PublisherAdmission): AdmissionEvidence {
  need(!prior.pending, "another admission is pending");
  if (approval.kind === "lor-subject-admission-1") {
    if (prior.format === 1) return { ...prior, format: 2, originDatabase: approval.originDatabase,
      transitions: [], pending: approval };
    return { ...prior, pending: approval };
  }
  return { ...prior, pending: approval };
}
export function finishAdmission(e: AdmissionEvidence, child: string | null) {
  need(e.pending, "expected a pending admission");
  if (child) e.settled = sortTopicMembers([...e.settled, ...topicMembers(e.pending.snapshot)]);
  if (e.format === 1) e.records.push({ approval: e.pending, child });
  else e.records.push({ approval: e.pending, child });
  e.pending = null;
}
function need(ok: unknown, message: string): asserts ok { if (!ok) throw new Refused("topic-evidence-invalid", message); }
export const topicMembers = (s: Snapshot): TopicMember[] => s.pages.map(({ id, slug }) => ({ id, slug }));
export const sortTopicMembers = <T extends TopicMember>(rows: T[]): T[] => [...rows].sort((a,b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
function inventory(rows: TopicMember[], valid = validInstalledTopicSlug, allowEmpty = false) {
  need((allowEmpty || rows.length) && equal(rows, sortTopicMembers(rows)) && new Set(rows.map(p => p.id)).size === rows.length &&
    new Set(rows.map(p => p.slug)).size === rows.length && rows.every(p => valid(p.slug)), "invalid canonical topic inventory");
}
export function validateSelection(input: unknown): AdmissionSelection[] {
  const rows = z.array(AdmissionSelection).min(1).parse(input);
  inventory(rows);
  need(rows.every(p => validAdditionSlug(p.slug)), "reserved page family cannot join admission");
  return rows;
}
export function validateSubjectSelection(input: unknown): SubjectSelection[] {
  const rows = z.array(SubjectSelection).min(1).parse(input);
  inventory(rows);
  need(rows.every(p => validAdditionSlug(p.slug)), "reserved page family cannot join admission");
  need(new Set(rows.map(({ subject: s }) => s.table + "/" + s.id)).size === rows.length,
    "multiple pages for one subject");
  return rows;
}
export function admissionText(a: PublisherAdmission) {
  return subjectTextSnapshot(a.snapshot, a.kind === "lor-subject-admission-1" ? reviewedLinks(a) : new Map());
}
export function validateAdmission(input: unknown): PublisherAdmission {
  const a = PublisherAdmission.parse(input), { pin, ...inputs } = a;
  if (a.kind === "lor-subject-admission-1") validateSubjectSelection(a.additions);
  else validateSelection(a.additions);
  inventory(a.priorMembers);
  const s = validateSnapshot(a.snapshot);
  need(equal(s, a.snapshot) && equal(topicMembers(s), a.additions.map(({ id, slug }) => ({ id, slug }))),
    "reviewed identities or history differ");
  admissionText(a);
  need(!a.additions.some(p => a.priorMembers.some(q => q.id === p.id || q.slug === p.slug)), "admission overlaps prior members");
  need(a.additionDigest === fingerprint(s) && a.priorInventoryDigest === fingerprint(a.priorMembers) &&
    equal(a.destinations, a.additions.map(p => ({ slug: p.slug, path: topicPath(a.prefix, p.slug), state: "absent" }))) &&
    pin === fingerprint(inputs), "admission digest or confirmation pin differs");
  return a;
}
export function makeAdmission(input: Omit<TopicAdmission, "pin">) { return TopicAdmission.parse(validateAdmission({ ...input, pin: fingerprint(input) })); }
export function makeSubjectAdmission(input: Omit<SubjectAdmission, "pin">) {
  return SubjectAdmission.parse(validateAdmission({ ...input, pin: fingerprint(input) }));
}
export interface TopicEvidenceControl { origin_database?: string; format: number; marker: string; baseline: string | null; enrollment_pin?: string; admission_digest?: string | null; prefix?: string }
/** SQL versions are independent of marker/file versions. Also used by offline recovery. */
interface TopicEvidenceInput { control: TopicEvidenceControl; members: TopicMember[]; admission?: unknown; group?: "topic" | "dated";
  marker?: { format: number; id: string; baseline: string | null; prefix?: string }; fileState?: { format: number; prefix?: string }; recoveryFormat?: string | number }
type TopicEvidence = { format: 2 | 3 | 4; settled: TopicMember[]; pending: PublisherAdmission | null;
  evidence: AdmissionEvidence | undefined; links: SubjectMap };
type DatedEvidence = { format: 1; settled: TopicMember[]; pending: null; evidence: undefined };
export function validateTopicEvidence(input: TopicEvidenceInput & { group: "dated" }): DatedEvidence;
export function validateTopicEvidence(input: TopicEvidenceInput & { group?: "topic" }): TopicEvidence;
export function validateTopicEvidence(input: TopicEvidenceInput): TopicEvidence | DatedEvidence {
  const { control: c, members, marker, fileState, recoveryFormat } = input;
  const dated = input.group === "dated", diskFormat = dated ? 1 : 2;
  inventory(members,dated ? validDatedSlug : validInstalledTopicSlug,dated);
  need(!marker || marker.format === diskFormat && marker.id === c.marker && marker.baseline === c.baseline && (c.prefix === undefined || marker.prefix === c.prefix), "SQL and disk installation differ");
  need(!fileState || fileState.format === diskFormat && (c.prefix === undefined || fileState.prefix === c.prefix), "disk state format differs from publisher group");
  if (dated) {
    need(c.format === 1 && input.admission === undefined && c.admission_digest === undefined &&
      (recoveryFormat === undefined || [1,"lor-page-backup-1","lor-page-backup-2","lor-page-backup-3"].includes(recoveryFormat)),"dated storage formats differ");
    return {format:1,settled:members,pending:null,evidence:undefined};
  }
  if (c.format === 2) {
    need(input.admission === undefined && c.admission_digest === undefined && c.origin_database === undefined && members.every(p => validTopicSlug(p.slug)) &&
      (recoveryFormat === undefined || recoveryFormat === "lor-page-backup-1"), "legacy topic evidence differs");
    return { format: 2 as const, settled: members, pending: null, evidence: undefined, links: new Map() };
  }
  need((c.format === 3 || c.format === 4) && c.baseline && c.enrollment_pin && c.admission_digest,
    "unsupported topic control format or missing digest");
  const e = c.format === 4 ? SubjectEvidence.parse(input.admission) : TopicAdmissionEvidence.parse(input.admission);
  need(e.installation === c.marker && e.baseline === c.baseline && e.enrollmentPin === c.enrollment_pin &&
    fingerprint(e) === c.admission_digest && (recoveryFormat === undefined ||
      recoveryFormat === (c.format === 4 ? "lor-page-backup-3" : "lor-page-backup-2")),
    "admission authority differs from control");
  if (e.format === 2) {
    need(c.origin_database === e.originDatabase && (e.pending?.kind === "lor-subject-admission-1" ||
      e.records.some(r => r.approval.kind === "lor-subject-admission-1")), "subject approval or original database missing");
  } else need(c.origin_database === undefined, "unexpected subject metadata");
  need(e.records.length || e.pending,"expanded membership requires an admission or cancellation record");
  inventory(e.initial); need(e.initial.every(p => validTopicSlug(p.slug)), "initial enrollment changed");
  let settled = e.initial;
  const seen = new Set<string>();
  for (const r of e.records) {
    const a = validateAdmission(r.approval);
    need(a.installation === e.installation && (c.prefix === undefined || a.prefix === c.prefix) && equal(a.priorMembers, settled) && !seen.has(a.operationId), "settled admission evidence differs");
    seen.add(a.operationId);
    if (r.child) settled = sortTopicMembers([...settled, ...a.additions.map(({ id, slug }) => ({ id, slug }))]);
  }
  need(equal(e.settled, settled), "settled inventory differs");
  if (e.pending) {
    const a = validateAdmission(e.pending);
    need(a.installation === e.installation && (c.prefix === undefined || a.prefix === c.prefix) && equal(a.priorMembers, settled) && !seen.has(a.operationId), "pending admission evidence differs");
  }
  need(equal(members, sortTopicMembers([...settled, ...(e.pending?.additions.map(({ id, slug }) => ({ id, slug })) ?? [])])), "reserved SQL inventory differs");
  need(recoveryFormat === undefined || !e.pending, "pending admission cannot be backed up");
  return { format: c.format, settled, pending: e.pending, evidence: e,
    links: e.format === 2 ? subjectLinks(e) : new Map() };
}
/** Keep the same enrolled members, guards, marker and enrollment pin. Both SQL
 * format changes and the first reservation commit in one transaction. */
export async function saveAdmission(tx: postgres.TransactionSql, evidence: AdmissionEvidence, previous: 2 | 3 | 4) {
  const format = evidence.format === 1 ? 3 : 4;
  need(previous <= format, "cannot downgrade an admission");
  if (format !== previous) {
    const checks = await tx`SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid = 'lor_topic_writer.control'::regclass AND contype = 'c'`;
    const old = checks.filter(c => c.definition === `CHECK ((format = ${previous}))`);
    need(old.length === 1, "original format constraint differs");
    await tx`ALTER TABLE lor_topic_writer.control DROP CONSTRAINT ${tx(old[0]!.conname)}`;
    if (previous === 2) {
      await tx`ALTER TABLE lor_topic_writer.control ADD COLUMN admission_digest text`;
      await tx`CREATE TABLE lor_topic_writer.admission (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
        format integer NOT NULL CHECK(format = 1), evidence jsonb NOT NULL)`;
    }
    if (evidence.format === 2) {
      const constraints = await tx`SELECT conname FROM pg_constraint
        WHERE conrelid = 'lor_topic_writer.admission'::regclass AND contype = 'c' AND convalidated
        AND pg_get_constraintdef(oid) = 'CHECK ((format = 1))'`;
      need(constraints.length === 1, "original admission constraint differs");
      await tx`ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT ${tx(constraints[0]!.conname)}`;
      await tx`ALTER TABLE lor_topic_writer.control ADD COLUMN origin_database text`;
      await tx`UPDATE lor_topic_writer.control SET origin_database = ${evidence.originDatabase}`;
      await tx`ALTER TABLE lor_topic_writer.control ALTER COLUMN origin_database SET NOT NULL`;
    }
  }
  await tx`INSERT INTO lor_topic_writer.admission (singleton, format, evidence) VALUES (true,${evidence.format},${tx.json(evidence)})
    ON CONFLICT(singleton) DO UPDATE SET evidence = excluded.evidence, format = excluded.format`;
  await tx`UPDATE lor_topic_writer.control SET format = ${format}, admission_digest = ${admissionDigest(evidence)}`;
  if (format !== previous) {
    if (previous === 2) await tx`ALTER TABLE lor_topic_writer.control ALTER COLUMN admission_digest SET NOT NULL`;
    if (format === 4) {
      await tx`ALTER TABLE lor_topic_writer.control ADD CONSTRAINT control_format_check CHECK(format = 4)`;
      await tx`ALTER TABLE lor_topic_writer.admission ADD CONSTRAINT admission_format_check CHECK(format = 2)`;
    } else await tx`ALTER TABLE lor_topic_writer.control ADD CONSTRAINT control_format_check CHECK(format = 3)`;
  }
}

/** Admission adds a control column. Keep the prepared result type stable on
 * pools which already served format 2; retain the caller's row-lock choice. */
export async function readWriterControls(tx: postgres.TransactionSql, schema: string, forUpdate = false) {
  const rows = forUpdate
    ? await tx<{ control: postgres.Row }[]>`SELECT to_jsonb(c) AS control FROM ${tx.unsafe(schema + ".control")} c FOR UPDATE`
    : await tx<{ control: postgres.Row }[]>`SELECT to_jsonb(c) AS control FROM ${tx.unsafe(schema + ".control")} c`;
  return rows.map(row => row.control);
}
/** Version 4 is meaningful only while the database enforces the recorded
 * cardinalities. A successful SELECT on today's rows doesn't prove that. */
async function checkSubjectConstraints(tx: postgres.TransactionSql) {
  const [schema] = await tx`WITH installation AS (
      SELECT 'lor_topic_writer.control'::regclass AS control, 'lor_topic_writer.member'::regclass AS member,
             'lor_topic_writer.admission'::regclass AS admission, 'public.page'::regclass AS page
    ), required(relation, column_name, key_kind) AS (
      SELECT keys.* FROM installation, LATERAL (VALUES
        (control, 'singleton', 'p'), (control, 'format', NULL), (control, 'active', NULL),
        (control, 'admission_digest', NULL), (control, 'origin_database', NULL),
        (member, 'id', 'p'), (member, 'slug', 'u'), (admission, 'format', NULL), (admission, 'evidence', NULL),
        (page, 'id', 'p'), (page, 'slug', 'u'), (page, 'entity_id', 'u'), (page, 'intent_id', 'u')
      ) keys
    ) SELECT NOT EXISTS (
      SELECT 1 FROM required r LEFT JOIN pg_attribute a ON a.attrelid = r.relation
        AND a.attname = r.column_name AND NOT a.attisdropped
      WHERE a.attnum IS NULL OR (NOT a.attnotnull AND
        (r.relation <> 'public.page'::regclass OR r.column_name NOT IN ('entity_id', 'intent_id')))
        OR (key_kind IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM pg_constraint c JOIN pg_index i ON i.indexrelid = c.conindid
          WHERE c.conrelid = r.relation AND c.conkey = ARRAY[a.attnum] AND c.contype::text = key_kind
            AND NOT c.condeferrable AND c.convalidated AND i.indisvalid AND i.indisready AND i.indimmediate
        ))
    ) AND EXISTS (
      SELECT 1 FROM pg_constraint c WHERE c.conrelid = 'public.page'::regclass AND c.contype = 'c'
        AND c.convalidated AND pg_get_constraintdef(c.oid) = 'CHECK ((num_nonnulls(entity_id, intent_id) <= 1))'
    ) AND NOT EXISTS (
      SELECT 1 FROM (VALUES ('entity_id', 'public.entity'::regclass), ('intent_id', 'public.intent'::regclass)) AS link(col, target)
      WHERE NOT EXISTS (
        SELECT 1 FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = link.col AND NOT a.attisdropped
          JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attname = 'id' AND NOT b.attisdropped
        WHERE c.conrelid = 'public.page'::regclass AND c.confrelid = link.target
          AND c.contype = 'f' AND c.convalidated AND NOT c.condeferrable
          AND c.conkey = ARRAY[a.attnum] AND c.confkey = ARRAY[b.attnum]
          AND c.confdeltype = 'n' AND c.confupdtype = 'a'
          AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgconstraint = c.oid AND t.tgenabled <> 'O')
      )
    ) AS intact`;
  need(schema?.intact, "subject identity constraint missing or altered");
}

/** Caller holds topic lock before any page access. A missing evidence table is damage. */
export async function discoverTopicEvidence(tx: postgres.TransactionSql) {
  const controls = await readWriterControls(tx, "lor_topic_writer");
  need(controls.length === 1, "one topic control required");
  const control = controls[0]!;
  const checks = await tx`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conrelid = 'lor_topic_writer.control'::regclass AND contype = 'c' AND convalidated`;
  need(checks.some(c => c.definition === `CHECK ((format = ${control.format}))`), "strict SQL format constraint missing or altered");
  const rows = await tx<TopicMember[]>`SELECT id, slug FROM lor_topic_writer.member ORDER BY slug COLLATE "C", id`;
  const [trace] = await tx`SELECT to_regclass('lor_topic_writer.admission') IS NOT NULL AS present`;
  let admission: unknown;
  if (trace?.present) {
    const records = await tx`SELECT * FROM lor_topic_writer.admission`;
    need(records.length === 1 && records[0]!.singleton === true && records[0]!.format === (control.format === 4 ? 2 : 1), "missing admission singleton");
    // Publishing the next approval uses ON CONFLICT (singleton). A row
    // can still look intact after its required key has disappeared.
    const [key] = await tx`SELECT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_index i ON i.indexrelid = c.conindid
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = 'singleton'
      WHERE c.conrelid = 'lor_topic_writer.admission'::regclass
        AND c.contype = 'p' AND c.conkey = ARRAY[a.attnum] AND NOT c.condeferrable
        AND c.convalidated AND i.indisvalid AND i.indisready AND i.indimmediate
    ) AS present`;
    need(key?.present, "admission singleton key missing or altered");
    if (control.format === 4) {
      need(control.singleton === true && checks.some(c => c.definition === "CHECK (singleton)"),
        "subject control singleton differs");
      await checkSubjectConstraints(tx);
      const constraints = await tx`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conrelid = 'lor_topic_writer.admission'::regclass AND contype = 'c' AND convalidated`;
      need(["CHECK ((format = 2))", "CHECK (singleton)"].every(d => constraints.some(c => c.definition === d)),
        "subject admission constraint missing or altered");
    }
    admission = records[0]!.evidence;
  }
  const members = rows.map(({id,slug}) => ({id,slug}));
  const proof = validateTopicEvidence({ control: control as unknown as TopicEvidenceControl, members, admission });
  if (proof.format === 4 && control.active) await checkLiveLinks(tx, members, proof.links,
    proof.pending?.kind === "lor-subject-admission-1" ? proof.pending : null);
  return { control, ...proof };
}
/** Temporary gate until serving, author facade and backup support format 3. */
export async function refuseTopicExtension(tx: postgres.TransactionSql) {
  const [trace] = await tx`SELECT to_regclass('lor_topic_writer.control') IS NOT NULL AS control,
    to_regclass('lor_topic_writer.admission') IS NOT NULL AS admission`;
  const controls = trace?.control ? await tx`SELECT to_jsonb(c) AS row FROM lor_topic_writer.control c` : [];
  if (trace?.admission || controls.some(c => c.row.format !== 2 || Object.hasOwn(c.row, "admission_digest")))
    throw new Refused("installed-topic-admission-unavailable", "finish admission and install the matching serving, file helper and backup support before using this installation");
}
export interface TopicTransitionState { snapshot: Snapshot; receipts: unknown[]; sessions?: unknown[]; parent: string | null; admission?: PublisherAdmission }
/** The publisher supplies its existing ordinary edit validator, shared by offline callers. */
export function validateTopicTransition(before: TopicTransitionState, after: TopicTransitionState, installation: string,
  verifyOrdinary: (before: Snapshot, after: Snapshot) => void) {
  if (!after.admission) {
    need(equal(topicMembers(before.snapshot), topicMembers(after.snapshot)) &&
      equal(after.receipts.slice(0,before.receipts.length), before.receipts), "ordinary commit changed membership or receipts");
    verifyOrdinary(before.snapshot, after.snapshot); return;
  }
  const a = validateAdmission(after.admission);
  need(a.installation === installation && a.parent === after.parent && equal(a.priorMembers, topicMembers(before.snapshot)), "admission parent or inventory differs");
  const ids = new Set(a.additions.map(p => p.id));
  const retained = { pages: after.snapshot.pages.filter(p => !ids.has(p.id)), versions: after.snapshot.versions.filter(v => !ids.has(v.page_id)) };
  const added = { pages: after.snapshot.pages.filter(p => ids.has(p.id)), versions: after.snapshot.versions.filter(v => ids.has(v.page_id)) };
  need(equal(retained, before.snapshot) && equal(added, admissionText(a)) && equal(before.receipts, after.receipts) &&
    equal(before.sessions ?? [], after.sessions ?? []), "admission changed prior content, receipts, sessions or reviewed additions");
}
