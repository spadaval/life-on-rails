import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { site as origin, start, stop, shutdown, readyCount } from "./server.mjs";

const mode = process.argv[2],
  site = origin + "/device/assistant",
  root = "/trial";
assert(["phone", "old-server", "old-app"].includes(mode));
const priorApp = mode === "old-app",
  priorServer = mode === "old-server";
assert.equal(process.env.LOR_T3_BIN, "/runtime/to-t3");
assert.equal(process.env.LOR_CHANNEL_THREAD, "fictional-ask");
assert.equal(process.env.DATABASE_URL, "postgres:///life_on_rails_test?host=/var/run/postgresql");
assert(fs.existsSync(root + "/ASK-FIXTURE") && !fs.existsSync("/home"));
const calls = () => fs.readdirSync(root).filter((n) => /^request\.[0-9]+$/.test(n)).length;
const query = (q) =>
  execFileSync("psql", ["-XtA", "-v", "ON_ERROR_STOP=1", "-d", "life_on_rails_test", "-c", q], {
    encoding: "utf8",
  }).trim();
const observations = () =>
  Number(
    query(
      priorApp
        ? "select count(*) from observation where source='channel' and kind='channel' and payload->>'direction'='in'"
        : "select count(*) from observation where source='channel' and kind='channel' and payload->>'direction'='in' and (payload->>'submission_version')='1'",
    ),
  );
const evidence = () =>
  Number(query("select count(*) from sync_cursor where name like 'assistant_submission:v1:%'"));
const target = "11000000-0000-4000-8899-112233445566";
const thread = async () => {
  const r = await fetch(site, { redirect: "error" });
  assert.equal(r.status, 200);
  return (await r.json()).messages;
};

// Action, submission index and cumulative calls at the separate receiver.
const expected = priorServer
  ? [
      ["submission-submit", 1, 0],
      ["submission-check", 1, 0],
    ]
  : [
      ["submission-submit", 1, 1],
      ["submission-check", 1, 1],
      ["submission-submit", 2, 2],
      ["submission-submit", 3, 3],
      ["submission-check", 3, 3],
      ["submission-submit", 4, 4],
    ];
const ids = new Map();
let offline = false;
let refreshed = false;
function screen(name) {
  const path = root + "/evidence/" + name + ".ok";
  return fs.existsSync(path) && fs.readFileSync(path, "utf8") === name + "\n";
}

async function waitForScreen(name, limit) {
  const deadline = Date.now() + limit;
  while (!screen(name)) {
    assert(!failed && !fs.existsSync(root + "/abort") && Date.now() < deadline, name);
    await delay(40);
  }
}
const first = "Ferry arrival";
const events = [];
function audit(event) {
  let row = { event, calls: calls(), observations: observations(), records: evidence() };
  events.push(row);
  fs.appendFileSync(root + "/activity.jsonl", JSON.stringify(row) + "\n");
  console.log(JSON.stringify(row));
}
let attempts = 0,
  lastReply = 0,
  failed = false,
  active = 0,
  writing = false;

assert.equal(calls() + observations() + evidence(), 0);
await start("2026-12-18T23:59", true, priorServer ? "/old" : "/app");
if (!priorServer)
  query(
    "insert into observation(id,t_start,t_end,device,source,title,payload) VALUES ('" +
      target +
      "','2026-12-18 12:00:00Z','2026-12-18 12:00:00Z','app','channel','Travel',jsonb_build_object('kind','channel','direction','in','type','text','text','Original ferry timetable'))",
  );
