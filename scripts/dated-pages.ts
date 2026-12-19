// Explicit operator CLI. A separately reviewed vault adapter must be supplied by path.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { DatedWriter, prepareDatedRepository, type DatedFiles } from "./dated-writer.js";

export async function datedPages(argv: string[]) {
  const [command, ...args] = argv;
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]!, value = args[i + 1];
    if (!key.startsWith("--") || !value || value.startsWith("--") || values.has(key)) throw new Error("use explicit --name value pairs once each");
    values.set(key, value);
  }
  const get = (key: string) => { const value = values.get("--" + key); if (value === undefined) throw new Error(`--${key} is required`); return value; };
  const allowed = ["repository", "prefix", "confirmation", "database-url", "adapter", "inventory", "pin", "baseline", "slug", "version", "session", "file", "digest", "operation-id"];
  for (const key of values.keys()) if (!allowed.includes(key.slice(2))) throw new Error(`unknown option ${key}`);
  const repository = get("repository"), prefix = get("prefix");
  if (command === "mark") return prepareDatedRepository(repository, prefix, get("confirmation"));
  const adapterPath = get("adapter");
  if (!path.isAbsolute(adapterPath)) throw new Error("--adapter must name an explicit absolute trusted module");
  const adapter = await import(pathToFileURL(adapterPath).href) as { createDatedFiles?: (options: { repository: string; prefix: string }) => DatedFiles | Promise<DatedFiles> };
  if (!adapter.createDatedFiles) throw new Error("adapter must export createDatedFiles({repository,prefix})");
  const options = { repository, prefix, databaseUrl: get("database-url"), files: await adapter.createDatedFiles({ repository, prefix }) };
  if (command === "inspect") return DatedWriter.inspect(options);
  if (command === "restore-guards") return DatedWriter.restoreGuards(options, get("confirmation"));
  if (command === "remove-guards") return DatedWriter.removeGuards(options, get("confirmation"));
  if (!["activate", "rebuild", "status", "reconcile", "reverse", "remove-guards", "edit", "release", "import"].includes(command ?? "")) throw new Error("unknown dated-pages command");
  // Evaluate required mutation inputs before opening (open may reconcile a durable publication).
  const inventory = command === "activate" ? JSON.parse(await readFile(get("inventory"), "utf8")) : undefined;
  const pin = command === "activate" ? get("pin") : undefined;
  const baseline = command === "rebuild" ? get("baseline") : undefined;
  const confirmation = ["activate", "rebuild"].includes(command!) ? get("confirmation") : undefined;
  const writer = command === "activate" ? await DatedWriter.activate(options, inventory, pin!, confirmation!)
    : command === "rebuild" ? await DatedWriter.rebuild(options, baseline!, confirmation!) : await DatedWriter.open(options);
  try {
    if (command === "reverse") return await writer.reverse();
    if (command === "edit") return await writer.beginSession(get("slug"), Number(get("version")), get("session"));
    if (command === "release") return await writer.endSession(get("slug"), get("session"));
    if (command === "import") return await writer.importFile(get("slug"), Number(get("version")), await readFile(get("file"), "utf8"), get("digest"), get("operation-id"));
    if (command === "reconcile") return await writer.ensureFresh();
    return await writer.status();
  } finally { await writer.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  datedPages(process.argv.slice(2)).then(result => { if (result !== undefined) process.stdout.write(JSON.stringify(result, null, 2) + "\n"); })
    .catch((error: unknown) => { process.stderr.write((error instanceof Error ? error.message : "dated operator refused") + "\n"); process.exitCode = 1; });
}
