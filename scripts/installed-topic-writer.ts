// Explicit installed operator API. Never reads the application env or registers a serving writer.
import { PageWriter, markDatedRepository, type CoreOptions, type Member } from "./page-writer-core.js";
import { createDatedFiles, datedFileStatus, captureDatedVault, type VaultOptions } from "./dated-files.js";
import { fileDigest } from "./dated-contract.js";
import { TOPIC_CONFIRMATION } from "./topic-contract.js";
import { Refused } from "../src/server/errors.js";
import type { AdmissionSelection, PublisherAdmission, SubjectSelection } from "./topic-admission.js";
export { TOPIC_CONFIRMATION, topicDatabase, topicExclusion, verifyTopicProtection } from "./topic-contract.js";
export { validateTopicEvidence, discoverTopicEvidence, validateTopicTransition, topicPath, validAdditionSlug, possibleTopicMember, ADMISSION_CONFIRMATION, SUBJECT_CONFIRMATION } from "./topic-admission.js";
export type { TopicAdmission, TopicAdmissionEvidence, AdmissionSelection, SubjectAdmission, SubjectSelection, PublisherAdmission } from "./topic-admission.js";
export { FILE_RESOLUTION } from "./dated-files.js";
export type { Member } from "./page-writer-core.js";
export interface TopicOptions { databaseUrl: string; repository: string; prefix: string; boundary?: CoreOptions["boundary"]; fileBoundary?: (point: string) => Promise<void> }
export interface TopicReview { installation: string; slug: string; base: number; digest: string; body: string }
export const createTopicFiles = (options: VaultOptions, boundary?: (point: string) => Promise<void>) => createDatedFiles({ ...options, group: "topic" }, boundary);
export const captureTopicVault = (options: VaultOptions) => captureDatedVault({ ...options, group: "topic" });
export const topicCoreOptions = (options: TopicOptions): CoreOptions => ({ databaseUrl: options.databaseUrl, repository: options.repository,
  boundary: options.boundary, topic: { prefix: options.prefix, files: createTopicFiles(options, options.fileBoundary) } });
// Git and the working files can both be ahead of SQL after an interrupted save.
// Observe all three under the publisher lock before an author can use a base.
const filesStatus = (options: TopicOptions) => PageWriter.observe(topicCoreOptions(options), async verified => {
  const status = await datedFileStatus({ ...options, group: "topic", expanded: verified.format >= 3 });
  const { state } = status;
  const settled = verified.active && !verified.enrolling && verified.projected === verified.revision &&
    status.revision === verified.revision && state?.revision === verified.revision && !state.pending &&
    status.notes.every(n => state.synced[n.slug] === fileDigest(n.published));
  return { ...status, installation: verified.installation, active: verified.active, enrolling: verified.enrolling, settled };
});

export const InstalledTopicWriter = {
  prepare: (options: TopicOptions, confirmation: string) => markDatedRepository(options.repository, options.prefix, confirmation, options.databaseUrl),
  inspect: (options: TopicOptions) => PageWriter.inspect(topicCoreOptions(options)),
  activate: (options: TopicOptions, members: Member[], pin: string, confirmation: string) => {
    const core = topicCoreOptions(options); core.topic = { ...core.topic!, enrollmentPin: pin, confirmation }; return PageWriter.enroll(core, members);
  },
  inspectAdmission: (options: TopicOptions, selection: AdmissionSelection[], operationId: string) => PageWriter.inspectAdmission(topicCoreOptions(options), selection, operationId),
  inspectSubjectAdmission: (options: TopicOptions, selection: SubjectSelection[], operationId: string) => PageWriter.inspectSubjectAdmission(topicCoreOptions(options), selection, operationId),
  approveAdmission: (options: TopicOptions, approval: PublisherAdmission, confirmation: string) => PageWriter.approveAdmission(topicCoreOptions(options), approval, confirmation),
  admissionStatus: (options: TopicOptions) => PageWriter.admissionStatus(topicCoreOptions(options)),
  resumeAdmission: (options: TopicOptions, approval: PublisherAdmission) => PageWriter.resumeAdmission(topicCoreOptions(options), approval),
  cancelAdmission: (options: TopicOptions, approval: PublisherAdmission) => PageWriter.cancelAdmission(topicCoreOptions(options), approval),
  admissionFilesStatus: (options: TopicOptions, approval: PublisherAdmission) => PageWriter.admissionFiles(topicCoreOptions(options),approval,() => datedFileStatus({...options,group:"topic",expanded:true})),
  resolveAdmissionFiles: (options: TopicOptions, approval: PublisherAdmission, observed: string, confirmation: string) => PageWriter.admissionFiles(topicCoreOptions(options),approval,() => createTopicFiles({...options,expanded:true}).resolve(observed,confirmation)),
  open: (options: TopicOptions) => PageWriter.open(topicCoreOptions(options)),
  rebuild: (options: TopicOptions, baseline: string, confirmation: string, restore?: { databaseUrl: string; repository: string }) => {
    const core = topicCoreOptions(options); core.topic = { ...core.topic!, confirmation, restore }; return PageWriter.rebuild(core, baseline);
  },
  restoreGuards: (options: TopicOptions, confirmation: string) => PageWriter.restoreGuards(topicCoreOptions(options), confirmation),
  removeGuards: (options: TopicOptions, confirmation: string) => PageWriter.removeGuards(topicCoreOptions(options), confirmation),
  filesStatus,
  resolveFiles: (options: TopicOptions, installation: string, observed: string, confirmation: string) => PageWriter.observe(topicCoreOptions(options), async verified => {
    if (!verified.active || verified.installation !== installation) throw new Refused("file-unverified", "active reviewed installation required");
    await createTopicFiles({...options,expanded:verified.format >= 3}).resolve(observed, confirmation);
  }),
  reviewFile: async (options: TopicOptions, slug: string): Promise<TopicReview> => {
    const status = await filesStatus(options);
    const note = status.notes.find(n => n.slug === slug);
    if (!status.settled || !note || note.draft === null || note.digest === null) {
      throw new Refused("file-unverified", "finish publication and resolve pending files before reviewing an enrolled draft");
    }
    return { installation: status.installation, slug, base: note.version, digest: note.digest, body: note.draft };
  },
  async importReviewed(options: TopicOptions, review: TopicReview, operationId: string) {
    // Recheck the installed identity on the opened handle, then mutate under the same writer lock.
    const writer = await PageWriter.open(topicCoreOptions(options));
    try { return await writer.importReviewed(review, operationId); } finally { await writer.close(); }
  },
};
export type InstalledTopicWriter = PageWriter;
