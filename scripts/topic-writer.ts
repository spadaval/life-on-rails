// Stable topic rehearsal interface over the shared Git-first publisher.
import type postgres from "postgres";
import type { UpdatePageInput, UpdateResult } from "../src/server/memory/pages.js";
import { PageWriter, type CoreOptions, type TrialOptions, type Member } from "./page-writer-core.js";
export { TOPIC_REF, createTrialRepository } from "./page-writer-core.js";
export type { TrialOptions, Member } from "./page-writer-core.js";
function core(opts: TrialOptions): CoreOptions {
  return { ...opts, boundary: async (point, tx) => {
    if (point !== "after-files" && point !== "after-journal" && point !== "after-control" && point !== "before-control-commit" && point !== "before-reservation" && point !== "after-reservation") await opts.boundary?.(point, tx);
  } };
}
export class TopicWriter {
  private constructor(private writer: PageWriter) {}
  static async enroll(opts: TrialOptions, expected: Member[]): Promise<TopicWriter> {
    return new TopicWriter(await PageWriter.enroll(core(opts), expected));
  }
  static async open(opts: TrialOptions): Promise<TopicWriter> {
    return new TopicWriter(await PageWriter.open(core(opts)));
  }
  static async rebuild(opts: TrialOptions, baseline: string): Promise<TopicWriter> {
    return new TopicWriter(await PageWriter.rebuild(core(opts), baseline));
  }
  read<T>(read: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> { return this.writer.read(read); }
  ensureFresh(): Promise<void> { return this.writer.ensureFresh(); }
  status() { return this.writer.status(); }
  update(input: UpdatePageInput, operationId?: string): Promise<UpdateResult> { return this.writer.update(input, operationId); }
  reverse(): Promise<void> { return this.writer.reverse(); }
  teardown(): Promise<void> { return this.writer.teardown(); }
  close(): Promise<void> { return this.writer.close(); }
}