const gateway = http.createServer(async (req, res) => {
  active++;
  try {
    assert.equal(req.url, "/device/assistant");
    assert(["GET", "POST"].includes(req.method));
    assert(!req.headers.authorization && !req.headers.cookie && !req.headers["cf-access-client-id"]);
    const bytes = [];
    for await (const chunk of req) {
      bytes.push(chunk);
      assert(Buffer.concat(bytes).length < 1500);
    }
    const text = Buffer.concat(bytes).toString("utf8"),
      write = req.method === "POST";

    if (priorApp) {
      if (write) {
        assert.deepEqual(JSON.parse(text), { action: "send", text: first, reply_to: target });
        assert.equal(++attempts, 1);
      } else assert.equal(text, "");
      const upstream = await fetch(site, {
        method: req.method,
        redirect: "error",
        ...(write ? { headers: { "content-type": "application/json" }, body: text } : {}),
      });
      const data = await upstream.json();
      assert.equal(upstream.status, 200);
      if (write) {
        assert.deepEqual(data, { ok: true });
        assert.equal(calls(), attempts);
        assert.equal(observations(), 2);
        assert.equal(evidence(), 0);
        assert.equal(
          query("SELECT payload->>'reply_to' FROM observation WHERE payload->>'text'='Ferry arrival'"),
          target,
        );
        audit("legacy-quoted-accepted");
        lastReply = attempts;
      } else {
        assert.equal(data.messages.length, observations());
        assert(
          data.messages.every(
            (r) => r.direction === "in" && [first, "Original ferry timetable"].includes(r.text),
          ),
        );
        audit("read");
      }
      res.writeHead(200, {
        "content-type": "application/json",
        connection: "close",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(data));
      return;
    }
    if (!write) {
      assert.equal(text, "");
      if (offline) {
        assert.equal(attempts, 1);
        assert.equal(events.at(-1)?.event, "lost-response");
        await assert.rejects(fetch(site, { redirect: "error" }), (e) => e.cause?.code === "ECONNREFUSED");
        res.writeHead(503, { connection: "close", "cache-control": "no-store" });
        res.end();
        audit("read-offline");
        await waitForScreen("down", 180000);
        await start("2026-12-19T00:01");
        assert.equal(calls(), 1);
        offline = false;
        audit("server-restarted");
        return;
      }
      const response = await fetch(site, { redirect: "error" });
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.unread, 0);
      assert.equal(data.messages.length, priorServer ? 0 : attempts === 0 ? 1 : 50);
      if (!priorServer)
        assert.equal(
          data.messages.some((x) => x.id === target),
          observations() === 0,
        );
      if (!priorServer && attempts === 1) {
        assert.equal(readyCount, 2);
        assert(screen("down"));
        assert(!data.messages.some((x) => x.id === target));
        refreshed = true;
        audit("read-evicted");
      } else audit(data.messages.some((x) => x.id === target) ? "read-original" : "read");
      res.writeHead(200, {
        "content-type": "application/json",
        connection: "close",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(data));
      return;
    }
    assert(!writing);
    writing = true;
    const body = JSON.parse(text);
    const [action, n, received] = expected[attempts++];
    if (!priorServer && attempts === 2) {
      assert(!offline && refreshed && screen("evicted"));
    }
    const id = body.submission.id;
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const entry = {
      version: 1,
      action,
      submission: { origin: "app", id, text: first, reply_to: n === 1 && !priorServer ? target : null },
    };
    assert.deepEqual(body, entry);
    if (action === "submission-submit") {
      assert(!ids.has(n) && ![...ids.values()].includes(id));
      ids.set(n, id);
    } else assert.equal(id, ids.get(n));
    if (!priorServer && attempts === 1) {
      assert.equal((await thread())[0].id, target);
      query(
        "insert into observation(id,t_start,t_end,device,source,title,payload) select gen_random_uuid(),t,t,'app','channel','Travel',jsonb_build_object('kind','channel','direction','in','type','text','text','Harbor entry '||i) from (select i, timestamptz '2026-12-18 19:30:00Z'-i*interval '1 minute' as t from generate_series(1,49) as i) f",
      );
      const rows = await thread();
      assert.equal(rows.length, 50);
      assert.equal(rows[0].id, target);
    }
    const fail = !priorServer && n === 3 && action === "submission-submit";
    if (fail)
      query(
        "CREATE FUNCTION fixture_missed() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic interruption'; END; $$; CREATE TRIGGER fixture_missed BEFORE INSERT ON observation FOR EACH ROW WHEN (NEW.source='channel') EXECUTE FUNCTION fixture_missed()",
      );
    const upstream = await fetch(site, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: text,
    });
    const data = await upstream.json();
    if (fail) query("DROP FUNCTION fixture_missed() CASCADE");
    assert.equal(calls(), received);
    if (priorServer) {
      assert.equal(upstream.status, 400);
      assert.equal(evidence() + observations(), 0);
      audit("old-server-" + action);
    } else {
      const ok = n !== 3;
      assert.equal(upstream.status, ok ? 200 : 202);
      assert.equal(evidence(), n);
      assert.equal(observations(), n - Number(n >= 3));
      assert(!(await thread()).some((x) => x.id === target));
      const expectedResult = { version: 1, outcome: ok ? "accepted" : "uncertain", submission_id: id };
      if (ok) {
        const collected = query("SELECT id FROM observation WHERE payload->>'submission_id'='" + id + "'");
        assert.match(collected, /^[a-f0-9-]{36}$/);
        expectedResult.observation_id = collected;
        if (n === 1)
          assert.equal(
            query("SELECT payload->>'reply_to' FROM observation WHERE id='" + collected + "'"),
            target,
          );
      }
      assert.deepEqual(data, expectedResult);
      audit(action + "-" + n + "-" + data.outcome);
      if (attempts === 1) {
        await stop();
        offline = true;
        audit("stopped-before-reply");
        res.writeHead(200, {
          "content-type": "application/json",
          "content-length": "200",
          connection: "close",
        });
        res.end('{"ver');
        writing = false;
        audit("lost-response");
        return;
      }
      if (n === 4) {
        audit("pause-for-newer-edit");
        await waitForScreen("retyped", 17000);
        assert(screen("edited"));
        audit("release-reply");
      }
    }
    lastReply = attempts;
    writing = false;
    res.writeHead(upstream.status, {
      "content-type": "application/json",
      connection: "close",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(data));
  } catch (e) {
    failed = true;
    console.error(
      "Unexpected request",
      e.constructor.name,
      e.stack
        ?.split("\n")
        .find((l) => l.includes("phone.mjs"))
        ?.split("phone.mjs:")
        .at(-1),
    );
    res.writeHead(400, { connection: "close" });
    res.end();
  } finally {
    active--;
  }
});
const path = root + "/phone.sock";
gateway.listen(path);
await once(gateway, "listening");
console.log("Isolated phone receiver ready");
try {
  const until = Date.now() + 1200000;
  while (!fs.existsSync(root + "/finish") && !fs.existsSync(root + "/abort") && !failed && Date.now() < until)
    await delay(250);
  assert(!failed && !fs.existsSync(root + "/abort") && fs.existsSync(root + "/finish"));
  assert.equal(active, 0);
  if (priorApp) {
    assert.equal(attempts, 1);
    assert.equal(lastReply, 1);
    assert.equal(observations(), 2);
    assert.equal(calls(), 1);
    assert.equal(evidence(), 0);
    assert.equal(events.at(-1)?.event, "read");
  } else {
    assert.equal(attempts, expected.length);
    assert.equal(lastReply, expected.length);
    assert.equal(observations(), priorServer ? 0 : 3);
    assert.equal(calls(), priorServer ? 0 : 4);
    assert.equal(readyCount, priorServer ? 1 : 2);
    assert.equal(ids.size, priorServer ? 1 : 4);
    if (!priorServer) {
      assert(events.some((r) => r.event === "read-original"));
      for (const stage of ["down", "evicted", "edited", "retyped", "retained"]) assert(screen(stage));
      assert(events.some((r) => r.event === "read-evicted" && r.calls === 1));
      assert.equal(events.at(-1)?.event, "read");
    }
  }
  audit("checked");
} finally {
  gateway.close();
  gateway.closeAllConnections();
  await shutdown();
}
