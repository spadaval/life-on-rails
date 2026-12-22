import { describe, expect, it } from "vitest";
import {
  admissionDigest, admissionText, makeSubjectAdmission, validateAdmission, validateTopicEvidence,
  validateTopicTransition, topicOmissions, subjectTextSnapshot, type SubjectEvidence, type SubjectTransition,
} from "../scripts/topic-admission.js";
import { reviewedLinks, subjectLinks, type Subject } from "../scripts/subject-links.js";
import { verifyTopicHistory } from "../scripts/page-writer-core.js";
import type { Snapshot } from "../scripts/page-archive.js";

const uuid = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const installation = uuid(1), parent = "1".repeat(40), child = "2".repeat(40), prefix = "Wiki";
const createdAt = "2026-01-02T03:04:05.987654Z", originDatabase = "3".repeat(64);
const person = (i: number) => ({ table: "entity" as const, id: uuid(i), kind: "person" as const, createdAt });
function note(n: number, slug: string, s?: Subject): Snapshot {
  const body = "雪\r\n", id = uuid(n);
  return {
    pages: [{ id, slug, title: slug, body, head_version: 4, created_at: createdAt, updated_at: createdAt,
      entity_id: s?.table === "entity" ? s.id : null, intent_id: s?.table === "intent" ? s.id : null, in_digest: false }],
    versions: [1, 4].map(version => ({ page_id: id, version, body: version === 4 ? body : "earlier", title: slug,
      created_at: createdAt, source_ref: "fiction", via: "agent", note: "" })),
  };
}
const before = note(10, "topics/maps"), initial = [{ id: uuid(10), slug: "topics/maps" }];
const linked = { id: uuid(11), slug: "people/pilot" }, original = person(21), successor = person(22);
const snapshot = note(11, linked.slug, original);
const inputs = { kind: "lor-subject-admission-1" as const, installation, operationId: "pilot", parent, prefix,
  originDatabase, subjectRevision: 0, additions: [{ ...linked, purpose: "subject-note" as const, subject: original, label: "Pilot" }],
  snapshot, additionDigest: admissionDigest(snapshot), priorMembers: initial, priorInventoryDigest: admissionDigest(initial),
  destinations: [{ slug: linked.slug, path: "Wiki/authored/people/pilot.md", state: "absent" as const }] };
const approval = makeSubjectAdmission(inputs);
const first = { approvalPin: approval.pin, installation, admissionCount: 1, revision: 1, pageId: linked.id, kind: "transfer" as const, from: original, to: successor };
const collision = { ...first, kind: "merge-detach" as const, revision: 2, from: successor, to: null,
  keptSubject: person(23), keptPage: { id: uuid(24), slug: "people/kept" } };
