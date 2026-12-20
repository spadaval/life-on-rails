import { userInfo } from "node:os";
import postgres from "postgres";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { checkConnection } from "../scripts/page-archive.js";

const mocks = vi.hoisted(() => ({ connect: vi.fn(), lstat: vi.fn(), realpath: vi.fn(), randomBytes: vi.fn() }));
vi.mock("postgres", () => ({ default: mocks.connect }));
vi.mock("node:fs/promises", async (original) => ({ ...await original<typeof import("node:fs/promises")>(), lstat: mocks.lstat, realpath: mocks.realpath }));
vi.mock("node:crypto", async (original) => ({ ...await original<typeof import("node:crypto")>(), randomBytes: mocks.randomBytes }));

const opts = { host: "/synthetic/socket", database: "fixture_test", port: 5432 };
let actual: { name: string; address: string | null; port: string; pid: number; sockets: string | null };
let peerIdentity: Omit<typeof actual, "sockets">;
let observations: boolean[], held: boolean;
const tx = vi.fn(), probe = vi.fn(), begin = vi.fn(), end = vi.fn();
const verify = () => checkConnection(tx as unknown as postgres.TransactionSql, opts);
beforeEach(() => {
  vi.clearAllMocks();
  actual = { name: opts.database, address: null, port: "5432", pid: 101, sockets: null };
  peerIdentity = { ...actual, pid: 202 };
  observations = [false, true]; held = true;
  mocks.lstat.mockResolvedValue({ isSocket: () => true });
  mocks.realpath.mockImplementation(async (s: string) => s);
  mocks.randomBytes.mockReturnValue(Buffer.from("fedcba9887654321", "hex"));
  tx.mockImplementation(async (sql: TemplateStringsArray) => sql.join("").includes("pg_try_advisory") ? [{ held }] : [actual]);
  probe.mockImplementation(async (sql: TemplateStringsArray) => sql.join("").includes("pg_locks") ? [{ held: observations.shift() }] : [peerIdentity]);
  begin.mockImplementation(async (_mode: string, callback: (sql: typeof probe) => Promise<void>) => callback(probe));
  end.mockResolvedValue(undefined);
  mocks.connect.mockReturnValue({ begin, end });
});
afterEach(() => { vi.unstubAllEnvs(); });

it("uses a separate explicit read-only peer and a fresh transaction lock, with exact PID, DB and unsigned key matching", async () => {
  vi.stubEnv("PGHOST", "/unrelated"); vi.stubEnv("PGPORT", "1"); vi.stubEnv("PGUSER", "unrelated");
  await verify();
  expect(mocks.lstat).toHaveBeenCalledWith("/synthetic/socket/.s.PGSQL.5432");
  expect(mocks.connect).toHaveBeenCalledWith(expect.objectContaining({ ...opts, username: userInfo().username,
    ssl: false, max: 1, prepare: false, fetch_types: false, connection: expect.objectContaining({ default_transaction_read_only: true }) }));
  expect(begin).toHaveBeenCalledWith("read only", expect.any(Function));
  expect(tx.mock.calls[1]!.slice(1)).toEqual([-19088744, -2023406815]);
  expect(tx.mock.calls[1]![0].join("")).toContain("pg_try_advisory_xact_lock_shared");
  for (const call of probe.mock.calls.slice(1)) {
    expect(call.slice(1)).toEqual([101, 4275878552, 2271560481]);
    expect(call[0].join("")).toContain("datname = current_database()");
    expect(call[0].join("")).toContain("objsubid = 2 AND mode = 'ShareLock' AND granted");
  }
  expect(probe).toHaveBeenCalledTimes(3); expect(end).toHaveBeenCalledTimes(1);
  observations = [false, true];
  mocks.randomBytes.mockReturnValue(Buffer.from("0123456789abcdef", "hex"));
  await verify(); expect(mocks.randomBytes).toHaveBeenCalledTimes(2);
  expect(tx.mock.calls[3]!.slice(1)).not.toEqual(tx.mock.calls[1]!.slice(1));
});

it("refuses a different server even with matching database, port and recycled backend PID", async () => {
  observations = [false, false];
  await expect(verify()).rejects.toThrow("socket identity mismatch");
  expect(tx).toHaveBeenCalledTimes(2); expect(end).toHaveBeenCalledTimes(1);
});

it("refuses a stale signal before asking the inspected backend to acquire it", async () => {
  observations = [true];
  await expect(verify()).rejects.toThrow("socket identity mismatch");
  expect(tx).toHaveBeenCalledTimes(1); expect(end).toHaveBeenCalledTimes(1);
});

it("refuses lock contention without waiting or retrying", async () => {
  held = false;
  await expect(verify()).rejects.toThrow("socket identity mismatch");
  expect(probe).toHaveBeenCalledTimes(2); expect(tx).toHaveBeenCalledTimes(2); expect(end).toHaveBeenCalledTimes(1);
});

it.each(["name", "address", "port", "pid"] as const)("refuses peer %s mismatch and closes its connection", async (field) => {
  if (field === "name") peerIdentity.name = "other_test";
  if (field === "address") peerIdentity.address = "127.0.0.1";
  if (field === "port") peerIdentity.port = "5433";
  if (field === "pid") peerIdentity.pid = actual.pid;
  await expect(verify()).rejects.toThrow("connection identity mismatch");
  expect(tx).toHaveBeenCalledTimes(1); expect(end).toHaveBeenCalledTimes(1);
});

it.each(["name", "address", "port"] as const)("refuses inspected %s mismatch before opening a peer", async (field) => {
  if (field === "name") actual.name = "other_test";
  if (field === "address") actual.address = "127.0.0.1";
  if (field === "port") actual.port = "5433";
  await expect(verify()).rejects.toThrow("connection identity mismatch");
  expect(mocks.connect).not.toHaveBeenCalled();
});

it("rejects socket-file links and regular files before any SQL", async () => {
  mocks.lstat.mockResolvedValue({ isSocket: () => false });
  await expect(verify()).rejects.toThrow("socket identity mismatch");
  expect(tx).not.toHaveBeenCalled(); expect(mocks.connect).not.toHaveBeenCalled();
});

it("keeps visible directory checks, including directory aliases, without opening a peer", async () => {
  actual.sockets = "/canonical/socket, @abstract, /gone";
  mocks.realpath.mockImplementation(async (s: string) => {
    if (s === "/gone") throw Object.assign(new Error("missing"), { code: "ENOENT" });
    return s === opts.host ? "/canonical/socket" : s;
  });
  await verify(); expect(mocks.connect).not.toHaveBeenCalled();
  actual.sockets = "/other/socket";
  await expect(verify()).rejects.toThrow("socket identity mismatch");
  expect(mocks.connect).not.toHaveBeenCalled();
});

it("does not turn unexpected settings, filesystem or probe errors into permission fallbacks", async () => {
  const denied = Object.assign(new Error("denied"), { code: "42501" });
  tx.mockRejectedValueOnce(denied);
  await expect(verify()).rejects.toBe(denied); expect(mocks.connect).not.toHaveBeenCalled();
  actual.sockets = opts.host;
  const inaccessible = Object.assign(new Error("inaccessible"), { code: "EACCES" });
  mocks.realpath.mockRejectedValueOnce(inaccessible);
  await expect(verify()).rejects.toBe(inaccessible); expect(mocks.connect).not.toHaveBeenCalled();
  actual.sockets = null; probe.mockRejectedValueOnce(denied);
  await expect(verify()).rejects.toBe(denied); expect(end).toHaveBeenCalledTimes(1);
});
