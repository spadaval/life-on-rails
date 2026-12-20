// Explicit operator CLI. A separately reviewed vault adapter must be supplied by path.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { DatedWriter, prepareDatedRepository, type DatedFiles } from "./dated-writer.js";

import { datedFileStatus, FILE_RESOLUTION } from "./dated-files.js";
import { backupDatedVault, resolveDatedFiles } from "./dated-backup.js";
import { DATED_CONFIRMATION, fileDigest, validDatedSlug } from "./dated-contract.js";
import { WriterOperation } from "./page-writer-core.js";
import { localDatabase } from "./page-archive.js";

// Validate everything before importing an adapter. Even opening a writer
// may finish publishing a previously saved edit.
const commands = new Map<string, string[]>([
  ["files-status", []], ["resolve-files", ["observed", "confirmation"]], ["backup", ["destination"]],
  ["mark", ["confirmation"]], ["inspect", []], ["status", []], ["reconcile", []], ["reverse", []],
  ["activate", ["inventory", "pin", "confirmation"]], ["rebuild", ["baseline", "confirmation"]],
  ["restore-guards", ["confirmation"]], ["remove-guards", ["confirmation"]],
  ["edit", ["slug", "version", "session"]], ["release", ["slug", "session"]],
  ["import", ["slug", "version", "file", "digest", "operation-id"]],
]);

export async function datedPages(argv: string[]) {
  const [command = "", ...args] = argv;
  const required = commands.get(command);
  if (!required) throw new Error("unknown dated-pages command");
  const fields = ["repository", "prefix", ...required];
  if (command !== "mark") fields.push("adapter", "database-url");
  const resolving = command === "rebuild" && args.some((arg, i) => i % 2 === 0 && ["--observed", "--file-confirmation"].includes(arg));
  if (resolving) fields.push("observed", "file-confirmation");
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]!, value = args[i + 1];
    if (!key.startsWith("--") || !fields.includes(key.slice(2))) throw new Error(`unexpected option ${key}`);
    if (!value || value.startsWith("--") || flags.has(key)) throw new Error("use explicit --name value pairs once each");
    flags.set(key, value);
  }
  const get = (key: string) => {
    const value = flags.get("--" + key);
    if (value === undefined) throw new Error(`--${key} is required`);
    return value;
  };
  for (const key of fields) get(key);
  const repository = get("repository"), prefix = get("prefix");
  if (command !== "resolve-files" && required.includes("confirmation") && get("confirmation") !== DATED_CONFIRMATION) throw new Error("invalid --confirmation");
  const resolution = resolving ? { observed: get("observed"), confirmation: get("file-confirmation") } : undefined;
  if (resolution && (resolution.confirmation !== FILE_RESOLUTION || !/^[a-f0-9]{64}$/.test(resolution.observed))) throw new Error("invalid rebuild file resolution");
  if (command === "resolve-files" && (get("confirmation") !== FILE_RESOLUTION || !/^[a-f0-9]{64}$/.test(get("observed")))) throw new Error("invalid file resolution confirmation or observed fingerprint");
  if (command === "backup" && !path.isAbsolute(get("destination"))) throw new Error("--destination must be absolute");
  if (command === "mark") return prepareDatedRepository(repository, prefix, get("confirmation"));
  const databaseUrl = get("database-url"), adapterPath = get("adapter");
  localDatabase(databaseUrl);
  if (!path.isAbsolute(adapterPath)) throw new Error("--adapter must name an explicit absolute trusted module");
  if (required.includes("slug") && !validDatedSlug(get("slug"))) throw new Error("invalid --slug");
  const version = flags.has("--version") ? Number(get("version")) : undefined;
  if (version !== undefined && (!/^[1-9][0-9]*$/.test(get("version")) || !Number.isSafeInteger(version))) {
    throw new Error("--version must be a positive integer");
  }
  for (const key of ["session", "operation-id"]) {
    if (required.includes(key) && !WriterOperation.safeParse(get(key)).success) throw new Error(`invalid --${key}`);
  }
  const inventory = command === "activate" ? JSON.parse(await readFile(get("inventory"), "utf8")) : undefined;
  if (command === "activate" && (!Array.isArray(inventory) || !/^[0-9a-f]{64}$/.test(get("pin")))) throw new Error("invalid --inventory or --pin");
  if (command === "rebuild" && !/^[0-9a-f]{40}$/.test(get("baseline"))) throw new Error("invalid --baseline");
  let draft: string | undefined;
  if (command === "import") {
    draft = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(get("file")));
    if (fileDigest(draft) !== get("digest")) throw new Error("--digest does not match the saved file");
  }
  const adapter = await import(pathToFileURL(adapterPath).href) as { createDatedFiles?: (options: { repository: string; prefix: string }) => DatedFiles | Promise<DatedFiles> };
  if (!adapter.createDatedFiles) throw new Error("adapter must export createDatedFiles({repository,prefix})");
  const options = { repository, prefix, databaseUrl, files: await adapter.createDatedFiles({ repository, prefix }) };
  if (command === "files-status") return datedFileStatus(options);
  if (command === "backup") return backupDatedVault(options, get("destination"));
  if (command === "resolve-files") return resolveDatedFiles(options, get("observed"), get("confirmation"));
  if (command === "inspect") return DatedWriter.inspect(options);
  if (command === "restore-guards") return DatedWriter.restoreGuards(options, get("confirmation"));
  if (command === "remove-guards") return DatedWriter.removeGuards(options, get("confirmation"));
  const writer = command === "activate" ? await DatedWriter.activate(options, inventory, get("pin"), get("confirmation"))
    : command === "rebuild" ? await DatedWriter.rebuild(options, get("baseline"), get("confirmation"), resolution) : await DatedWriter.open(options);
  try {
    if (command === "reverse") return await writer.reverse();
    if (command === "edit") {
      await writer.beginSession(get("slug"), version!, get("session"));
      return { slug: get("slug"), version, session: get("session"), file: `${prefix}/${get("slug")}.md` };
    }
    if (command === "release") return await writer.endSession(get("slug"), get("session"));
    if (command === "import") return await writer.importFile(get("slug"), version!, draft!, get("digest"), get("operation-id"));
    if (command === "reconcile") return await writer.ensureFresh();
    return await writer.status();
  } finally { await writer.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  datedPages(process.argv.slice(2)).then(result => { if (result !== undefined) process.stdout.write(JSON.stringify(result, null, 2) + "\n"); })
    .catch((error: unknown) => { process.stderr.write((error instanceof Error ? error.message : "dated operator refused") + "\n"); process.exitCode = 1; });
}
