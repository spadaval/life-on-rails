import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { deviceCapture, deviceSearch } from "../../src/server/device.js";
import { env } from "../../src/server/env.js";
import { find } from "../../src/server/find.js";
import { createIntent, linkIntents } from "../../src/server/intents.js";
import { upsertEntity } from "../../src/server/memory/entities.js";
import { addDays, localYmd } from "../../src/shared/localTime.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };

dbDescribe("find or act (lor-uh4l)", () => {
  it("finds what exists with what each can do, and writes nothing", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Health" }, ui);
    const gym = await createIntent(sql, { type: "project", title: "Gym routine" }, ui);
    await linkIntents(sql, { fromId: gym.id, toId: goal.id, kind: "measures" }, ui);
    await createIntent(sql, { type: "habit", title: "Gym stretch" }, ui);
    await createIntent(sql, { type: "task", title: "Renew gym card", assignee: "agent" }, ui);
    await upsertEntity(sql, { kind: "person", name: "Gymnast Gina" });
    const before = await sql`SELECT count(*)::int AS n FROM intent`;

    const all = await find(sql, "gym");
    expect(all.verb).toBeNull();
    const byTitle = Object.fromEntries(all.hits.map((h) => [h.title, h]));
    expect(byTitle["Gym routine"]).toMatchObject({ kind: "project", actions: ["start", "open"], sub: "project · Health", path: `/goals?id=${gym.id}` });
    expect(byTitle["Gym stretch"]).toMatchObject({ kind: "habit", actions: ["log", "open"] });
    expect(byTitle["Renew gym card"]).toMatchObject({ kind: "task", actions: ["open"] });
    expect(byTitle["Gymnast Gina"]).toMatchObject({ kind: "person", actions: ["open"] });
    expect(all.capture).toMatchObject({ title: "gym", due: null });
    expect(all.ask).toBe("gym");
    expect(await sql`SELECT count(*)::int AS n FROM intent`).toEqual(before);
  });

  it("keeps what a verb can act on, and gives choices rather than picking one", async () => {
    await createIntent(sql, { type: "project", title: "Piano practice" }, ui);
    await createIntent(sql, { type: "task", title: "Tune the piano" }, ui);
    await createIntent(sql, { type: "habit", title: "Piano scales" }, ui);
    const start = await find(sql, "start piano");
    expect(start).toMatchObject({ verb: "start", term: "piano", choices: true });
    expect(start.hits.map((h) => h.title).sort()).toEqual(["Piano practice", "Tune the piano"]);
    const log = await find(sql, "log piano");
    expect(log).toMatchObject({ verb: "log", choices: false });
    expect(log.hits.map((h) => h.title)).toEqual(["Piano scales"]);
    // Nothing can be logged: what was found stays, with its own actions, and is no choice.
    const none = await find(sql, "log tune");
    expect(none).toMatchObject({ verb: "log", fits: false, choices: false });
    expect(none.hits.map((h) => [h.title, h.actions])).toEqual([["Tune the piano", ["start", "open"]]]);
  });

  it("reads a date and a parent in the words Add would save, and the device saves them", async () => {
    const today = localYmd(env.LOR_TZ, new Date());
    const home = await createIntent(sql, { type: "project", title: "Home" }, ui);
    const found = await deviceSearch("add call the plumber tomorrow #Home");
    expect(found.capture).toEqual({ title: "call the plumber", due: addDays(today, 1), parentId: home.id, parentName: "Home" });

    await deviceCapture({ kind: "task", text: found.capture!.title, due: found.capture!.due, parent_id: found.capture!.parentId, device: "test-phone" });
    const [t] = await sql<{ due: string; parent: string }[]>`
      SELECT to_char(i.due_at AT TIME ZONE ${env.LOR_TZ}, 'YYYY-MM-DD') AS due, l.to_id AS parent
      FROM intent i JOIN intent_link l ON l.from_id = i.id WHERE i.title = 'call the plumber'`;
    expect(t).toEqual({ due: addDays(today, 1), parent: home.id });
    await expect(deviceCapture({ kind: "task", text: "Bad date", due: "tomorrow" })).rejects.toThrow();
  });

  it("offers a question for the agent, not a task, when the words start with ask", async () => {
    expect(await deviceSearch("ask what is due friday")).toMatchObject({ verb: "ask", capture: null, ask: "what is due friday" });
  });

  it("finds nothing for an empty query or a verb alone", async () => {
    expect(await deviceSearch("")).toMatchObject({ hits: [], capture: null, ask: null });
    expect((await deviceSearch(null)).hits).toEqual([]);
  });
});
