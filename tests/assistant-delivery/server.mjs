// The fixture's only service. Kill the child we launched and check that the
// origin really went away before trying the same tab against another process.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

export const site = "http://127.0.0.1:3857";
assert(!fs.existsSync("/home") && fs.existsSync("/trial/ASK-FIXTURE"));
assert.equal(process.env.LOR_VERIFY_COPY, "/app");
const serviceLog = fs.openSync("/trial/server.log", "a", 0o600);
assert.equal(process.env.DATABASE_URL, "postgres:///life_on_rails_test?host=/var/run/postgresql");
assert.equal(process.env.LOR_CHANNEL_THREAD, "fictional-ask");
assert.equal(process.env.LOR_T3_BIN, "/runtime/to-t3");
assert.equal(process.env.LOR_NO_JOBS, "1");
assert.equal(process.env.LOR_BIND, "127.0.0.1");
assert.equal(process.env.LOR_PORT, "3857");
let server;
export let readyCount = 0;
export async function start(at = "2026-12-18T23:59", configured = true, cwd = "/app") {
  assert(!server);
  server = spawn(process.execPath, ["scripts/serve.mjs"], {
    cwd,
    stdio: ["ignore", serviceLog, serviceLog],
    env: { ...process.env, LOR_FAKE_NOW: at, LOR_CHANNEL_THREAD: configured ? "fictional-ask" : "" },
  });
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    assert.equal(server.exitCode, null);
    assert.equal(server.signalCode, null);
    try {
      const res = await fetch(site + "/health", { headers: { connection: "close" }, redirect: "error" });
      assert.equal(res.status, 200);
      readyCount++;
      return;
    } catch (e) {
      if (e.cause?.code !== "ECONNREFUSED") throw e;
    }
    await delay(40);
  }
  throw Error("No listener from the isolated app");
}
export async function stop() {
  if (!server) return;
  assert.equal(server.spawnfile, process.execPath);
  const exit = once(server, "exit");
  assert(server.kill("SIGKILL"));
  const [code, signal] = await exit;
  assert.equal(code, null);
  assert.equal(signal, "SIGKILL");
  server = undefined;
  await assert.rejects(
    fetch(site + "/health", { headers: { connection: "close" }, redirect: "error" }),
    (e) => e.cause?.code === "ECONNREFUSED",
  );
}

export async function shutdown() {
  await stop();
  fs.closeSync(serviceLog);
}
