// A fresh jobs-off process, no listener. Read one JSON request from stdin.
import { sql } from "../../src/db/client.js";
import { handleNoteRequest } from "../../src/server/noteCapture.js";
import { captureNote } from "../../src/server/noteCapture.js";
globalThis.fetch = async () => { throw new Error("network disabled in Note fixture"); };
const held: Awaited<ReturnType<typeof sql.reserve>>[] = [];
let body = "";
for await (const part of process.stdin) body += part;
try {
  let close: (() => Promise<void>) | undefined;
  if (process.argv.includes("--saturated-pool")) {
    // Leave only one usable connection in the actual default pool.
    if (sql.options.max !== 5) throw new Error("fixture requires the default five-connection pool");
    for (let i = 1; i < sql.options.max; i++) held.push(await sql.reserve());
    if (process.argv.includes("--installed-coordinator")) {
      const { installPageServing } = await import("../../src/server/memory/pageServing.js");
      const { env } = await import("../../src/server/env.js");
      close = installPageServing(sql, env).close;
    }
    const save = JSON.parse(body);
    const checked = await captureNote(sql, { protocol: 1, action: "check", operation_id: save.operation_id });
    if (!("instance_id" in checked)) throw new Error("missing fixture instance");
    body = JSON.stringify({ ...save, instance_id: checked.instance_id });
  }
  const response = await handleNoteRequest(new Request("http://127.0.0.1/device/notes/v1", {
    method: "POST", headers: { "Content-Type": "application/json" }, body,
  }), sql);
  console.log(JSON.stringify({ status: response.status, body: await response.json() }));
  await close?.();
} finally {
  for (const connection of held) connection.release();
  await sql.end();
}
