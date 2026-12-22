// Low-level operator interface, deliberately without app env loading or repository/database defaults.
import path from "node:path";
import { readFile } from "node:fs/promises";
import { InstalledTopicWriter as Topic, type TopicOptions, type TopicReview } from "./installed-topic-writer.js";
import { localDatabase } from "./page-archive.js";
import { WriterOperation } from "./page-writer-core.js";
const commands: Record<string, string[]> = {
  mark: ["confirmation"], inspect: [], activate: ["inventory", "pin", "confirmation"], status: [], reconcile: [], reverse: [],
  update: ["request", "operation-id"], edit: ["slug", "version", "session"], release: ["slug", "session"],
  "review-file": ["slug"], "import-reviewed": ["review", "operation-id"], "files-status": [],
  "resolve-files": ["installation", "observed", "confirmation"], rebuild: ["baseline", "confirmation"],
  "inspect-admission": ["selection", "operation-id"], "inspect-subject-admission": ["selection", "operation-id"],
  "approve-admission": ["approval", "confirmation"],
  "admission-status": [], "resume-admission": ["approval"], "cancel-admission": ["approval"],
  "admission-files-status": ["approval"], "resolve-admission-files": ["approval","observed","confirmation"],
  "restore-guards": ["confirmation"], "remove-guards": ["confirmation"],
};
export async function topicPages(argv: string[]) {
  const [command = "", ...args] = argv, required = commands[command];
  if (!required || !Object.hasOwn(commands, command)) throw Error("unknown topic operator command");
  const fields = ["database-url", "repository", "prefix", ...required], flags = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]!, value = args[i + 1];
    if (!key.startsWith("--") || !fields.includes(key.slice(2)) || !value || value.startsWith("--") || flags.has(key.slice(2))) throw Error("use each explicit --name value once");
    flags.set(key.slice(2), value);
  }
  const get = (key: string) => { const value = flags.get(key); if (value === undefined) throw Error(`--${key} required`); return value; };
  fields.forEach(get);
  const options: TopicOptions = { databaseUrl: get("database-url"), repository: get("repository"), prefix: get("prefix") };
  localDatabase(options.databaseUrl);
  for (const key of ["session", "operation-id"]) if (required.includes(key)) WriterOperation.parse(get(key));
  const json = async (key: string) => JSON.parse(await readFile(get(key), "utf8"));
  if (command === "inspect-admission") return Topic.inspectAdmission(options,await json("selection"),get("operation-id"));
  if (command === "inspect-subject-admission") return Topic.inspectSubjectAdmission(options,await json("selection"),get("operation-id"));
  if (command === "approve-admission") return Topic.approveAdmission(options,await json("approval"),get("confirmation"));
  if (command === "admission-status") return Topic.admissionStatus(options);
  if (command === "resume-admission") return Topic.resumeAdmission(options,await json("approval"));
  if (command === "cancel-admission") return Topic.cancelAdmission(options,await json("approval"));
  if (command === "admission-files-status") return Topic.admissionFilesStatus(options,await json("approval"));
  if (command === "resolve-admission-files") return Topic.resolveAdmissionFiles(options,await json("approval"),get("observed"),get("confirmation"));
  if (command === "mark") return Topic.prepare(options, get("confirmation"));
  if (command === "inspect") return Topic.inspect(options);
  if (command === "files-status") return Topic.filesStatus(options);
  if (command === "resolve-files") return Topic.resolveFiles(options, get("installation"), get("observed"), get("confirmation"));
  if (command === "review-file") return Topic.reviewFile(options, get("slug"));
  if (command === "import-reviewed") return Topic.importReviewed(options, await json("review") as TopicReview, get("operation-id"));
  if (command === "restore-guards") return Topic.restoreGuards(options, get("confirmation"));
  if (command === "remove-guards") return Topic.removeGuards(options, get("confirmation"));
  const writer = command === "activate" ? await Topic.activate(options, await json("inventory"), get("pin"), get("confirmation"))
    : command === "rebuild" ? await Topic.rebuild(options, get("baseline"), get("confirmation")) : await Topic.open(options);
  try {
    if (command === "reverse") return await writer.reverse();
    if (command === "reconcile") return await writer.ensureFresh();
    if (command === "update") return await writer.update(await json("request"), get("operation-id"));
    if (command === "edit") {
      const version = Number(get("version"));
      if (!/^[1-9][0-9]*$/.test(get("version")) || !Number.isSafeInteger(version)) throw Error("positive version required");
      return await writer.beginSession(get("slug"), version, get("session"));
    }
    if (command === "release") return await writer.endSession(get("slug"), get("session"));
    return await writer.status();
  } finally { await writer.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  topicPages(process.argv.slice(2)).then(result => { if (result !== undefined) process.stdout.write(JSON.stringify(result, null, 2) + "\n"); })
    .catch((error: unknown) => { process.stderr.write((error instanceof Error ? error.message : "topic operator refused") + "\n"); process.exitCode = 1; });
}
