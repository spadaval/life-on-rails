// The review records the original link. Only SQL records which subject it belongs to now.
import { isDeepStrictEqual as equal } from "node:util";
import type postgres from "postgres";
import { z } from "zod";
import { Refused } from "../src/server/errors.js";
import { ArchivePage, type Snapshot, validateSnapshot } from "./page-archive.js";
import type { SubjectAdmission, SubjectEvidence, TopicMember } from "./topic-admission.js";

const id = ArchivePage.shape.id;
const creation = z.iso.datetime({ precision: 6 }).refine(value => !value.startsWith("0000-"));
const entity = z.strictObject({ table: z.literal("entity"), id, kind: z.enum(["person", "org"]), createdAt: creation });
const project = z.strictObject({ table: z.literal("intent"), id, kind: z.literal("project"), createdAt: creation });
export const Subject = z.discriminatedUnion("table", [entity, project]);
export type Subject = z.infer<typeof Subject>;
export const SubjectSelection = z.strictObject({
  id, slug: z.string(), purpose: z.literal("subject-note"), subject: Subject, label: ArchivePage.shape.title,
});
export type SubjectSelection = z.infer<typeof SubjectSelection>;
const change = {
  installation: z.string().uuid(), approvalPin: z.string().regex(/^[a-f0-9]{64}$/),
  revision: z.number().int().positive(), pageId: id, admissionCount: z.number().int().positive(),
};
export const SubjectTransition = z.discriminatedUnion("kind", [
  z.strictObject({ ...change, kind: z.literal("transfer"), from: entity, to: entity }),
  z.strictObject({ ...change, kind: z.literal("merge-detach"), from: entity, to: z.null(),
    keptSubject: entity, keptPage: z.strictObject({ id, slug: ArchivePage.shape.slug.min(1) }) }),
  z.strictObject({ ...change, kind: z.literal("project-delete"), from: project, to: z.null() }),
]);
export type SubjectTransition = z.infer<typeof SubjectTransition>;
export interface SubjectLink extends TopicMember { approvalPin: string; current: Subject | null }
export type SubjectMap = ReadonlyMap<string, SubjectLink>;
const key = (s: Subject) => s.table + "/" + s.id;
const incarnation = (s: Subject) => key(s) + "/" + s.createdAt;
function need(ok: unknown): asserts ok {
  if (!ok) throw new Refused("topic-evidence-invalid", "subject identity or link history differs");
}

export function reviewedLinks(approval: SubjectAdmission): SubjectMap {
  return new Map(approval.additions.map(({ id, slug, subject }) =>
    [id, { id, slug, approvalPin: approval.pin, current: subject }]));
}

/** Replay admissions and changes in their original order. Never borrow today's names or require
 * deleted rows to exist. A reservation is verified but does not yet own a link. */
export function subjectLinks(e: SubjectEvidence): SubjectMap {
  const links = new Map<string, SubjectLink>();
  const occupied = new Map<string, string>();
  const removed = new Set<string>();
  // A retained page can be an ordinary SQL sibling or a subject member.
  // A page already enrolled for text alone cannot have held a contact.
  const members = new Set(e.initial.map(p => p.id));
  const slugs = new Set(e.initial.map(p => p.slug));
  let revision = 0;
  function attach(link: SubjectLink) {
    const target = link.current;
    if (target) {
      need(!removed.has(incarnation(target)) && !occupied.has(key(target)));
      occupied.set(key(target), link.id);
    }
    links.set(link.id, link);
  }
  function applyChanges(admissionCount: number) {
    while (e.transitions[revision]?.admissionCount === admissionCount) {
      const t = e.transitions[revision++]!;
      const link = links.get(t.pageId);
      need(link && t.revision === revision && t.installation === e.installation &&
        link.approvalPin === t.approvalPin && equal(link.current, t.from));
      removed.add(incarnation(t.from));
      occupied.delete(key(t.from));
      if (t.kind !== "project-delete") {
        const kept = t.kind === "transfer" ? t.to : t.keptSubject;
        need(kept.kind === t.from.kind && kept.id !== t.from.id && !removed.has(incarnation(kept)));
        if (t.kind === "merge-detach") {
          const other = links.get(t.keptPage.id);
          if (other) {
            need(other.id !== link.id && other.slug === t.keptPage.slug && equal(other.current, kept));
          } else {
            need(!members.has(t.keptPage.id) && !slugs.has(t.keptPage.slug));
          }
          need(!occupied.has(key(kept)) || occupied.get(key(kept)) === t.keptPage.id);
        }
      }
      attach({ ...link, current: t.to });
    }
  }
  function review(approval: SubjectAdmission, settled: boolean) {
    need(approval.originDatabase === e.originDatabase && approval.subjectRevision === revision);
    for (const link of reviewedLinks(approval).values()) {
      need(!links.has(link.id) && link.current && !occupied.has(key(link.current)) &&
        !removed.has(incarnation(link.current)));
      if (settled) attach(link);
    }
  }
  // Unbound approvals carry no link revision. Each change records how many
  // admissions (including cancellations) had settled when it happened.
  for (const [i, { approval, child }] of e.records.entries()) {
    if (approval.kind === "lor-subject-admission-1") review(approval, child !== null);
    if (child) for (const page of approval.additions) {
      members.add(page.id);
      slugs.add(page.slug);
    }
    applyChanges(i + 1);
  }
  need(revision === e.transitions.length);
  if (e.pending?.kind === "lor-subject-admission-1") review(e.pending, false);
  return links;
}

