import { beforeEach, expect, it, vi } from "vitest";
import { sql } from "../../src/db/client.js";

vi.mock("../../src/server/env.js", async (original) => {
  const real = await original<typeof import("../../src/server/env.js")>();
  return { ...real, env: { ...real.env, LOR_CHANNEL_KEY: "key", LOR_CHANNEL_THREAD: "main-thread" } };
});

const { env } = await import("../../src/server/env.js");
const { withClock } = await import("../../src/server/clock.js");
const { phoneWatch } = await import("../../src/server/phoneWatch.js");
import type { ChannelPort, Outbound } from "../../src/server/channel/client.js";
import { dbDescribe } from "./helpers.js";

// The test database's zone is America/Los_Angeles (UTC-8 in November), and the waking day is 08:00 to 22:00.
const local = (ymd: string, hm: string) => new Date(`${ymd}T${hm}:00-08:00`);

const arrived = (at: Date) => sql`
  INSERT INTO observation (id, t_start, t_end, device, source, ingested_at)
  VALUES (gen_random_uuid(), ${at}, ${at}, 'phone', 'android', ${at})`;

function fake(fail = false) {
  const sent: string[] = [];
  let attempts = 0;
  const port: ChannelPort = {
    updates: async () => null,
    send: async (_to, m: Outbound) => {
      attempts++;
      // Delivered, and then the answer is lost: the worst case for a retry.
      if (fail) throw new Error("timed out");
      if (m.type === "text") sent.push(m.text);
      return `wamid.out${attempts}`;
    },
    markRead: async () => {},
    upload: async () => "media-1",
    download: async () => new Uint8Array(),
  };
  return { port, sent, attempts: () => attempts };
}

const at = (now: Date, port: ChannelPort) => withClock(now, () => phoneWatch(sql, port));

const links = () => sql<{ state: string; since: string; messaged: boolean | null }[]>`
  SELECT payload->>'state' AS state, payload->>'since' AS since, (payload->>'messaged')::boolean AS messaged
  FROM observation WHERE source = 'system' AND kind = 'phone_link' ORDER BY ingested_at, id`;

const outbound = () => sql<{ text: string; thread: string }[]>`
  SELECT payload->>'text' AS text, payload->>'thread' AS thread FROM observation
  WHERE kind = 'channel' AND payload->>'direction' = 'out'`;

