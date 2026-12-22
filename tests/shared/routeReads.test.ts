import { describe, expect, it, vi } from "vitest";
import { RouteReads } from "../../src/shared/routeReads.js";
import { SubmissionComposer } from "../../src/shared/submissionComposer.js";

describe("route refreshes during a service outage", () => {
  it.each(["shell", "today", "search"])("retains the %s read across repeated failures and recovers without writing", async slot => {
    const reads = new RouteReads();
    const initial = { value: "last read", readError: false };
    // The browser hydrates a server render before its first client-side loader call.
    reads.seed(slot, "same route", initial);
    const composer = new SubmissionComposer("Fictional question");
    const send = vi.fn(async () => { throw new Error("offline"); });
    await composer.attempt({ origin: "app" }, send, true, () => "10000000-0000-4000-8000-000000000001");
    const pending = composer.getSnapshot().submission;
    for (let minute = 0; minute < 3; minute++) {
      expect(await reads.load(slot, "same route", async () => { throw new Error("offline"); }))
        .toEqual({ value: "last read", readError: true });
    }
    expect(composer.getSnapshot()).toMatchObject({ text: "Fictional question", phase: "uncertain", submission: pending });
    expect(send).toHaveBeenCalledTimes(1);
    expect(await reads.load(slot, "same route", async () => ({ value: "fresh read" })))
      .toEqual({ value: "fresh read", readError: false });
    expect(send).toHaveBeenCalledTimes(1);
    expect(composer.getSnapshot().submission).toBe(pending);
  });

  it("never substitutes a different manual day or Search query on failure", async () => {
    const reads = new RouteReads();
    reads.seed("today", "first day", { value: 1, readError: false });
    reads.seed("search", "first query", { value: 2, readError: false });
    await expect(reads.load("today", "other day", async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    await expect(reads.load("search", "other query", async () => { throw new Error("offline"); })).rejects.toThrow("offline");
  });

  it.each(["today", "search"])("protects a mounted %s result even after another key loaded", async slot => {
    const reads = new RouteReads();
    const a = { value: "open editor", readError: false };
    reads.seed(slot, "a", a);
    await reads.load(slot, "b", async () => ({ value: "second editor" }));
    // A cached view can be shown while its own refresh is pending.
    reads.seed(slot, "a", a);
    const offline = async () => { throw new Error("offline"); };
    expect(await reads.load(slot, "a", offline)).toEqual({ ...a, readError: true });
    expect(await reads.load(slot, "b", offline)).toEqual({ value: "second editor", readError: true });
    await expect(reads.load(slot, "c", offline)).rejects.toThrow("offline");
  });

  it("isolates retained data between router instances", async () => {
    const first = new RouteReads();
    first.seed("shell", "shell", { value: 1, readError: false });
    await expect(new RouteReads().load("shell", "shell", async () => { throw new Error("offline"); })).rejects.toThrow("offline");
  });

  it("does not let an older response or render replace a newer query's snapshot", async () => {
    const reads = new RouteReads();
    let resolve!: (data: { value: number }) => void;
    const old = reads.load("search", "first query", () => new Promise<{ value: number }>(r => { resolve = r; }));
    await reads.load("search", "second query", async () => ({ value: 2 }));
    resolve({ value: 1 });
    await old;
    reads.seed("search", "first query", { value: 1, readError: false });
    expect(await reads.load("search", "second query", async () => { throw new Error("offline"); }))
      .toEqual({ value: 2, readError: true });
  });
});
