// Offline bridge: only the synthetic test database and a recording LOR_T3_BIN.
// Every invocation is a fresh process, so recovery never relies on module state.
import { sql, parseDatabaseUrl } from "../../src/db/client.js";
import { askFromDashboard, receive, replyInbox, t3Handoff, t3StartThread } from "../../src/server/channel/channel.js";
import { beginWork, reportWork, reserveWork } from "../../src/server/work.js";
import { markMailHandled, pendingMail } from "../../src/server/mail/wake.js";
import { beginMailRun } from "../../src/server/mail/effects.js";
import type { ChannelPort } from "../../src/server/channel/client.js";
import { env } from "../../src/server/env.js";

if (!process.env.LOR_TEST_DATABASE_URL || env.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL ||
    !parseDatabaseUrl(env.DATABASE_URL).database.includes("test")) {
  throw new Error("offline assistant fixture requires its isolated synthetic database");
}
const noDelivery: ChannelPort = {
  send: async () => { throw new Error("outbound delivery disabled"); },
  updates: async () => null,
  markRead: async () => {},
  upload: async () => { throw new Error("outbound delivery disabled"); },
  download: async () => { throw new Error("media disabled"); },
};
const [command, ...args] = process.argv.slice(2);
try {
  let result: unknown;
  if (command === "inbox") result = await replyInbox(sql, args[0]!);
  else if (command === "dashboard") result = await askFromDashboard(sql, t3Handoff, args[0]!);
  else if (command === "start") result = await t3StartThread("Fictional job", "Rehearse the synthetic assignment.");
  else if (command === "external" || command === "ambiguous") {
    const handoff = command === "ambiguous" ? async (text: string) => {
      await t3Handoff(text);
      // A nonzero process exit after the recorder accepted, before receive's INSERT.
      process.exit(42);
    } : t3Handoff;
    result = await receive(sql, noDelivery, handoff, {
      from: "fictional-contact", id: args[0]!, timestamp: "1797696000", type: "text", text: { body: "Fictional external request" },
    });
  } else if (command === "work") {
    if (args[0] === "reserve") result = { work: await reserveWork(sql) };
    else if (args[0] === "begin") result = await beginWork(sql, {
      id: args[1], version: Number(args[3]), thread: "recording-worker",
    });
    else if (args[0] === "finish" || args[0] === "interrupted") result = await reportWork(sql, {
      action: args[0], id: args[1], text: args[2], thread: args[0] === "finish" ? "recording-worker" : "runner:work",
      ...(args[0] === "interrupted" ? { version: Number(args[4]) } : {}),
    });
    else throw new Error("unsupported work fixture command");
  } else if (command === "mail") {
    if (args[0] === "pending") result = await pendingMail(sql, { quietS: 0, maxS: 0 });
    else if (args[0] === "begin") result = await beginMailRun(sql, process.env.LOR_THREAD!, args.slice(1));
    else if (args[0] === "done") result = await markMailHandled(sql, args.slice(1));
    else throw new Error("unsupported mail fixture command");
  } else throw new Error("unsupported fixture command");
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 6;
} finally {
  await sql.end({ timeout: 1 });
}
