import { Refused } from "../errors.js";

/** Translate only known page guards. Unrelated SQL and application errors keep their identity. */
export function throwPageWriteError(err: unknown): never {
  if (err instanceof Error && "code" in err) {
    if (err.code === "42P01" && "where" in err && typeof err.where === "string") {
      const missing = /^relation "(lor_topic_writer|lor_dated_writer)\.(control|member)" does not exist$/.exec(err.message);
      // SQLSTATE alone could mean a broken application query. Require the same
      // installed guard's PostgreSQL context, never infer ownership from settings.
      if (missing && new RegExp(`^PL/pgSQL function ${missing[1]}\\.guard\\(\\) line \\d+ at (?:IF|assignment)$`).test(err.where)) {
        const group = missing[1] === "lor_topic_writer" ? "topic" : "journal";
        throw new Refused("page-guard-damaged",
          `The ${group} page guard is missing installation metadata and blocked this save, even for unrelated notes. ` +
          "Your edit was not saved. Keep this draft open and copy the text somewhere safe. " +
          "Ask the operator to restore a complete matching backup on a separate copy and verify it before retrying.");
      }
    }
    if (err.code === "55000" &&
        ["enrolled topic requires the Git writer", "enrolled page requires the Git writer"].includes(err.message)) {
      throw new Refused("topic-writer-unavailable", "this page requires its configured Git writer; keep the draft and reconnect");
    }
  }
  throw err;
}
