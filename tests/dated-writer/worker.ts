import { DatedWriter, DATED_CONFIRMATION } from "../../scripts/dated-writer.js";
import { disposableFiles } from "./disposable-files.js";
const mode = process.argv[2];
let armed = mode === "activate";
const opts = { databaseUrl: process.env.LOR_DATED_SOURCE_URL!, repository: process.env.LOR_DATED_REPOSITORY!,
  prefix: "Journal", files: disposableFiles(process.env.LOR_DATED_ADAPTER!), boundary: async (point: string) => {
    if (armed && point === process.env.LOR_DATED_POINT) { process.send?.({ point }); await new Promise(() => {}); }
  } };
const plan = mode === "activate" ? await DatedWriter.inspect(opts) : null;
const writer = plan ? await DatedWriter.activate(opts, plan.members, plan.pin, DATED_CONFIRMATION) : await DatedWriter.open(opts);
armed = true;
try { if (!plan) await writer.create(JSON.parse(process.env.LOR_DATED_INPUT!), process.env.LOR_DATED_OPERATION); }
finally { await writer.close(); }
process.disconnect?.();