type Bound = TopicMember & { entity_id: string | null; intent_id: string | null; in_digest: boolean };
function checkPages(pages: Bound[], links: SubjectMap) {
  const missing = new Set(links.keys());
  for (const p of pages) {
    const link = links.get(p.id);
    if (link) need(missing.delete(p.id) && p.slug === link.slug && p.id === link.id);
    const s = link?.current;
    need(!p.in_digest && p.entity_id === (s?.table === "entity" ? s.id : null) &&
      p.intent_id === (s?.table === "intent" ? s.id : null));
  }
  need(!missing.size);
}

/** Validate the *linked* input first. validateSnapshot copies and canonicalizes
 * pages and versions, so neither a caller nor an approval is modified. */
export function subjectTextSnapshot(input: Snapshot, links: SubjectMap): Snapshot {
  const text = validateSnapshot(input);
  checkPages(text.pages, links);
  for (const p of text.pages) if (links.has(p.id)) p.entity_id = p.intent_id = null;
  return text;
}

type Row = { id: string; kind: string; label: string; created: string };
export async function lookupSubjects(tx: postgres.TransactionSql, targets: Pick<Subject, "id" | "table">[], lock = false) {
  const found = new Map<string, { subject: Subject; label: string }>();
  // Return stable text for the label's kind. A restore recreates the enum
  // with a different type OID even when its name and values are identical.
  // A JS Date would drop the last three decimal places of the incarnation.
  for (const table of ["entity", "intent"] as const) {
    const ids = targets.filter(s => s.table === table).map(s => s.id);
    if (!ids.length) continue;
    const rows = await tx<Row[]>`SELECT id, ${tx(table === "entity" ? "kind" : "type")}::text AS kind,
      ${tx(table === "entity" ? "name" : "title")} AS label,
      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created
      FROM ${tx("public." + table)} WHERE id IN ${tx(ids)}
      ORDER BY id ${lock ? tx`FOR UPDATE` : tx``}`;
    for (const row of rows) {
      const subject = Subject.parse({ table, id: row.id, kind: row.kind, createdAt: row.created });
      found.set(key(subject), { subject, label: row.label });
    }
  }
  return found;
}

export async function checkReviewedSubjects(tx: postgres.TransactionSql, additions: SubjectSelection[]) {
  const rows = await lookupSubjects(tx, additions.map(p => p.subject), true);
  for (const { subject, label } of additions) need(equal(rows.get(key(subject)), { subject, label }));
}

export async function checkLiveLinks(tx: postgres.TransactionSql, members: TopicMember[], links: SubjectMap,
  pending: SubjectAdmission | null) {
  const all = pending ? new Map([...links, ...reviewedLinks(pending)]) : links;
  const active = [...all.values()].flatMap(p => p.current ? [p.current] : []);
  const rows = await lookupSubjects(tx, active);
  for (const s of active) need(equal(rows.get(key(s))?.subject, s));
  const pages = await tx<Bound[]>`SELECT id, slug, in_digest, entity_id, intent_id FROM public.page
    WHERE id IN ${tx(members.map(p => p.id))} OR slug IN ${tx(members.map(p => p.slug))}
    ORDER BY slug COLLATE "C", id`;
  need(equal(pages.map(({ id, slug }) => ({ id, slug })), members));
  checkPages(pages, all);
}
