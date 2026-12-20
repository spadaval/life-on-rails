import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createServer } from "node:http";
import { EventEmitter, once } from "node:events";
import { root, settings } from "./storage.mjs";

export const endpoint = "/device/notes/v1";
export const words = ["Ferry radio", "Signal buoy", "Ferry radio"];

// Messages on the private child channel exercise the route registered by
// TanStack. The APK can reach only the single loopback POST below.
async function nextMessage(child) {
  const signal = AbortSignal.timeout(30_000);
  return new Promise((resolve, reject) => {
    function done() {
      child.off("message", received);
      child.off("exit", lost);
      signal.removeEventListener("abort", lost);
    }
    function received(value) { done(); resolve(value); }
    function lost() { done(); reject(Error("fixture router unavailable")); }
    child.once("message", received);
    child.once("exit", lost);
    signal.addEventListener("abort", lost);
  });
}
export class PhoneProxy extends EventEmitter {
  #router;
  #server;
  #busy = false;
  #fault = null;
  #failed = false;
  calls = [];
  holding = false;
  async start(key, prior = false) {
    await this.stop();
    this.#router = fork(new URL("./endpoint.mjs", import.meta.url), [], {
      cwd: prior ? root + "/prior" : process.cwd(),
      env: { ...process.env, ...settings(key) },
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    assert.equal(await nextMessage(this.#router), "ready");
    this.key = key;
  }
  async stop() {
    if (!this.#router?.connected) return;
    const closed = once(this.#router, "exit");
    this.#router.send(null);
    const [code] = await closed;
    assert.equal(code, 0);
  }
  async direct(body) {
    const reply = nextMessage(this.#router);
    this.#router.send(JSON.stringify(body));
    return reply;
  }
  arm(fault) {
    assert(!this.#fault && !this.#busy);
    this.#fault = fault;
  }
  async listen(port) {
    this.#server = createServer((request, response) => {
      this.#receive(request, response).catch(() => {
        this.#failed = true;
        response.destroy();
        console.error("Unexpected phone request or response");
      });
    });
    this.#server.listen(port, "127.0.0.1");
    await once(this.#server, "listening");
    return "http://127.0.0.1:" + this.#server.address().port;
  }
  async #receive(request, response) {
    assert(!this.#busy && !this.holding);
    this.#busy = true;
    try {
      assert.equal(request.method, "POST");
      assert.equal(request.url, endpoint);
      assert.equal(request.socket.remoteAddress, "127.0.0.1");
      assert(!Object.keys(request.headers).some(k => /access|cookie|authorization|tailscale/i.test(k)));
      assert.match(request.headers["content-type"] ?? "", /^application\/json\b/);
      let raw = "";
      request.setEncoding("utf8");
      for await (const part of request) {
        raw += part;
        assert(raw.length < 4096);
      }
      const body = JSON.parse(raw);
      assert(body.protocol === 1 && ["check", "save"].includes(body.action));
      if (body.action === "save") assert(words.includes(body.text) && body.device === "fictional-phone");
      const { status, data, cache } = await this.direct(body);
      if (status !== 404) assert.equal(cache, "no-store");
      const fault = this.#fault;
      const affect = (fault === "hold" || fault === "drop") ? body.action === "save" : fault !== null;
      const event = { body, data, status, fault: affect ? fault : null };
      this.calls.push(event);
      console.log("Phone", this.calls.length, body.action, status, event.fault ?? "forwarded");
      if (affect) {
        this.#fault = null;
        assert.equal(status, 200);
      }
      if (event.fault === "drop") return response.destroy();
      if (event.fault === "redirect") {
        response.writeHead(307, { Location: "/unexpected", "Cache-Control": "no-store" });
        response.end();
        return;
      }
      response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      if (event.fault === "hold") {
        // Keep the response open for the operator. No receipt byte reaches
        // the client. We require it to disconnect before proceeding.
        this.holding = true;
        response.write(" ");
        const keep = setInterval(() => response.write(" "), 5000);
        response.once("close", () => {
          clearInterval(keep);
          this.holding = false;
          console.log("Held response disconnected");
          this.emit("disconnected");
        });
        return;
      }
      let reply = data;
      if (event.fault === "destination") {
        assert.equal(body.action, "check");
        assert.equal(data.receipt, null);
        reply = { ...data, inbox_id: "00000000-0000-4000-8000-000000000098" };
      }
      if (event.fault === "generic") reply = { ok: true };
      if (event.fault === "altered" || event.fault === "wrong-inbox") {
        assert.equal(body.action, "check");
        assert(data.receipt);
        const change = event.fault === "altered" ? { request_digest: "0".repeat(64) } :
          { inbox_id: "00000000-0000-4000-8000-000000000099" };
        reply = { ...data, receipt: { ...data.receipt, ...change } };
      }
      response.end(JSON.stringify(reply));
    } finally { this.#busy = false; }
  }
  verify(n) {
    assert(!this.#busy && !this.#failed && !this.#fault && !this.holding);
    assert.equal(this.calls.length, n);
  }
  async close() {
    this.#server?.close();
    this.#server?.closeAllConnections();
    await this.stop();
  }
}
