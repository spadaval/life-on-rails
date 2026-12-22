import { createFileRoute } from "@tanstack/react-router";
import { ZodError } from "zod";
import { sql } from "../../db/client.js";
import { deviceCapture, deviceHabit, deviceHome, devicePeople, deviceSearch, deviceState, deviceTask, deviceTasks, deviceTimer, ingest, receiveWhatsappBackup } from "../../server/device.js";
import { BadInput, NotFound, Refused } from "../../server/errors.js";
import { errorMessage, log } from "../../server/log.js";
import { handleNoteRequest } from "../../server/noteCapture.js";
import { handleAssistantRequest } from "../../server/assistantHttp.js";
import { voiceNote, voiceSearch, voiceThread, voiceToday } from "../../server/voice.js";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The Tailscale login Serve attached, or "this box" for a request on the loopback listener. */
const loginOf = (request: Request) => request.headers.get("tailscale-user-login") ?? "this box";

async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/device/, "");
  if (path === "/notes" || path.startsWith("/notes/")) return handleNoteRequest(request, sql);
  try {
    if (path === "/assistant") return await handleAssistantRequest(request, sql);
    if (request.method === "GET" && path === "/state") return json(200, await deviceState(loginOf(request), url.searchParams.get("device")));
    if (request.method === "GET" && path === "/home") return json(200, await deviceHome());
    if (request.method === "GET" && path === "/tasks") return json(200, await deviceTasks());
    if (request.method === "GET" && path === "/people") return json(200, await devicePeople());
    if (request.method === "GET" && path === "/search") return json(200, await deviceSearch(url.searchParams.get("q")));
    if (request.method === "GET" && path === "/voice/thread") return json(200, voiceThread());
    if (request.method === "GET" && path === "/voice/today") return json(200, await voiceToday(sql));
    if (request.method === "GET" && path === "/voice/search") return json(200, await voiceSearch(sql, url.searchParams.get("q")));
    if (request.method === "GET" && path === "/voice/note") return json(200, await voiceNote(sql, url.searchParams.get("path"), url.searchParams.get("from")));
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
