// The server can resume ownership, never activate it. Keep operator imports lazy
// so ordinary installs never open a vault or a second database connection.
import { sql } from "../../db/client.js";
import { env } from "../env.js";
import { Refused } from "../errors.js";
import { registerPageWriter } from "./client.js";
import { createDatedFiles } from "../../../scripts/dated-files.js";
import { DatedWriter, validDatedSlug } from "../../../scripts/dated-writer.js";
import { checkConnection, localDatabase } from "../../../scripts/page-archive.js";

let opening: Promise<void> | undefined;
let current: { writer: DatedWriter; detach: () => void } | undefined;
export function initializeDatedServing(): Promise<void> {
  if (!opening) opening = open().catch((err) => { opening = undefined; throw err; });
  return opening;
}
async function open(): Promise<void> {
  if (env.LOR_DATED_MODE !== "git" || !env.LOR_DATED_REPOSITORY || !env.LOR_DATED_PREFIX) {
    throw new Refused("topic-writer-unavailable", "set LOR_DATED_MODE=git, LOR_DATED_REPOSITORY and LOR_DATED_PREFIX together");
  }
  if (!process.env.DATABASE_URL || process.env.DATABASE_URL !== env.DATABASE_URL) {
    throw new Refused("topic-writer-unavailable", "dated serving requires an explicit matching DATABASE_URL");
  }
  let writer: DatedWriter | undefined;
  try {
    const databaseUrl = env.DATABASE_URL;
    await sql.begin((tx) => checkConnection(tx, localDatabase(databaseUrl)));
    writer = await DatedWriter.open({ databaseUrl, repository: env.LOR_DATED_REPOSITORY,
      prefix: env.LOR_DATED_PREFIX, files: createDatedFiles({ repository: env.LOR_DATED_REPOSITORY, prefix: env.LOR_DATED_PREFIX }) });
    current = { writer, detach: registerPageWriter(sql, writer, validDatedSlug) };
  } catch (err) {
    await writer?.close();
    if (err instanceof Refused) throw err;
    throw new Refused("topic-writer-unavailable", "dated writer configuration or storage is unavailable");
  }
}
export async function closeDatedServing(): Promise<void> {
  await opening?.catch(() => {});
  current?.detach();
  await current?.writer.close();
  current = undefined; opening = undefined;
}
