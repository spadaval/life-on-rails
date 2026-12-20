import { createFileRoute } from "@tanstack/react-router";
import { ZodError } from "zod";
import { sql } from "../../db/client.js";
import { decideWork, workList } from "../../server/work.js";
import { readInbox, markInboxRead, replyInbox } from "../../server/channel/channel.js";
import { z } from "zod";
import { deviceCapture, deviceHabit, deviceHome, devicePeople, deviceSearch, deviceState, deviceTask, deviceTasks, deviceTimer, ingest, receiveWhatsappBackup } from "../../server/device.js";
import { BadInput, NotFound, Refused } from "../../server/errors.js";
import { errorMessage, log } from "../../server/log.js";
import { handleNoteRequest } from "../../server/noteCapture.js";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The Tailscale login Serve attached, or "this box" for a request on the loopback listener. */
const loginOf = (request: Request) => request.headers.get("tailscale-user-login") ?? "this box";

async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/device/, "");
  if (path === "/notes" || path.startsWith("/notes/")) return handleNoteRequest(request, sql);
  try {
    if (path === "/assistant") {
      if (request.method === "GET") {
        const [work, inbox] = await Promise.all([workList(sql), readInbox(sql)]);
        return Response.json({ work, ...inbox }, { headers: { "Cache-Control": "no-store" } });
      }
      if (
        request.method !== "POST" ||
        !request.headers.get("content-type")?.includes("application/json") ||
        request.headers.get("sec-fetch-site") === "cross-site"
      ) {
        return json(403, { error: { message: "Use the LoR app to make this change." } });
      }
      const body = await request.json();
      if (body?.action === "send") {
        const d = z
          .object({ text: z.string().trim().min(1).max(16000), reply_to: z.string().uuid().nullish() })
          .parse(body);
        await replyInbox(sql, d.text, d.reply_to ?? undefined);
      } else if (body?.action === "read") {
        await markInboxRead(sql, z.string().uuid().parse(body.id));
      } else await decideWork(sql, body);
      return json(200, { ok: true });
    }
    if (request.method === "GET" && path === "/state") return json(200, await deviceState(loginOf(request), url.searchParams.get("device")));
    if (request.method === "GET" && path === "/home") return json(200, await deviceHome());
    if (request.method === "GET" && path === "/tasks") return json(200, await deviceTasks());
    if (request.method === "GET" && path === "/people") return json(200, await devicePeople());
    if (request.method === "GET" && path === "/search") return json(200, await deviceSearch(url.searchParams.get("q")));
    if (request.method === "POST" && path === "/ingest") return json(200, await ingest(await request.json()));
    if (request.method === "POST" && path === "/whatsapp-backup") return json(200, await receiveWhatsappBackup(request.body, url.searchParams.get("device")));
    if (request.method === "POST" && path === "/habit") {
      const done = await deviceHabit(await request.json());
      return json(done.removed ? 200 : 201, done);
    }
    if (request.method === "POST" && path === "/timer") return json(200, await deviceTimer(await request.json(), loginOf(request)));
    if (request.method === "POST" && path === "/capture") return json(201, await deviceCapture(await request.json()));
    if (request.method === "POST" && path === "/task") return json(200, await deviceTask(await request.json()));
    return json(404, { error: { code: "no-such-endpoint", message: `${request.method} ${url.pathname}` } });
  } catch (err) {
    if (err instanceof BadInput || err instanceof ZodError || err instanceof SyntaxError) {
      return json(400, { error: { code: "bad-input", message: err instanceof ZodError ? err.issues.map((i) => i.message).join("; ") : err.message } });
    }
    if (err instanceof NotFound) return json(404, { error: { code: "not-found", message: err.message } });
    if (err instanceof Refused) return json(409, { error: { code: err.code, message: err.message } });
    log("error", "device endpoint failed", { path, err: errorMessage(err) });
    return json(500, { error: { code: "server-error", message: errorMessage(err) } });
  }
}

export const Route = createFileRoute("/device/$")({
  server: { handlers: {
    GET: ({ request }) => handle(request), POST: ({ request }) => handle(request),
    PUT: ({ request }) => handle(request), PATCH: ({ request }) => handle(request),
    DELETE: ({ request }) => handle(request), HEAD: ({ request }) => handle(request),
    OPTIONS: ({ request }) => handle(request),
  } },
});
