// cli/lor.mjs run by its own path never reaches lor-web (lor-y8lw): on 25 Nov 2026 a worktree's
// `node cli/lor.mjs intent create ...`, meant for the test server, made a goal in the real LoR.
// Nothing here reaches a server: each child runs with fetch replaced by one that reports where the
// call would have gone and answers it. scripts/ui-check.mjs is only run where it refuses.
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const cli = path.resolve("cli/lor.mjs");
const dir = mkdtempSync(path.join(tmpdir(), "lor-cli-"));
const envFile = path.join(dir, "env");
const installed = path.join(dir, "lor");
const noNetwork = path.join(dir, "no-network.mjs");
// lor-web on ports of its own, so a refusal is the env file's doing and not the built-in list's.
// One is written with a leading zero and one is http's default, which a URL spells differently.
writeFileSync(envFile, "LOR_AGENT_TOKEN=t\nLOR_PORT=04000\nLOR_SERVE_PORT=80\nLOR_TRMNL_PORT=4002\n");
writeFileSync(noNetwork, 'globalThis.fetch = async (url, init) => { process.stderr.write(`FETCH ${init?.method ?? "GET"} ${url}\\n`); return new Response("{}"); };\n');
symlinkSync(cli, installed);

const WRITE = ["intent", "create", "--type", "goal", "--title", "x", "--thread", "t"];
/** Run a script with only the given LOR_ variables, the fake env file, and no network. */
const run = (entry: string, env: Record<string, string>, args = WRITE) => {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("LOR_")));
  const r = spawnSync(process.execPath, ["--import", noNetwork, entry, ...args], { encoding: "utf8", env: { ...clean, LOR_ENV_FILE: envFile, ...env } });
  return { code: r.status, err: r.stderr };
};

describe("cli/lor.mjs run as a file", () => {
  it("has no default server, for writes and reads", () => {
    for (const args of [WRITE, ["status"]]) {
      const r = run(cli, {}, args);
      expect(r).toMatchObject({ code: 6, err: expect.stringMatching(/no default server.*LOR_PORT=3857/) });
      expect(r.err).not.toContain("FETCH");
    }
  });

  it("refuses lor-web's ports even when named, however the host is spelled", () => {
    const named: Record<string, string>[] = [
      { LOR_PORT: "3847" },
      { LOR_PORT: "4000" },
      { LOR_URL: "http://localhost:3848" },
      { LOR_URL: "http://localhost.:4000" },
      { LOR_URL: "http://[::ffff:127.0.0.1]:3847" },
      { LOR_URL: "http://[::1]:80" },
      { LOR_URL: "http://127.0.0.1" },
      { LOR_PORT: "04000" },
      { LOR_URL: "http://box.tailnet.example:3848" },
    ];
    for (const env of named) {
      const r = run(cli, env);
      expect([env, r.code]).toEqual([env, 6]);
      expect(r.err).toMatch(/port of lor-web/);
      expect(r.err).not.toContain("FETCH");
    }
  });

  it("goes to a server the environment names", () => {
    expect(run(cli, { LOR_PORT: "3857" })).toMatchObject({ code: 0, err: "FETCH POST http://127.0.0.1:3857/api/v1/intents\n" });
    expect(run(cli, { LOR_URL: "http://127.0.0.1:3999" }, ["status"])).toMatchObject({ code: 0, err: "FETCH GET http://127.0.0.1:3999/api/v1/status\n" });
  });

  it("still prints help", () => {
    expect(run(cli, {}, ["help"])).toMatchObject({ code: 0, err: "" });
  });
});

describe("the installed lor, a symlink", () => {
  it("takes the env file's server by default", () => {
    expect(run(installed, {})).toMatchObject({ code: 0, err: "FETCH POST http://127.0.0.1:04000/api/v1/intents\n" });
  });
});

