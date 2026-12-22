import { afterEach, describe, expect, it, vi } from "vitest";
import type { Sql } from "../../src/db/client.js";

const mockEnv = {
  LOR_VAULT_DIR: "",
  DATABASE_URL: "postgres:///test?host=/var/run/postgresql",
  LOR_CHANNEL_KEY: "",
  LOR_CHANNEL_THREAD: "",
  LOR_CHANNEL_DIR: "/tmp/lor-channel-unit-test",
  LOR_TZ: "America/New_York",
  LOR_T3_BIN: "/bin/false",
  LOR_ASSISTANT_DIR: "/tmp",
  LOR_CALENDAR_POLL_S: 300,
  LOR_CONTACTS_POLL_S: 21600,
  LOR_MAIL_POLL_S: 60,
  GOOGLE_OAUTH_CLIENT: "/nonexistent",
  GOOGLE_TOKEN_FILE: "/nonexistent",
};

vi.mock("../../src/server/env.js", () => ({ env: mockEnv }));

const { BadInput, Refused } = await import("../../src/server/errors.js");
const {
  assistantConfigured,
  channelConfigured,
  markInboxRead,
  postInbox,
  replyInbox,
  t3Handoff,
} = await import("../../src/server/channel/channel.js");

const unusedDb = {} as Sql;

describe("channel configuration and job registration", () => {
  afterEach(() => {
    mockEnv.LOR_CHANNEL_KEY = "";
    mockEnv.LOR_CHANNEL_THREAD = "";
  });

  it("distinguishes assistant thread config from WhatsApp config", () => {
    expect(assistantConfigured()).toBe(false);
    expect(channelConfigured()).toBe(false);

    mockEnv.LOR_CHANNEL_THREAD = "main-thread";
    expect(assistantConfigured()).toBe(true);
    expect(channelConfigured()).toBe(false);

    mockEnv.LOR_CHANNEL_KEY = "wa-key";
    expect(assistantConfigured()).toBe(true);
    expect(channelConfigured()).toBe(true);
  });

  it("registers channel_flags independent of WhatsApp config, and gates WhatsApp health job on channelConfigured", async () => {
    vi.resetModules();
    mockEnv.LOR_CHANNEL_KEY = "";
    mockEnv.LOR_CHANNEL_THREAD = "";
    const off = await import("../../src/server/jobs/registry.js");
    expect(off.JOBS.map((j) => j.name)).toContain("channel_flags");
    expect(off.JOBS.map((j) => j.name)).not.toContain("channel");

    vi.resetModules();
    mockEnv.LOR_CHANNEL_KEY = "wa-key";
    mockEnv.LOR_CHANNEL_THREAD = "main-thread";
    const on = await import("../../src/server/jobs/registry.js");
    expect(on.JOBS.map((j) => j.name)).toContain("channel_flags");
    expect(on.JOBS.map((j) => j.name)).toContain("channel");
  });

  it("rejects attachments and empty text on postInbox before touching the DB", async () => {
    await expect(postInbox(unusedDb, { text: "see file", thread: "t", attach: "/tmp/doc.pdf" })).rejects.toThrow(BadInput);
    await expect(postInbox(unusedDb, { text: "see file", thread: "t", attach: "/tmp/doc.pdf" })).rejects.toThrow("--whatsapp");
    await expect(postInbox(unusedDb, { text: "   ", thread: "t" })).rejects.toThrow(BadInput);
  });

  it("refuses t3Handoff and replyInbox when LOR_CHANNEL_THREAD is unset", async () => {
    await expect(t3Handoff("hello")).rejects.toThrow(Refused);
    await expect(replyInbox(unusedDb, "hello")).rejects.toThrow("LOR_CHANNEL_THREAD");
  });

  it("rejects non-UUID ids on markInboxRead and replyInbox before touching the DB", async () => {
    mockEnv.LOR_CHANNEL_THREAD = "main-thread";
    await expect(markInboxRead(unusedDb, "not-a-uuid")).rejects.toThrow(BadInput);
    await expect(replyInbox(unusedDb, "hi", "not-a-uuid", async () => {})).rejects.toThrow(BadInput);
    await expect(replyInbox(unusedDb, "   ", undefined, async () => {})).rejects.toThrow(BadInput);
  });
});
