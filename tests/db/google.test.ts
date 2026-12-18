import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { calendarDay } from "../../src/server/calendarDay.js";
import { syncCalendars } from "../../src/server/google/calendarSync.js";
import { type CalendarPort, GCalendar, GEvent } from "../../src/server/google/client.js";
import { dbDescribe } from "./helpers.js";

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../google/fixtures/${name}.json`, import.meta.url), "utf8")) as { items: Record<string, unknown>[] };

const NOW = new Date("2026-10-14T18:00:00Z");

function calendarPort(events: Record<string, unknown>[], calendars = fixture("calendarList").items): CalendarPort {
  return {
    listCalendars: async () => calendars.map((c) => GCalendar.parse(c)),
    listEvents: async (calendarId) => (calendarId === "owner@example.com" ? events.map((e) => GEvent.parse(e)) : []),
  };
}

dbDescribe("calendar poll", () => {
  it("mirrors events, records one observation each, and writes nothing on a second identical poll", async () => {
    const items = fixture("events-primary").items;
    const first = await syncCalendars(sql, calendarPort(items), NOW);
    expect(first).toMatchObject({ calendars: 3, events: 9, changed: 9, cancelled: 0, errors: [] });
    const [counts] = await sql<{ events: number; obs: number }[]>`
      SELECT (SELECT count(*)::int FROM google_event) AS events,
             (SELECT count(*)::int FROM observation WHERE source = 'calendar') AS obs`;
    expect(counts).toEqual({ events: 9, obs: 9 });

    const stamp = await sql<{ updated_at: Date }[]>`SELECT max(updated_at) AS updated_at FROM google_event`;
    const second = await syncCalendars(sql, calendarPort(items), new Date(NOW.getTime() + 300_000));
    expect(second).toMatchObject({ events: 9, changed: 0, cancelled: 0 });
    const after = await sql<{ updated_at: Date }[]>`SELECT max(updated_at) AS updated_at FROM google_event`;
    expect(after[0]!.updated_at.getTime()).toBe(stamp[0]!.updated_at.getTime());
  });

  it("a moved event is an update, and an event that stops arriving is cancelled", async () => {
    const items = fixture("events-primary").items;
    await syncCalendars(sql, calendarPort(items), NOW);
    const moved = items
      .filter((e) => e.id !== "hold1")
      .map((e) => (e.id === "dentist1" ? { ...e, start: { dateTime: "2026-10-14T16:00:00-07:00" }, end: { dateTime: "2026-10-14T17:00:00-07:00" } } : e));
    const stats = await syncCalendars(sql, calendarPort(moved), NOW);
    expect(stats).toMatchObject({ changed: 1, cancelled: 1 });
    const rows = await sql<{ event_id: string; status: string; t_start: Date }[]>`
      SELECT event_id, status, t_start FROM google_event WHERE event_id IN ('dentist1', 'hold1') ORDER BY event_id`;
    expect(rows.map((r) => [r.event_id, r.status, r.t_start.toISOString()])).toEqual([
      ["dentist1", "confirmed", "2026-10-14T23:00:00.000Z"],
      ["hold1", "cancelled", "2026-10-14T20:00:00.000Z"],
    ]);
    const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM google_event`;
    expect(n!.n).toBe(9);
  });

  it("stores who else attended, so meetings count toward last in touch", async () => {
    await syncCalendars(sql, calendarPort(fixture("events-primary").items), NOW);
    const [e] = await sql<{ attendees: string[] }[]>`SELECT attendees FROM google_event WHERE event_id = 'standup_20261014T160000Z'`;
    expect(e!.attendees).toEqual(["priya@example.com"]); // the owner's own entry is left out
  });

  it("stores what decides fill: RSVP, free/busy, and event type", async () => {
    await syncCalendars(sql, calendarPort(fixture("events-primary").items), NOW);
    const rows = await sql<{ event_id: string; self_response: string | null; transparency: string; event_type: string }[]>`
      SELECT event_id, self_response, transparency, event_type FROM google_event
      WHERE event_id IN ('declined1', 'free1', 'focus1') ORDER BY event_id`;
    expect(rows).toEqual([
      { event_id: "declined1", self_response: "declined", transparency: "opaque", event_type: "default" },
      { event_id: "focus1", self_response: null, transparency: "opaque", event_type: "focusTime" },
      { event_id: "free1", self_response: null, transparency: "transparent", event_type: "default" },
    ]);
  });

  it("an unticked calendar's events stop counting", async () => {
    const items = fixture("events-primary").items;
    await syncCalendars(sql, calendarPort(items), NOW);
    const withoutPrimary = fixture("calendarList").items.filter((c) => c.id !== "owner@example.com");
    const stats = await syncCalendars(sql, calendarPort(items, withoutPrimary), NOW);
    expect(stats.cancelled).toBe(9);
    const later = new Date("2026-10-18T18:00:00Z");
    await syncCalendars(sql, calendarPort(items, withoutPrimary), later);
    expect((await calendarDay(sql, "2026-10-18", later)).source.status).toBe("current");
    expect(await sql`SELECT event_id FROM google_event`).toHaveLength(9);

    await syncCalendars(sql, calendarPort([], []), later);
    expect((await calendarDay(sql, "2026-10-18", later)).source.status).toBe("unavailable");
    await syncCalendars(sql, calendarPort([]), later);
    expect((await calendarDay(sql, "2026-10-18", later)).source.status).toBe("current");
  });
});