// The 27 Nov 2026 nightly ran `lor log - <<EOF`, as `lor message -` allows, and logged an entry
// whose whole text was "-" (lor-2i9i).
describe("the text of lor log and lor message", () => {
  const showBody = path.join(dir, "show-body.mjs");
  writeFileSync(showBody, 'globalThis.fetch = async (url, init) => { process.stderr.write(`BODY ${init?.body}\\n`); return new Response("{}"); };\n');
  const send = (args: string[], input?: string) => {
    const r = spawnSync(process.execPath, ["--import", showBody, cli, ...args, "--thread", "t"], { encoding: "utf8", input: input ?? "", env: { ...process.env, LOR_ENV_FILE: envFile, LOR_PORT: "3857" } });
    return { code: r.status, text: r.stderr.startsWith("BODY ") ? JSON.parse(r.stderr.slice(5)).text : undefined, err: r.stderr };
  };

  it("comes from stdin when the argument is a lone -", () => {
    for (const verb of ["log", "message"]) {
      expect([verb, send([verb, "-"], "Filed two inbox entries.\nNothing else.\n")]).toMatchObject([verb, { code: 0, text: "Filed two inbox entries.\nNothing else." }]);
    }
  });

  it("is refused when stdin has nothing, and no request is made", () => {
    for (const verb of ["log", "message"]) {
      for (const input of ["", " \n"]) {
        const r = send([verb, "-"], input);
        expect([verb, r.code]).toEqual([verb, 2]);
        expect(r.err).toMatch(/stdin was empty/);
        expect(r.err).not.toContain("BODY");
      }
    }
  });

  it("is the words given otherwise, a dash among them included", () => {
    expect(send(["log", "moved", "-", "twice"])).toMatchObject({ code: 0, text: "moved - twice" });
    expect(send(["log", "one quoted note"])).toMatchObject({ code: 0, text: "one quoted note" });
    expect(send(["log"]).code).toBe(2);
  });
});

// The brief asks for its decisions itself, so its flags must not send a second message (lor-i6wd).
describe("lor task flag --quiet", () => {
  const showBody = path.join(dir, "show-flag.mjs");
  writeFileSync(showBody, 'globalThis.fetch = async (url, init) => { process.stderr.write(`BODY ${init?.body}\\n`); return new Response("{}"); };\n');
  const body = (args: string[]) => {
    const r = spawnSync(process.execPath, ["--import", showBody, cli, ...args, "--thread", "t"], { encoding: "utf8", env: { ...process.env, LOR_ENV_FILE: envFile, LOR_PORT: "3857" } });
    return JSON.parse(r.stderr.slice(5)) as Record<string, unknown>;
  };

  it("is a switch that takes no value, on a flag and on a task created flagged", () => {
    expect(body(["task", "flag", "0190", "--quiet", "Renew", "or", "cancel?"])).toEqual({ note: "Renew or cancel?", quiet: true, thread: "t" });
    expect(body(["task", "flag", "0190", "Renew or cancel?"])).toEqual({ note: "Renew or cancel?", thread: "t" });
    expect(body(["intent", "create", "--type", "task", "--title", "Pick a dentist", "--flag", "Two options", "--quiet"])).toMatchObject({ flag: "Two options", quiet: true });
  });
});