function evidence(...transitions: SubjectTransition[]): SubjectEvidence {
  return { format: 2, installation, originDatabase, baseline: parent, enrollmentPin: "4".repeat(64), initial,
    settled: [linked, ...initial], records: [{ approval, child }], pending: null, transitions };
}
function verify(e: SubjectEvidence) {
  return validateTopicEvidence({ members: e.settled, admission: e, recoveryFormat: "lor-page-backup-3",
    marker: { id: installation, format: 2, baseline: parent, prefix }, fileState: { format: 2, prefix },
    control: { marker: installation, baseline: parent, enrollment_pin: e.enrollmentPin, origin_database: originDatabase,
      admission_digest: admissionDigest(e), format: 4, prefix } });
}
describe("immutable review, Git text, current SQL link", () => {
  it("validates before copying and never changes the input or its versions", () => {
    const old = structuredClone(approval), expected = note(11, linked.slug);
    const text = subjectTextSnapshot(approval.snapshot, reviewedLinks(approval));
    expect(text).toEqual(expected);
    text.pages[0]!.body = text.versions[0]!.body = "changed later";
    expect(approval).toEqual(old);
    expect(admissionText(approval)).toEqual(expected);
    const links = verify(evidence(first)).links;
    expect(subjectTextSnapshot(note(11, linked.slug, successor), links)).toEqual(expected);
    expect(() => subjectTextSnapshot(snapshot, links)).toThrow();
    expect(() => subjectTextSnapshot(note(11, linked.slug), links)).toThrow();
    expect(() => subjectTextSnapshot(note(11, "people/other", successor), links)).toThrow();
    expect(() => subjectTextSnapshot(note(12, linked.slug, successor), links)).toThrow();
    expect(() => subjectTextSnapshot(before, links)).toThrow();
    const detached = verify(evidence(first, collision)).links;
    expect(subjectTextSnapshot(expected, detached)).toEqual(expected);
    expect(() => subjectTextSnapshot(snapshot, detached)).toThrow();
    expect(approval).toEqual(old);
  });
  it("checks the marked delta against reviewed bytes and requires null bindings in Git", () => {
    const apply = (s: Snapshot) => validateTopicTransition({ snapshot: before, receipts: [], parent: null },
      { snapshot: { pages: [...s.pages, ...before.pages], versions: [...before.versions, ...s.versions] },
        parent, admission: approval, receipts: [] }, installation, verifyTopicHistory);
    apply(admissionText(approval));
    expect(() => apply(approval.snapshot)).toThrow();
    const forged = admissionText(approval);
    forged.versions[0]!.source_ref = "other";
    expect(() => apply(forged)).toThrow();
  });
  it("refuses changed identities, eligibility, precision and approval fields", () => {
    for (const p of [person(99), { ...original, createdAt: createdAt.replace("987654", "987") },
      { ...original, createdAt: "2026-02-30T03:04:05.987654Z" }]) {
      expect(() => makeSubjectAdmission({ ...inputs, additions: [{ ...inputs.additions[0]!, subject: p }] })).toThrow();
    }
    expect(() => validateAdmission({ ...approval, subjectRevision: 1 })).toThrow();
    expect(() => validateAdmission({ ...approval, originDatabase: "a".repeat(64) })).toThrow();
    expect(() => verify({ ...evidence(), originDatabase: "b".repeat(64) })).toThrow();
    expect(() => verify({ ...evidence(), records: [], settled: initial })).toThrow();
  });
  it("counts cancellations and rejects changes on the wrong side of a linked approval", () => {
    const cancelled = makeSubjectAdmission({ ...inputs, operationId: "cancelled" });
    const two = evidence({ ...first, admissionCount: 2 });
    two.records.unshift({ approval: cancelled, child: null });
    expect(verify(two).links.get(linked.id)?.current).toEqual(successor);
    expect(() => verify({ ...two, transitions: [first] })).toThrow();
    // Even an otherwise valid transfer cannot move past a later linked
    // review. That review pins the exact number of preceding link changes.
    const other = note(13, "people/dock", person(25));
    const after = makeSubjectAdmission({ ...inputs, operationId: "reviewed-after", subjectRevision: 1,
      snapshot: other, additionDigest: admissionDigest(other), priorMembers: two.settled,
      priorInventoryDigest: admissionDigest(two.settled),
      additions: [{ ...inputs.additions[0]!, id: uuid(13), slug: "people/dock", subject: person(25), label: "Dock" }],
      destinations: [{ slug: "people/dock", path: "Wiki/authored/people/dock.md", state: "absent" }] });
    two.records.push({ approval: after, child: null });
    expect(verify(two).links.size).toBe(1);
    expect(() => verify({ ...two, transitions: [{ ...first, admissionCount: 3 }] })).toThrow();
  });
  it("rejects forks, gaps, kind changes, cycles, foreign approvals and changes to detached or pending pages", () => {
    for (const changes of [
      [{ ...first, admissionCount: 0 }], [{ ...first, admissionCount: 2 }],
      [first, first], [collision], [{ ...first, installation: uuid(30) }],
      [{ ...first, pageId: initial[0]!.id }], [{ ...first, approvalPin: "c".repeat(64) }],
      [{ ...first, to: original }], [{ ...first, to: { ...successor, kind: "org" as const } }],
      [{ ...first, from: { ...original, createdAt: createdAt.replace("654", "655") } }],
      [first, { ...first, from: successor, to: original, revision: 2 }],
      [first, { ...collision, keptPage: initial[0]! }],
      [first, { ...collision, keptPage: { ...collision.keptPage, id: initial[0]!.id } }],
      [first, { ...collision, keptPage: { ...collision.keptPage, slug: initial[0]!.slug } }],
      [first, { ...collision, keptPage: { ...collision.keptPage, slug: linked.slug } }],
      [first, { ...collision, keptPage: linked }], [first, { ...collision, keptSubject: original }],
      [first, collision, { ...first, from: successor, revision: 3 }],
    ]) expect(() => verify(evidence(...changes))).toThrow();
    expect(() => verify({ ...evidence(first), records: [{ approval, child: null }], settled: initial })).toThrow();
    expect(() => subjectLinks({ ...evidence(first), records: [], pending: approval })).toThrow();
  });
});
it("withholds renamed members by ID and damaged membership by possible scope", () => {
  const row = note(22, "people/lighthouse", person(3)).pages[0]!;
  const claimed = [{ id: row.id, slug: "people/pilot" }];
  const complete = topicOmissions(claimed, "complete");
  claimed.length = 0;
  expect(complete("generated/displaced", row)).toBe(true);
  expect(complete("people/pilot", { ...row, id: uuid(23) })).toBe(true);
  expect(complete("people/other", { ...row, id: uuid(23) })).toBe(false);
  const unknown = topicOmissions([], "subject-possible");
  expect(unknown(row.slug, row)).toBe(true);
  expect(unknown(row.slug, { ...row, in_digest: true })).toBe(false);
  expect(unknown("inbox")).toBe(false);
  expect(unknown("days/2026-01-01")).toBe(false);
  expect(unknown("generated/report")).toBe(false);
  expect(unknown("projects/maybe")).toBe(true);
  expect(topicOmissions([], "unbound-possible")(row.slug, row)).toBe(false);
  expect(topicOmissions([], "original-only")("topics/unknown")).toBe(true);
  expect(topicOmissions([], "original-only")("projects/maybe")).toBe(false);
});
