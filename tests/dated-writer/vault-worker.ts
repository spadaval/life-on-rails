import { writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
const recover = process.env.LOR_DATED_RECOVER === "1";
let armed = recover;
const boundary = async (point: string) => {
  if (armed && point === "before-displace" && process.env.LOR_DATED_RACE === "1") {
    const file = path.join(process.env.LOR_DATED_REPOSITORY!, "Journal/days/2026-12-01.md");
    await writeFile(file + ".editor-temp", "Displaced draft to restore."); await rename(file + ".editor-temp", file);
  }
  if (armed && point === process.env.LOR_DATED_POINT) { process.send?.({ point }); await new Promise(() => {}); }
};
const options = { databaseUrl: process.env.LOR_DATED_SOURCE_URL!, repository: process.env.LOR_DATED_REPOSITORY!, prefix: "Journal" };
const writer = await DatedWriter.open({ ...options, files: createDatedFiles(options, boundary), boundary });
armed = true;
try { if (!recover) await writer.update({ slug: "days/2026-12-01", base: 1, body: "App publication after interruption.", via: "agent", sourceRef: "fictional" }, "interrupted-app"); }
finally { await writer.close(); }
process.disconnect?.();