// The 2 Dec 2026 nightly read the 97 KB projects overview through `| tail` and got the first
// 64 KB: a pipe takes that much at once, and lor exited with the rest still queued (lor-hnua).
describe("output longer than a pipe holds", () => {
  const body = Array.from({ length: 5000 }, (_, i) => `- line ${i} of a long page, padded to some width`).join("\n") + "\nTHE END\n";
  const bigPage = path.join(dir, "big-page.mjs");
  writeFileSync(bigPage, `globalThis.fetch = async () => new Response(JSON.stringify({ slug: "topics/big", version: 1, head_version: 1, via: "slug", body: ${JSON.stringify(body)} }));\n`);
  const env = { ...process.env, LOR_ENV_FILE: envFile, LOR_PORT: "3857" };
  const read = ["--import", bigPage, cli, "page", "read", "topics/big"];

  it("all arrives, as markdown and as JSON", () => {
    expect(body.length).toBeGreaterThan(3 * 65536);
    const md = spawnSync(process.execPath, [...read, "--md"], { encoding: "utf8", env });
    expect(md.status).toBe(0);
    expect(md.stdout.length).toBeGreaterThan(body.length);
    expect(md.stdout.endsWith(body)).toBe(true);
    const json = spawnSync(process.execPath, read, { encoding: "utf8", env });
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout).body).toBe(body);
  });

  it("ends quietly, with its own exit code, when the reader stops early", () => {
    const r = spawnSync("bash", ["-c", '"$0" "$@" | head -c 100; echo "lor exited ${PIPESTATUS[0]}" >&2', process.execPath, ...read, "--md"], { encoding: "utf8", env });
    expect(r.stdout).toMatch(/^<!-- topics\/big/);
    expect(r.stdout.length).toBeLessThanOrEqual(100);
    expect(r.stderr).toBe("lor exited 0\n");
  });
});

