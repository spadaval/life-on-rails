// Operator API only. No application registration, env-file read, migrations or service switch.
import { PageWriter, markDatedRepository, type CoreOptions, type Member, type TrialOptions } from "./page-writer-core.js";
import type { DatedFiles } from "./dated-contract.js";
export { DATED_REF, DATED_CONFIRMATION, validDatedSlug } from "./dated-contract.js";
export type { DatedFiles, FileContext, FileSession } from "./dated-contract.js";
export { markDatedRepository as prepareDatedRepository };
export interface DatedOptions extends Omit<TrialOptions, "boundary"> { prefix: string; files: DatedFiles; boundary?: CoreOptions["boundary"] }
const core = (opts: DatedOptions): CoreOptions => {
  const { prefix, files, ...base } = opts;
  return { ...base, dated: { prefix, files } };
};
export const DatedWriter = {
  removeGuards: (opts: DatedOptions, confirmation: string) => PageWriter.removeGuards(core(opts), confirmation),
  restoreGuards: (opts: DatedOptions, confirmation: string) => PageWriter.restoreGuards(core(opts), confirmation),
  inspect: (opts: DatedOptions) => PageWriter.inspect(core(opts)),
  activate: (opts: DatedOptions, members: Member[], pin: string, confirmation: string) => {
    const config = core(opts); config.dated = { ...config.dated!, enrollmentPin: pin, confirmation };
    return PageWriter.enroll(config, members);
  },
  open: (opts: DatedOptions) => PageWriter.open(core(opts)),
  rebuild: (opts: DatedOptions, baseline: string, confirmation: string, resolution?: { observed: string; confirmation: string }) => {
    const config = core(opts); config.dated = { ...config.dated!, confirmation, rebuildResolution: resolution };
    return PageWriter.rebuild(config, baseline);
  },
};
export type DatedWriter = PageWriter;
// Deliberately no defaults for database, vault, prefix, adapter, inventory or confirmation.
