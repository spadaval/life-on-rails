import { describe, expect, it } from "vitest";
import { actionsFor, splitVerb } from "../../src/shared/find.js";

describe("splitVerb", () => {
  it("splits a leading action word off the term", () => {
    expect(splitVerb("start gym")).toEqual({ verb: "start", term: "gym" });
    expect(splitVerb("  Log  meditate ")).toEqual({ verb: "log", term: "meditate" });
    expect(splitVerb("add call the dentist friday")).toEqual({ verb: "add", term: "call the dentist friday" });
    expect(splitVerb("ask: what is due")).toEqual({ verb: "ask", term: "what is due" });
  });

  it("searches for everything when the first word is no verb, or the verb stands alone", () => {
    expect(splitVerb("gym")).toEqual({ verb: null, term: "gym" });
    expect(splitVerb("start")).toEqual({ verb: null, term: "start" });
    expect(splitVerb("starting line")).toEqual({ verb: null, term: "starting line" });
    expect(splitVerb("")).toEqual({ verb: null, term: "" });
  });
});

describe("actionsFor", () => {
  it("offers a timer on open goals, projects and the owner's tasks, a log on habits, and open on everything", () => {
    expect(actionsFor("project", "active", "owner")).toEqual(["start", "open"]);
    expect(actionsFor("goal", "waiting", "owner")).toEqual(["start", "open"]);
    expect(actionsFor("task", "active", "owner")).toEqual(["start", "open"]);
    expect(actionsFor("habit", "active", "owner")).toEqual(["log", "open"]);
    expect(actionsFor("person")).toEqual(["open"]);
    expect(actionsFor("note")).toEqual(["open"]);
  });

  it("only opens what is closed and the agent's tasks", () => {
    expect(actionsFor("task", "done", "owner")).toEqual(["open"]);
    expect(actionsFor("task", "active", "agent")).toEqual(["open"]);
    expect(actionsFor("habit", "paused", "owner")).toEqual(["open"]);
    expect(actionsFor("metric", "active", "owner")).toEqual(["open"]);
  });
});
