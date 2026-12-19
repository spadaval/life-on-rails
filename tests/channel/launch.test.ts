import { rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { recordingHome } from "../fixtures/assistant-recording.js";

const mockEnv = { DATABASE_URL: "postgres:///test?host=/tmp/unused-assistant-fixture", LOR_ASSISTANT_DIR: "/missing/assistant", LOR_CHANNEL_THREAD: "fictional-inbox", LOR_T3_BIN: "/bin/false" };
vi.mock("../../src/server/env.js", () => ({ env: mockEnv }));
const { t3Handoff, t3StartThread } = await import("../../src/server/channel/channel.js");
let fixture: ReturnType<typeof recordingHome> | undefined;
afterEach(() => {
  vi.unstubAllEnvs();
  if (fixture) rmSync(fixture.home, { recursive: true, force: true });
});
function setup() {
  const f = fixture = recordingHome();
  vi.stubEnv("HOME", f.home);
  vi.stubEnv("LOR_ENV_FILE", f.envFile);
  vi.stubEnv("DATABASE_URL", "fictional-db-credential");
  vi.stubEnv("LOR_AGENT_TOKEN", "fictional-agent-token");
  vi.stubEnv("OTHER_PROVIDER_KEY", "unrelated-credential");
  mockEnv.LOR_T3_BIN = f.t3;
  writeFileSync(f.envFile, "UNRELATED_SECRET=fictional-file-secret\n");
  return f;
}
it("imports with an invalid directory and rejects only a new launch; the busy inbox still accepts once", async () => {
  const f = setup();
  mockEnv.LOR_ASSISTANT_DIR = path.join(f.home, "missing");
  await expect(t3StartThread("Fictional job", "Do this job")).rejects.toThrow("unusable LOR_ASSISTANT_DIR");
  expect(f.recordings()).toEqual([]);
  await t3Handoff("Fictional app reply");
  expect(f.recordings()).toMatchObject([{ args: ["thread", "send", "fictional-inbox", "-"], prompt: "Fictional app reply", busy: true }]);
  expect(JSON.stringify(f.recordings()[0]!.env)).not.toMatch(/fictional-db-credential|fictional-agent-token|unrelated-credential/);
});
it("uses a physical directory, prepends the current agent-page role and restores the default on empty", async () => {
  const f = setup();
  const alias = path.join(f.home, "alias");
  symlinkSync(f.destination, alias);
  mockEnv.LOR_ASSISTANT_DIR = alias;
  await expect(t3StartThread("Fictional job", "Do this job")).resolves.toBe("recording-thread");
  mockEnv.LOR_ASSISTANT_DIR = "";
  await t3StartThread("Restored job", "Do another job");
  const [moved, restored] = f.recordings();
  expect(moved).toMatchObject({ args: ["thread", "start", f.destination, "-", "--title", "Fictional job", "--json"], cwd: f.destination });
  expect(moved!.prompt).toContain("Load the `lor` skill, run `lor context --md`, and read `lor page read agent --md`");
  expect(moved!.prompt).toMatch(/\n\nDo this job$/);
  expect(JSON.stringify(moved!.env)).not.toMatch(/fictional-db-credential|fictional-agent-token|unrelated-credential/);
  expect(restored!.args[2]).toBe(f.original);
});
it("rejects an unreadable explicit env file on launch", async () => {
  setup();
  mockEnv.LOR_ASSISTANT_DIR = "";
  vi.stubEnv("LOR_ENV_FILE", "/missing/fictional.env");
  await expect(t3StartThread("Fictional job", "Do this job")).rejects.toThrow("cannot read assistant configuration");
});
it.each(["not-json", "{}"])("rejects a malformed server-launch reply %s instead of throwing from its callback", async (response) => {
  const f = setup();
  mockEnv.LOR_ASSISTANT_DIR = "";
  writeFileSync(f.t3, `#!/bin/sh\ncat >/dev/null\nprintf '%s' '${response}'\n`, { mode: 0o755 });
  await expect(t3StartThread("Fictional job", "Do this job")).rejects.toThrow("invalid response");
});
