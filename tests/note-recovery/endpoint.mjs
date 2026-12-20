// Isolate each real /device router and its process identity. The transport on
// the phone side is HTTP. Only this fixture pretends to be the upstream proxy.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

const { env } = process;
assert(process.send && env.LOR_ENV_FILE === "/dev/null" && env.LOR_NO_JOBS === "1" && env.LOR_TEST_SKIP_BOOT === "1");
assert(/^\/tmp\/lor-note-recovery\.[A-Za-z0-9]{8}\/socket$/.test(env.PGHOST));
assert.equal(env.DATABASE_URL, env.LOR_TEST_DATABASE_URL);
assert(["source", "backup", "recovery"].some(key =>
  env.DATABASE_URL === "postgres:///wiki_catalog_" + key + "_test?host=" + env.PGHOST));

const local = file => import(pathToFileURL(path.resolve(file)).href);
const { sql } = await local("src/db/client.ts");
const { Route } = await local("src/routes/device/$.ts");
const { tailscaleGate } = await local("src/server/access.ts");
const gate = tailscaleGate("fictional-owner");
async function post(body, authorized) {
  const headers = { "content-type": "application/json" };
  if (authorized) headers["tailscale-user-login"] = "fictional-owner";
  const request = new Request("http://127.0.0.1/device/notes/v1", { method: "POST", headers, body });
  return gate(request, () => Route.options.server.handlers.POST({ request }));
}
assert.equal((await post("{}", false)).status, 403);
process.on("message", async body => {
  if (body === null) {
    await sql.end();
    process.disconnect();
    return;
  }
  const response = await post(body, true);
  process.send({ status: response.status, cache: response.headers.get("cache-control"), data: await response.json() });
});
process.send("ready");
