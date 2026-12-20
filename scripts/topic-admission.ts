// Shared installed-topic wire contracts. No application config, startup, or authority from files.
import { isDeepStrictEqual as equal } from "node:util";
import { z } from "zod";
import type postgres from "postgres";
import { ArchivePage, ArchiveVersion, validateSnapshot, type Snapshot } from "./page-archive.js";
import { validDatedSlug, fingerprint as serializedFingerprint } from "./dated-contract.js";
import { validTopicSlug } from "./topic-contract.js";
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
export const TopicAdmissionEvidence = z.object({
  format: z.literal(1), installation: z.string().uuid(), baseline: oid, enrollmentPin: digest,
  initial: z.array(TopicMember).min(1), settled: z.array(TopicMember).min(1),
  records: z.array(z.object({ approval: TopicAdmission, child: oid.nullable() }).strict()),
  pending: TopicAdmission.nullable(),
}).strict();
export type TopicAdmissionEvidence = z.infer<typeof TopicAdmissionEvidence>;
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
export function validateAdmission(input: unknown): TopicAdmission {
  const a = TopicAdmission.parse(input), { pin, ...inputs } = a;
  validateSelection(a.additions); inventory(a.priorMembers);
  const s = validateSnapshot(a.snapshot);
  need(equal(s, a.snapshot) && equal(topicMembers(s), a.additions.map(({ id, slug }) => ({ id, slug }))) &&
    s.pages.every(p => !p.in_digest && !p.entity_id && !p.intent_id), "reviewed identities, history or authority differ");
  need(!a.additions.some(p => a.priorMembers.some(q => q.id === p.id || q.slug === p.slug)), "admission overlaps prior members");
  need(a.additionDigest === fingerprint(s) && a.priorInventoryDigest === fingerprint(a.priorMembers) &&
    equal(a.destinations, a.additions.map(p => ({ slug: p.slug, path: topicPath(a.prefix, p.slug), state: "absent" }))) &&
    pin === fingerprint(inputs), "admission digest or confirmation pin differs");
  return a;
}
export function makeAdmission(input: Omit<TopicAdmission, "pin">) { return validateAdmission({ ...input, pin: fingerprint(input) }); }
export interface TopicEvidenceControl { format: number; marker: string; baseline: string | null; enrollment_pin?: string; admission_digest?: string | null; prefix?: string }
/** SQL versions are independent of marker/file versions. Also used by offline recovery. */
interface TopicEvidenceInput { control: TopicEvidenceControl; members: TopicMember[]; admission?: unknown; group?: "topic" | "dated";
  marker?: { format: number; id: string; baseline: string | null; prefix?: string }; fileState?: { format: number; prefix?: string }; recoveryFormat?: string | number }
type TopicEvidence = { format: 2 | 3; settled: TopicMember[]; pending: TopicAdmission | null; evidence: TopicAdmissionEvidence | undefined };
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
      (recoveryFormat === undefined || [1,"lor-page-backup-1","lor-page-backup-2"].includes(recoveryFormat)),"dated storage formats differ");
    return {format:1,settled:members,pending:null,evidence:undefined};
  }
  if (c.format === 2) {
    need(input.admission === undefined && c.admission_digest === undefined && members.every(p => validTopicSlug(p.slug)) &&
      (recoveryFormat === undefined || recoveryFormat === "lor-page-backup-1"), "legacy topic evidence differs");
    return { format: 2 as const, settled: members, pending: null, evidence: undefined };
  }
  need(c.format === 3 && c.baseline && c.enrollment_pin && c.admission_digest, "unsupported topic control format or missing digest");
  const e = TopicAdmissionEvidence.parse(input.admission);
  need(e.installation === c.marker && e.baseline === c.baseline && e.enrollmentPin === c.enrollment_pin &&
    fingerprint(e) === c.admission_digest && (recoveryFormat === undefined || recoveryFormat === "lor-page-backup-2"), "admission authority differs from control");
  need(e.records.length || e.pending,"format 3 requires an admission or cancellation record");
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
  return { format: 3 as const, settled, pending: e.pending, evidence: e };
}
/** Admission adds a control column. Keep the prepared result type stable on
 * pools which already served format 2; retain the caller's row-lock choice. */
export async function readWriterControls(tx: postgres.TransactionSql, schema: string, forUpdate = false) {
  const rows = forUpdate
    ? await tx<{ control: postgres.Row }[]>`SELECT to_jsonb(c) AS control FROM ${tx.unsafe(schema + ".control")} c FOR UPDATE`
    : await tx<{ control: postgres.Row }[]>`SELECT to_jsonb(c) AS control FROM ${tx.unsafe(schema + ".control")} c`;
  return rows.map(row => row.control);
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
    need(records.length === 1 && records[0]!.singleton === true && records[0]!.format === 1, "missing admission singleton");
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
    admission = records[0]!.evidence;
  }
  return { control, ...validateTopicEvidence({ control: control as unknown as TopicEvidenceControl, members: rows.map(({id,slug}) => ({id,slug})), admission }) };
}
/** Temporary gate until serving, author facade and backup support format 3. */
export async function refuseTopicExtension(tx: postgres.TransactionSql) {
  const [trace] = await tx`SELECT to_regclass('lor_topic_writer.control') IS NOT NULL AS control,
    to_regclass('lor_topic_writer.admission') IS NOT NULL AS admission`;
  const controls = trace?.control ? await tx`SELECT to_jsonb(c) AS row FROM lor_topic_writer.control c` : [];
  if (trace?.admission || controls.some(c => c.row.format !== 2 || Object.hasOwn(c.row, "admission_digest")))
    throw new Refused("installed-topic-admission-unavailable", "finish admission and install the matching serving, file helper and backup support before using this installation");
}
export interface TopicTransitionState { snapshot: Snapshot; receipts: unknown[]; sessions?: unknown[]; parent: string | null; admission?: TopicAdmission }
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
  need(equal(retained, before.snapshot) && equal(added, a.snapshot) && equal(before.receipts, after.receipts) &&
    equal(before.sessions ?? [], after.sessions ?? []), "admission changed prior content, receipts, sessions or reviewed additions");
}