describe("lor card", () => {
  // A server that reports what it was sent, and has no cards.
  const echo = path.join(dir, "echo.mjs");
  writeFileSync(echo, `globalThis.fetch = async (url, init) => {
    process.stderr.write(JSON.stringify({ method: init.method, path: new URL(url).pathname + new URL(url).search, body: init.body && JSON.parse(init.body) }) + "\\n");
    return new Response(JSON.stringify({ cards: [] }));
  };\n`);
  // T3 threads run in linked worktrees, so the repository gets one.
  const repo = path.join(dir, "astromech");
  const worktree = path.join(dir, "t3-worktree");
  const git = (...args: string[]) => spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  spawnSync("git", ["init", "-q", repo]);
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", "commit", "-q", "--allow-empty", "-m", "x");
  git("worktree", "add", "-q", "--detach", worktree);

  const send = (args: string[], o: { env?: Record<string, string>; cwd?: string; input?: string } = {}) => {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(LOR_|T3CODE_|GIT_)/.test(k)));
    const r = spawnSync(process.execPath, ["--import", echo, cli, "card", ...args], {
      encoding: "utf8", cwd: o.cwd ?? repo, input: o.input ?? "", env: { ...clean, LOR_ENV_FILE: envFile, LOR_PORT: "3857", T3CODE_THREAD_ID: "mcp:launch:a85a", ...o.env },
    });
    return { code: r.status, sent: r.stderr.startsWith("{") ? JSON.parse(r.stderr) : null, err: r.stderr };
  };
  const ADD = ["add", "--kind", "decide", "--subject", "Ship it?"];

  it("add sends the same origin key when run twice, so one card is made, and another for other words", () => {
    const first = send([...ADD, "--body", "Two options."]);
    expect(first.sent).toEqual({ method: "POST", path: "/api/v1/cards", body: {
      kind: "decide", subject: "Ship it?", body: "Two options.", links: [], source: "agent", created_by: "mcp:launch:a85a",
      project: { name: "astromech", root: realpathSync(repo) }, thread: { id: "mcp:launch:a85a" },
      origin_key: expect.stringMatching(/^agent:mcp:launch:a85a:[0-9a-f]{16}$/),
    } });
    expect(send([...ADD, "--body", "Two options."]).sent).toEqual(first.sent);
    expect(send([...ADD, "--body", "Three."]).sent.body.origin_key).not.toBe(first.sent.body.origin_key);
    expect(send([...ADD, "--key", "mine"]).sent.body).toMatchObject({ origin_key: "mine", body: "" });
  });

  it("add names the project by its main checkout from a worktree, and takes T3's ids when they are set", () => {
    const env = { T3CODE_ENVIRONMENT_ID: "env-1", T3CODE_PROJECT_ID: "p-1" };
    expect(send(ADD, { cwd: worktree, env }).sent.body).toMatchObject({
      project: { name: "astromech", root: realpathSync(repo), t3_environment_id: "env-1", t3_project_id: "p-1" }, thread: { t3_environment_id: "env-1" },
    });
    expect(send([...ADD, "--root", realpathSync(repo)], { cwd: worktree, env }).sent.body.project).toMatchObject({ t3_project_id: "p-1" });
    expect(send([...ADD, "--root", "/srv/other"], { env }).sent.body.project).toEqual({ name: "other", root: "/srv/other", t3_environment_id: "env-1" });
    expect(send(ADD, { cwd: dir })).toMatchObject({ code: 2, err: expect.stringMatching(/--project/) });
    expect(send([...ADD, "--project", "Errands"], { cwd: dir }).sent.body.project).toEqual({ name: "Errands" });
  });

  it("add reads the body from stdin or a file, keeps every link, and leaves the thread off when told", () => {
    const file = path.join(dir, "body.md");
    writeFileSync(file, "From a file\n");
    expect(send([...ADD, "-"], { input: "From stdin\n" }).sent.body.body).toBe("From stdin");
    expect(send([...ADD, "--body-file", file]).sent.body.body).toBe("From a file\n");
    expect(send([...ADD, "--link", "Draft=https://e.com/?a=b", "--link", "Item=atelier:lor/lor-1"]).sent.body.links)
      .toEqual([{ label: "Draft", url: "https://e.com/?a=b" }, { label: "Item", url: "atelier:lor/lor-1" }]);
    const loose = send([...ADD, "--no-thread"]).sent.body;
    expect(loose).toMatchObject({ created_by: "mcp:launch:a85a" });
    expect(loose.thread).toBeUndefined();
  });

  it("add refuses, before any request, what would lose words or has no writer", () => {
    for (const args of [[...ADD, "stray"], [...ADD, "--body", "x", "-"], [...ADD, "--link", "no-url"], ["add", "--subject", "x"]]) expect([args, send(args)]).toMatchObject([args, { code: 2, sent: null }]);
    expect(send(ADD, { env: { T3CODE_THREAD_ID: "" } })).toMatchObject({ code: 2, err: expect.stringMatching(/--thread/) });
  });

  it("list, show, settle and reopen reach their routes; --replied includes the settled cards replies end up on", () => {
    expect(send(["list"])).toMatchObject({ code: 3, sent: { method: "GET", path: "/api/v1/cards" } });
    expect(send(["list", "--replied"]).sent.path).toBe("/api/v1/cards?state=all&replied=1");
    expect(send(["show", "c1"]).sent.path).toBe("/api/v1/cards/c1");
    expect(send(["settle", "c1"]).sent).toMatchObject({ method: "POST", path: "/api/v1/cards/c1/state", body: { state: "settled" } });
    expect(send(["reopen", "c1"]).sent.body.state).toBe("open");
  });

  it("leaves work capture's --link a single address", () => {
    const r = spawnSync(process.execPath, ["--import", echo, cli, "work", "capture", "--link", "t3-thread://v2/x", "--thread", "t"], { encoding: "utf8", env: { ...process.env, LOR_ENV_FILE: envFile, LOR_PORT: "3857" } });
    expect(JSON.parse(r.stderr).body.source_link).toBe("t3-thread://v2/x");
  });
});

describe("scripts/ui-check.mjs", () => {
  it("refuses a base on lor-web's ports, built in or from the env file, before a browser starts", () => {
    for (const at of [":3847", ":3848", ":3849", ":4000", ":80", "", ":4002"]) {
      const r = run("scripts/ui-check.mjs", { LOR_UI_BASE: `http://localhost.${at}` }, ["tasks", path.join(dir, "out")]);
      expect([at, r.code]).toEqual([at, 3]);
      expect(r.err).toMatch(/port of lor-web/);
    }
  });
});
