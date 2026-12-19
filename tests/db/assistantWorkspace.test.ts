import { spawnSync } from "node:child_process";
import { readdirSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { captureWork, beginWork, reserveWork, workList } from "../../src/server/work.js";
import { recordObservation } from "../../src/server/observations.js";
import { recordingHome } from "../fixtures/assistant-recording.js";
import { dbDescribe } from "./helpers.js";

let fixture: ReturnType<typeof recordingHome> | undefined;
afterEach(() => { if (fixture) rmSync(fixture.home, { recursive: true, force: true }); });

dbDescribe("assistant workspace recovery with outbound delivery disabled", () => {
  it("keeps a busy inbox, completed ticket and acknowledged mail settled across switch, process restart and rollback", async () => {
    const f = fixture = recordingHome();
    const url = process.env.LOR_TEST_DATABASE_URL!;
    const settings = { HOME: f.home, PATH: `${f.bin}:/usr/bin:/bin`, LOR_ENV_FILE: f.envFile,
      LOR_NO_JOBS: "1", DATABASE_URL: url, LOR_TEST_DATABASE_URL: url, OTHER_PROVIDER_KEY: "unrelated-process-secret" };
    const configure = (directory?: string) => writeFileSync(f.envFile, [
      `DATABASE_URL=${url}`, `LOR_TEST_DATABASE_URL=${url}`, "LOR_CHANNEL_THREAD=fictional-busy-inbox",
      `LOR_T3_BIN=${f.t3}`, "LOR_AGENT_TOKEN=fictional-file-secret", "UNRELATED_SECRET=unrelated-file-secret",
      ...(directory === undefined ? [] : [`LOR_ASSISTANT_DIR="${directory}"`]),
    ].join("\n") + "\n");
    const processRun = (command: string, args: string[], status = 0) => {
      const r = spawnSync(command, args, { env: settings, encoding: "utf8", timeout: 30_000 });
      expect(r.status, r.stderr || r.error?.message).toBe(status);
      return r;
    };
    const fresh = (command: string, ...args: string[]) => processRun(process.execPath, ["--import", f.loader, f.bridge, command, ...args]);
    configure();
    await captureWork(sql, { source_thread: "fictional-source", thread: "fictional-nightly", key: "offline-assignment",
      title: "Verify a fictional delivery", why: "Offline rehearsal", state: "ready", basis: "verification" });
    const arrival = await recordObservation(sql, {
      tStart: new Date("2026-12-19T12:00:00Z"), source: "gmail", device: "google", title: "Fictional mail",
      payload: { kind: "mail", direction: "in", gmail_id: "fictionalmail", thread_id: "fictional-mail-thread", from: "Fictional sender", entity_id: null },
    });
    await sql`INSERT INTO wake_queue (gmail_thread_id, observation_ids, first_seen, last_seen, priority)
      VALUES ('fictional-mail-thread', ${[arrival.id]}, now(), now(), true)`;

    fresh("inbox", "Fresh app reply before switch");
    expect(JSON.parse(fresh("external", "external-recorded").stdout)).toBe(true);
    configure(f.destination);
    fresh("inbox", "Fresh app reply after switch");
    fresh("dashboard", "Fresh dashboard request");
    processRun("runner/work.sh", []);
    processRun("runner/mail.sh", []);
    expect((await workList(sql))[0]).toMatchObject({ state: "done", result: "Fictional work completed" });
    expect(await sql`SELECT * FROM wake_queue`).toHaveLength(0);
    expect(f.recordings().filter((r) => r.args[1] === "start")).toMatchObject([{ cwd: f.destination }]);
    expect(f.recordings().filter((r) => r.args[0] === "exec")).toMatchObject([{ cwd: f.destination }]);

    // Each call starts a new process. Durable receipts suppress work, mail and
    // stable external IDs; fresh app sends deliberately have no retry identity.
    for (const directory of [f.destination, "", undefined]) {
      configure(directory);
      fresh("inbox", `Fresh app reply at restoration ${String(directory)}`);
      expect(JSON.parse(fresh("external", "external-recorded").stdout)).toBe(false);
      expect(JSON.parse(fresh("work", "reserve").stdout)).toEqual({ work: null });
      processRun("runner/work.sh", []);
      processRun("runner/mail.sh", []);
      expect(JSON.parse(fresh("mail", "done", arrival.id).stdout)).toEqual({ removed: 0 });
    }
    const recordings = f.recordings();
    const sends = recordings.filter((r) => r.args[1] === "send");
    expect(sends).toHaveLength(7); // five fresh app sends, one dashboard, one recorded external ID
    expect(sends.every((r) => JSON.stringify(r.args) === JSON.stringify(["thread", "send", "fictional-busy-inbox", "-"]) && r.busy)).toBe(true);
    expect(recordings.filter((r) => r.args[1] === "start")).toHaveLength(1);
    expect(recordings.filter((r) => r.args[0] === "exec")).toHaveLength(1);
    for (const r of recordings) expect(JSON.stringify(r.env)).not.toMatch(/unrelated-process-secret|unrelated-file-secret|fictional-file-secret|DATABASE_URL/);
    const [work] = await workList(sql);
    expect(work!.history.filter((h: { action?: string }) => h.action === "finish")).toHaveLength(1);
    expect(await sql`SELECT id FROM observation WHERE payload->>'wamid' = 'external-recorded'`).toHaveLength(1);

    // Separate ambiguous window: acceptance without a receipt can repeat.
    // This fixture exposes the existing gap; workspace selection cannot fix it.
    processRun(process.execPath, ["--import", f.loader, f.bridge, "ambiguous", "external-crash-window"], 42);
    expect(JSON.parse(fresh("external", "external-crash-window").stdout)).toBe(true);
    expect(JSON.parse(fresh("external", "external-crash-window").stdout)).toBe(false);
    expect(f.recordings().filter((r) => r.args[1] === "send")).toHaveLength(9);
    expect(await sql`SELECT id FROM observation WHERE payload->>'wamid' = 'external-crash-window'`).toHaveLength(1);
  }, 60_000);

  it("applies file-only selection, process precedence and empty/absent restoration to fresh server launches", () => {
    const f = fixture = recordingHome();
    const url = process.env.LOR_TEST_DATABASE_URL!;
    const launch = (directory?: string, override?: string) => {
      writeFileSync(f.envFile, [
        `DATABASE_URL=${url}`, `LOR_TEST_DATABASE_URL=${url}`, `LOR_T3_BIN=${f.t3}`,
        "LOR_AGENT_TOKEN=fictional-file-secret",
        ...(directory === undefined ? [] : [`LOR_ASSISTANT_DIR="${directory}"`]),
      ].join("\n") + "\n");
      const result = spawnSync(process.execPath, ["--import", f.loader, f.bridge, "start"], {
        encoding: "utf8", timeout: 10_000,
        env: { HOME: f.home, PATH: `${f.bin}:/usr/bin:/bin`, LOR_ENV_FILE: f.envFile, LOR_NO_JOBS: "1",
          DATABASE_URL: url, LOR_TEST_DATABASE_URL: url,
          ...(override === undefined ? {} : { LOR_ASSISTANT_DIR: override }) },
      });
      expect(result.status, result.stderr).toBe(0);
      return f.recordings().at(-1)!;
    };
    expect(launch().args[2]).toBe(f.original);
    expect(launch(f.destination).args[2]).toBe(f.destination);
    expect(launch(f.destination, f.original).args[2]).toBe(f.original);
    expect(launch(f.destination, "").args[2]).toBe(f.original);
    expect(launch("").args[2]).toBe(f.original);
    expect(launch().args[2]).toBe(f.original);
    expect(readdirSync(f.original)).toEqual([]);
    expect(readdirSync(f.destination)).toEqual([]);
    for (const recording of f.recordings()) {
      expect(recording.prompt).toContain("lor page read agent --md");
      expect(JSON.stringify(recording.env)).not.toMatch(/fictional-file-secret|DATABASE_URL/);
    }
  });

  it("refuses a stale versioned begin before a worker can bind", async () => {
    await captureWork(sql, { source_thread: "fictional-source", thread: "fictional-nightly", key: "stale-claim",
      title: "Fictional assignment", why: "Offline claim test", state: "ready", basis: "verification" });
    const ticket = (await reserveWork(sql))!;
    await expect(beginWork(sql, { ...ticket, version: ticket.version - 1, thread: "late-worker" })).rejects.toMatchObject({ code: "work-changed" });
    expect((await workList(sql))[0]).toMatchObject({ state: "running", worker_thread: null });
    await beginWork(sql, { ...ticket, thread: "accepted-worker" });
    await expect(beginWork(sql, { ...ticket, thread: "duplicate-worker" })).rejects.toMatchObject({ code: "work-changed" });
  });
});