dbDescribe("the phone watch", () => {
  beforeEach(async () => {
    env.LOR_CHANNEL_KEY = "key";
    await sql`INSERT INTO sync_cursor (name, token, updated_at) VALUES ('channel_recipient', 'user:1', now())
      ON CONFLICT (name) DO UPDATE SET token = EXCLUDED.token`;
  });

  it("says nothing about a phone that never reported, or one that reported lately", async () => {
    const f = fake();
    expect(await at(local("2026-11-20", "12:00"), f.port)).toMatchObject({ state: "never", messaged: false });
    await arrived(local("2026-11-20", "11:00"));
    expect(await at(local("2026-11-20", "12:59"), f.port)).toMatchObject({ state: "reporting", recorded: false, messaged: false });
    expect(f.attempts()).toBe(0);
    expect(await links()).toHaveLength(0);
  });

  it("sends one message for a silence in waking hours, and nothing on later runs", async () => {
    const f = fake();
    await arrived(local("2026-11-20", "11:00"));
    expect(await at(local("2026-11-20", "13:05"), f.port)).toEqual({ state: "quiet", recorded: true, messaged: true });
    expect(f.sent).toEqual(["LoR has had no phone data since 11:00 AM. Check that Tailscale is on on the phone."]);
    expect(await outbound()).toEqual([{ text: f.sent[0], thread: "lor:phone" }]);
    expect(await links()).toEqual([{ state: "quiet", since: "2026-11-20T19:00:00.000Z", messaged: true }]);

    expect(await at(local("2026-11-20", "13:10"), f.port)).toEqual({ state: "quiet", recorded: false, messaged: false, held: "already" });
    // Still silent two days on: this silence has had its message.
    expect(await at(local("2026-11-22", "13:10"), f.port)).toMatchObject({ messaged: false, held: "already" });
    expect(f.attempts()).toBe(1);
    expect(await links()).toHaveLength(1);
  });

  it("holds a silence found at night until the day starts, and names the day it began", async () => {
    const f = fake();
    await arrived(local("2026-11-20", "21:30"));
    expect(await at(local("2026-11-21", "00:30"), f.port)).toEqual({ state: "quiet", recorded: true, messaged: false, held: "asleep" });
    expect(await at(local("2026-11-21", "07:55"), f.port)).toMatchObject({ recorded: false, held: "asleep" });
    expect(f.attempts()).toBe(0);
    expect(await links()).toEqual([{ state: "quiet", since: "2026-11-21T05:30:00.000Z", messaged: false }]);

    expect(await at(local("2026-11-21", "08:00"), f.port)).toMatchObject({ messaged: true });
    expect(f.sent).toEqual(["LoR has had no phone data since 9:30 PM on Fri 20 Nov. Check that Tailscale is on on the phone."]);
  });

  it("records the return once and sends nothing for it", async () => {
    const f = fake();
    await arrived(local("2026-11-20", "11:00"));
    await at(local("2026-11-20", "13:05"), f.port);
    await arrived(local("2026-11-20", "15:00"));
    await arrived(local("2026-11-20", "15:15"));
    expect(await at(local("2026-11-20", "15:20"), f.port)).toEqual({ state: "reporting", recorded: true, messaged: false });
    expect(await at(local("2026-11-20", "15:25"), f.port)).toEqual({ state: "reporting", recorded: false, messaged: false });
    expect((await links()).map((l) => l.state)).toEqual(["quiet", "back"]);
    const [back] = await sql<{ back: string; t_start: Date }[]>`
      SELECT payload->>'back' AS back, t_start FROM observation WHERE kind = 'phone_link' AND payload->>'state' = 'back'`;
    expect(back!.back).toBe("2026-11-20T23:00:00.000Z");
    expect(back!.t_start.toISOString()).toBe("2026-11-20T23:00:00.000Z");
    expect(f.attempts()).toBe(1);
  });

  it("places the return at the first arrival after the silence, with the database's microseconds", async () => {
    const f = fake();
    // What production writes: now(), to the microsecond. Read back through a Date it is 19:00:00.123Z.
    await sql`INSERT INTO observation (id, t_start, t_end, device, source, ingested_at)
      VALUES (gen_random_uuid(), '2026-11-20T19:00:00Z', '2026-11-20T19:00:00Z', 'phone', 'android', '2026-11-20T19:00:00.123456Z')`;
    await at(new Date("2026-11-20T21:05:00Z"), f.port);
    await arrived(new Date("2026-11-20T23:00:00Z"));
    await at(new Date("2026-11-20T23:05:00Z"), f.port);
    const [back] = await sql<{ back: string; t_start: Date }[]>`
      SELECT payload->>'back' AS back, t_start FROM observation WHERE kind = 'phone_link' AND payload->>'state' = 'back'`;
    expect(back!.back).toBe("2026-11-20T23:00:00.000Z");
    expect(back!.t_start.toISOString()).toBe("2026-11-20T23:00:00.000Z");
  });

  it("records a return that no pass saw, when the phone is silent again by the next one", async () => {
    const f = fake();
    await arrived(local("2026-11-20", "11:00"));
    await at(local("2026-11-20", "13:05"), f.port);
    // LoR is down while the phone reports once and goes silent again.
    await arrived(local("2026-11-20", "15:00"));
    expect(await at(local("2026-11-20", "17:05"), f.port)).toEqual({ state: "quiet", recorded: true, messaged: false, held: "daily-cap" });
    await at(local("2026-11-20", "17:10"), f.port);
    expect(await links()).toEqual([
      { state: "quiet", since: "2026-11-20T19:00:00.000Z", messaged: true },
      { state: "back", since: "2026-11-20T19:00:00.000Z", messaged: null },
      { state: "quiet", since: "2026-11-20T23:00:00.000Z", messaged: false },
    ]);
    expect(f.attempts()).toBe(1);
  });

  it("records a second silence inside 24 hours without a message, and sends it once the 24 hours are up", async () => {
    const f = fake();
    await arrived(local("2026-11-20", "09:00"));
    await at(local("2026-11-20", "11:05"), f.port);
    await arrived(local("2026-11-20", "15:00"));
    await at(local("2026-11-20", "15:05"), f.port);

    expect(await at(local("2026-11-20", "17:05"), f.port)).toEqual({ state: "quiet", recorded: true, messaged: false, held: "daily-cap" });
    expect(await at(local("2026-11-21", "11:00"), f.port)).toMatchObject({ held: "daily-cap" });
    expect(f.attempts()).toBe(1);
    expect((await links()).map((l) => [l.state, l.messaged])).toEqual([["quiet", true], ["back", null], ["quiet", false]]);

    expect(await at(local("2026-11-21", "11:10"), f.port)).toMatchObject({ messaged: true });
    expect(f.sent[1]).toBe("LoR has had no phone data since 3:00 PM on Fri 20 Nov. Check that Tailscale is on on the phone.");
    expect(f.attempts()).toBe(2);
  });

  it("tries a failing send once for a silence, counts it toward the 24 hours, and does not fail the job", async () => {
    const f = fake(true);
    await arrived(local("2026-11-20", "11:00"));
    expect(await at(local("2026-11-20", "13:05"), f.port)).toEqual({ state: "quiet", recorded: true, messaged: true, held: "send-failed" });
    expect(await at(local("2026-11-20", "13:10"), f.port)).toMatchObject({ messaged: false, held: "already" });
    expect(await at(local("2026-11-20", "13:15"), f.port)).toMatchObject({ messaged: false, held: "already" });
    expect(f.attempts()).toBe(1);

    await arrived(local("2026-11-20", "15:00"));
    await at(local("2026-11-20", "15:05"), f.port);
    expect(await at(local("2026-11-20", "17:05"), f.port)).toMatchObject({ held: "daily-cap" });
    expect(f.attempts()).toBe(1);
  });

  it("records the silence with the channel off, and calls nothing", async () => {
    env.LOR_CHANNEL_KEY = "";
    const f = fake();
    await arrived(local("2026-11-20", "11:00"));
    expect(await at(local("2026-11-20", "13:05"), f.port)).toEqual({ state: "quiet", recorded: true, messaged: false, held: "channel-off" });
    expect(f.attempts()).toBe(0);
    expect(await links()).toEqual([{ state: "quiet", since: "2026-11-20T19:00:00.000Z", messaged: false }]);
  });
});
