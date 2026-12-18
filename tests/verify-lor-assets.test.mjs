// Browser regression, separate from the pure Vitest suite. Run with node --test tests/verify-lor-assets.test.mjs.
// Like verify-lor.test.ts, use a stand-in listener on a private port. Nothing connects to Postgres.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("screen fails for broken app assets, including in a popup, but permits an intentional API failure", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "lor-assets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const copy = path.join(dir, "copy");
  mkdirSync(path.join(copy, "scripts"), { recursive: true });
  symlinkSync(path.resolve("scripts/ui-check.mjs"), path.join(copy, "scripts/ui-check.mjs"));
  writeFileSync(path.join(copy, "scripts/serve.mjs"), `
    import { createServer } from "node:http";
    let finishPage;
    createServer((req, res) => {
      res.setHeader("Content-Type", "text/html");
      const url = req.url.split("?")[0];
      // Keep the primary document loading until both parser-blocking scripts in the popup have settled.
      if (url === "/broken") {
        finishPage = () => res.end();
        return res.write('<meta charset="utf-8"><link rel="stylesheet" href="/missing.css?key=private"><script>window.open("/second")</script>');
      }
      if (url === "/second") return res.end('<script src="/fallback.js?key=private"></script><script src="/disconnect.js"></script><script>fetch("/finished")</script>');
      if (url === "/finished") {
        finishPage();
        return res.end();
      }
      if (url === "/fallback.js") return res.writeHead(200, {"Content-Type":"text/html"}).end("<html></html>");
      if (url === "/disconnect.js") return res.destroy();
      if (url === "/good") return res.end('<link rel="stylesheet" href="/ok.css"><script src="/ok.js"></script>');
      if (url === "/ok.css") return res.writeHead(200, {"Content-Type":"text/css; charset=utf-8"}).end("body { color: black; }");
      if (url === "/ok.js") return res.writeHead(200, {"Content-Type":"text/javascript"}).end('fetch("/api/expected-error")');
      res.writeHead(404).end();
    }).listen(Number(process.env.LOR_PORT), "127.0.0.1", () => console.log("ready"));
  `);
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
  const env = { ...process.env, LOR_ENV_FILE: "/dev/null", LOR_VERIFY_COPY: copy, LOR_PORT: port, DATABASE_URL: "postgres:///life_on_rails_test" };
  const server = spawn(process.execPath, ["scripts/serve.mjs"], { cwd: copy, env, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => { server.kill(); });
  await once(server.stdout, "data");

  for (const target of ["broken", "good"]) {
    const out = path.join(dir, target);
    const r = spawnSync(process.execPath, [".claude/skills/verify-lor/verify.mjs", "screen", "/" + target, out, "--port", port], { env, encoding: "utf8" });
    const result = JSON.parse(r.stdout);
    const log = readFileSync(result.log, "utf8");
    const broken = target === "broken";
    assert.equal(r.status, broken ? 1 : 0, r.stderr + log);
    assert.equal(result.ok, !broken);
    assert.equal(result.browser_errors, true);
    assert.deepEqual(result.shots, [target + ".png"]);
    assert.doesNotMatch(log + r.stdout, /key=private/);
    assert.deepEqual(result.asset_errors.sort(), broken ? [
      "script /disconnect.js (network failure)",
      "script /fallback.js (unexpected content type)",
      "stylesheet /missing.css (HTTP 404)",
    ] : []);
  }
});
