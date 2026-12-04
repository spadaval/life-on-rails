#!/usr/bin/env python3
"""
PR1 (lor-tijy): Read-only 5-day passive time inference trial (2026-11-05 .. 2026-11-09).

Builds one evidence packet per day from:
  - Postgres `life_on_rails` (read-only): phone app sessions, location fixes/places,
    sleep, exercise, steps, calendar events, call logs, active goals & projects.
  - T3 SQLite `~/.t3/userdata/statev2.sqlite` (read-only): `orchestration_v2_projection_messages`
    filtered to human `role='user'` (`createdBy='user'`) — timestamps & project only,
    NEVER message bodies.
  - Local git repos under `~/projects/` (read-only, skipping symlinks/worktrees):
    commit bursts authored by Sumeet or T3 Code, explicitly marked as possibly agent-authored.

Never reads message bodies (SMS, WhatsApp, Gmail, T3 text) or `therapy/` pages.
Never writes to `time_block` or `commitment`.
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures
import datetime as dt
import json
import math
import pathlib
import re
import sqlite3
import subprocess
import sys
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/New_York")
DAYS = ["2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09"]

# Android Health Connect ExerciseSessionRecord.EXERCISE_TYPE_* codes
EXERCISE_TYPES = {
    8: "Biking",
    9: "Stationary biking",
    37: "Hiking",
    56: "Running",
    57: "Treadmill running",
    70: "Strength training",
    79: "Walking",
    81: "Weightlifting",
    83: "Yoga",
}

OWN_GIT_EMAILS = {
    "sumeet.padavala@gmail.com",
    "t3code@users.noreply.github.com",
}


def run_psql_json(sql: str) -> list[dict]:
    wrapped = f"SELECT COALESCE(json_agg(t), '[]'::json) FROM ({sql}) t;"
    res = subprocess.run(
        ["psql", "-d", "life_on_rails", "-t", "-A", "-c", wrapped],
        capture_output=True,
        text=True,
        check=True,
    )
    raw = res.stdout.strip()
    return json.loads(raw) if raw else []


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def parse_iso_local(ts: str) -> dt.datetime:
    # Handles both RFC3339 with Z/+00:00 and Postgres ISO strings
    if ts.endswith("Z"):
        ts = ts[:-1] + "+00:00"
    d = dt.datetime.fromisoformat(ts)
    if d.tzinfo is None:
        d = d.replace(tzinfo=TZ)
    return d.astimezone(TZ)


def fmt_hm(d: dt.datetime) -> str:
    return d.strftime("%H:%M")


def fmt_dur(minutes: float) -> str:
    m = int(round(minutes))
    if m < 60:
        return f"{m}m"
    h, rem = divmod(m, 60)
    return f"{h}h{rem:02d}m" if rem else f"{h}h"


def load_goals_and_projects() -> list[dict]:
    return run_psql_json("""
        SELECT p.type, p.title, p.short_title, g.title AS parent_goal
        FROM intent p
        LEFT JOIN intent_link l ON l.from_id = p.id AND l.kind = 'measures'
        LEFT JOIN intent g ON g.id = l.to_id
        WHERE p.type IN ('goal', 'project') AND p.status IN ('active', 'waiting')
        ORDER BY p.type, g.title NULLS FIRST, p.title
    """)


def load_places() -> list[dict]:
    return run_psql_json("""
        SELECT id, name, lat, lon, COALESCE(radius_m, 150) AS radius_m
        FROM entity
        WHERE kind = 'place' AND lat IS NOT NULL AND lon IS NOT NULL
        ORDER BY name
    """)


def load_observations_for_day(day: str) -> list[dict]:
    # Strictly exclude message bodies (sms, whatsapp, mail, channel)
    return run_psql_json(f"""
        SELECT
            t_start,
            t_end,
            source,
            kind,
            app,
            title,
            payload
        FROM observation
        WHERE (
            (t_start >= '{day} 00:00:00 America/New_York' AND t_start < ('{day}'::date + 1)::timestamp AT TIME ZONE 'America/New_York')
            OR (t_end IS NOT NULL AND t_end > '{day} 00:00:00 America/New_York' AND t_start < '{day} 00:00:00 America/New_York')
        )
        AND (
            kind IN ('app', 'location', 'sleep', 'exercise', 'steps', 'call')
            OR source = 'calendar'
        )
        ORDER BY t_start
    """)


def load_next_sleep(day: str) -> dict | None:
    rows = run_psql_json(f"""
        SELECT t_start, t_end, payload
        FROM observation
        WHERE kind = 'sleep'
          AND t_start >= ('{day}'::date + 1)::timestamp AT TIME ZONE 'America/New_York'
          AND t_start < (('{day}'::date + 1)::timestamp + interval '12 hours') AT TIME ZONE 'America/New_York'
        ORDER BY t_start
        LIMIT 1
    """)
    return rows[0] if rows else None


def load_t3_user_messages(day: str) -> list[dict]:
    day_start = dt.datetime.fromisoformat(f"{day}T00:00:00").replace(tzinfo=TZ)
    day_end = day_start + dt.timedelta(days=1)
    start_utc = day_start.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    end_utc = day_end.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    db_path = pathlib.Path.home() / ".t3/userdata/statev2.sqlite"
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    try:
        # NEVER select payload_json text / message bodies
        cur = con.execute(
            """
            SELECT
                m.created_at,
                COALESCE(p.title, '(No project)') AS project,
                m.thread_id
            FROM orchestration_v2_projection_messages m
            LEFT JOIN orchestration_v2_projection_threads t ON t.thread_id = m.thread_id
            LEFT JOIN projection_projects p ON p.project_id = t.project_id
            WHERE m.role = 'user'
              AND COALESCE(json_extract(m.payload_json, '$.createdBy'), 'user') = 'user'
              AND m.created_at >= ?
              AND m.created_at < ?
            ORDER BY m.created_at
            """,
            (start_utc, end_utc),
        )
        out = []
        for created_at, project, thread_id in cur.fetchall():
            ts = parse_iso_local(created_at)
            if day_start <= ts < day_end:
                out.append({"t": ts, "project": project, "thread_id": thread_id[:8]})
        return out
    finally:
        con.close()


def load_git_commits(day: str) -> list[dict]:
    day_start = dt.datetime.fromisoformat(f"{day}T00:00:00").replace(tzinfo=TZ)
    day_end = day_start + dt.timedelta(days=1)
    since = day_start.isoformat()
    until = day_end.isoformat()

    root = pathlib.Path.home() / "projects"
    commits = []
    for p in sorted(root.iterdir()):
        if p.is_symlink() or not p.is_dir() or not (p / ".git").is_dir():
            continue
        res = subprocess.run(
            [
                "git",
                "-C",
                str(p),
                "log",
                "--all",
                f"--since={since}",
                f"--until={until}",
                "--format=%H|%aI|%an|%ae",
            ],
            capture_output=True,
            text=True,
        )
        seen_hashes = set()
        for line in res.stdout.strip().splitlines():
            if not line:
                continue
            parts = line.split("|", 3)
            if len(parts) != 4:
                continue
            h, a_iso, an, ae = parts
            if h in seen_hashes or ae.lower() not in OWN_GIT_EMAILS:
                continue
            seen_hashes.add(h)
            ts = parse_iso_local(a_iso)
            if day_start <= ts < day_end:
                commits.append(
                    {
                        "t": ts,
                        "repo": p.name,
                        "author": "T3 Code" if "t3code" in ae.lower() else "Sumeet(git-config)",
                    }
                )
    commits.sort(key=lambda c: c["t"])
    return commits


def group_phone_sessions(app_rows: list[dict], day_start: dt.datetime, day_end: dt.datetime) -> tuple[list[dict], int]:
    """Group raw phone app observations into readable sessions (10m gap merge)."""
    events = []
    for r in app_rows:
        t0 = max(parse_iso_local(r["t_start"]), day_start)
        t1 = parse_iso_local(r["t_end"]) if r["t_end"] else t0
        t1 = min(max(t1, t0), day_end)
        dur = (t1 - t0).total_seconds()
        if dur <= 0:
            continue
        payload = r.get("payload") or {}
        label = r.get("title") or payload.get("label") or r.get("app") or "Unknown app"
        events.append({"t0": t0, "t1": t1, "dur": dur, "label": label, "pkg": r.get("app") or ""})

    events.sort(key=lambda e: e["t0"])
    sessions = []
    glances = 0
    cur = None
    for e in events:
        if cur is None:
            cur = {"t0": e["t0"], "t1": e["t1"], "screen_s": e["dur"], "apps": collections.Counter({e["label"]: e["dur"]})}
        elif (e["t0"] - cur["t1"]).total_seconds() <= 600:
            cur["t1"] = max(cur["t1"], e["t1"])
            cur["screen_s"] += e["dur"]
            cur["apps"][e["label"]] += e["dur"]
        else:
            if cur["screen_s"] >= 60:
                sessions.append(cur)
            else:
                glances += 1
            cur = {"t0": e["t0"], "t1": e["t1"], "screen_s": e["dur"], "apps": collections.Counter({e["label"]: e["dur"]})}
    if cur is not None:
        if cur["screen_s"] >= 60:
            sessions.append(cur)
        else:
            glances += 1
    return sessions, glances


def group_places(loc_rows: list[dict], known_places: list[dict]) -> list[dict]:
    """Map location fixes to known places or unknown coordinate clusters, collapse into stays."""
    labeled = []
    unknown_clusters: list[dict] = []

    for r in loc_rows:
        p = r.get("payload") or {}
        lat, lon = p.get("lat"), p.get("lon")
        if lat is None or lon is None:
            continue
        ts = parse_iso_local(r["t_start"])
        matched = None
        for kp in known_places:
            d = haversine_m(lat, lon, kp["lat"], kp["lon"])
            if d <= max(kp["radius_m"], 200):
                matched = kp["name"]
                break
        if matched is None:
            # Cluster unknown fixes within 250m
            for cl in unknown_clusters:
                if haversine_m(lat, lon, cl["lat"], cl["lon"]) <= 250:
                    matched = cl["label"]
                    break
            if matched is None:
                idx = len(unknown_clusters) + 1
                matched = f"Unknown place #{idx} ({lat:.4f}, {lon:.4f})"
                unknown_clusters.append({"lat": lat, "lon": lon, "label": matched})
        labeled.append({"t": ts, "place": matched})

    stays = []
    for item in labeled:
        if stays and stays[-1]["place"] == item["place"] and (item["t"] - stays[-1]["t1"]).total_seconds() <= 3600:
            stays[-1]["t1"] = item["t"]
            stays[-1]["fixes"] += 1
        else:
            stays.append({"place": item["place"], "t0": item["t"], "t1": item["t"], "fixes": 1})
    return stays


def group_t3_bursts(msgs: list[dict]) -> list[dict]:
    """Group T3 user messages into bursts per project (15m gap), keeping exact timestamps."""
    bursts = []
    for m in msgs:
        if bursts and bursts[-1]["project"] == m["project"] and (m["t"] - bursts[-1]["t1"]).total_seconds() <= 900:
            bursts[-1]["t1"] = m["t"]
            bursts[-1]["count"] += 1
            bursts[-1]["times"].append(fmt_hm(m["t"]))
        else:
            bursts.append(
                {
                    "project": m["project"],
                    "t0": m["t"],
                    "t1": m["t"],
                    "count": 1,
                    "times": [fmt_hm(m["t"])],
                }
            )
    return bursts


def group_commit_bursts(commits: list[dict]) -> list[dict]:
    """Group commits per repo into bursts (20m gap)."""
    by_repo: dict[str, list[dict]] = collections.defaultdict(list)
    for c in commits:
        by_repo[c["repo"]].append(c)

    bursts = []
    for repo, clist in by_repo.items():
        cur = None
        for c in clist:
            if cur and (c["t"] - cur["t1"]).total_seconds() <= 1200:
                cur["t1"] = c["t"]
                cur["count"] += 1
                cur["authors"][c["author"]] += 1
            else:
                if cur:
                    bursts.append(cur)
                cur = {
                    "repo": repo,
                    "t0": c["t"],
                    "t1": c["t"],
                    "count": 1,
                    "authors": collections.Counter({c["author"]: 1}),
                }
        if cur:
            bursts.append(cur)
    bursts.sort(key=lambda b: b["t0"])
    return bursts


def build_packet_markdown(day: str, goals_projects: list[dict], known_places: list[dict]) -> str:
    day_start = dt.datetime.fromisoformat(f"{day}T00:00:00").replace(tzinfo=TZ)
    day_end = day_start + dt.timedelta(days=1)
    weekday = day_start.strftime("%A")

    obs = load_observations_for_day(day)
    next_sleep = load_next_sleep(day)
    t3_msgs = load_t3_user_messages(day)
    commits = load_git_commits(day)

    app_rows = [r for r in obs if r["kind"] == "app"]
    loc_rows = [r for r in obs if r["kind"] == "location"]
    sleep_rows = [r for r in obs if r["kind"] == "sleep"]
    ex_rows = [r for r in obs if r["kind"] == "exercise"]
    step_rows = [r for r in obs if r["kind"] == "steps"]
    call_rows = [r for r in obs if r["kind"] == "call"]
    cal_rows = [r for r in obs if r["source"] == "calendar"]

    sessions, glances = group_phone_sessions(app_rows, day_start, day_end)
    stays = group_places(loc_rows, known_places)
    t3_bursts = group_t3_bursts(t3_msgs)
    commit_bursts = group_commit_bursts(commits)

    lines = [
        f"# Evidence Packet: {day} ({weekday})",
        f"Timezone: America/New_York (EST, UTC-5). Calendar day window: 00:00–24:00.",
        "",
        "## Active Goals & Projects (allowed goal/project categories)",
    ]
    for gp in goals_projects:
        if gp["type"] == "goal":
            lines.append(f"- Goal: **{gp['title']}**")
    lines.append("")
    for gp in goals_projects:
        if gp["type"] == "project":
            parent = f" (Goal: {gp['parent_goal']})" if gp["parent_goal"] else ""
            lines.append(f"- Project: **{gp['title']}**{parent}")

    lines.append("")
    lines.append("## Sleep, Exercise & Steps")
    if sleep_rows:
        for r in sleep_rows:
            t0 = parse_iso_local(r["t_start"])
            t1 = parse_iso_local(r["t_end"])
            dur_m = (t1 - t0).total_seconds() / 60.0
            stages = (r.get("payload") or {}).get("stages_min", {})
            lines.append(f"- Sleep: {fmt_hm(t0)}–{fmt_hm(t1)} ({fmt_dur(dur_m)}, stages_min={stages})")
    else:
        lines.append("- Sleep: (none recorded for this calendar day)")
    if next_sleep:
        ns0 = parse_iso_local(next_sleep["t_start"])
        ns1 = parse_iso_local(next_sleep["t_end"])
        lines.append(f"- Next night sleep (context only): {ns0.strftime('%Y-%m-%d %H:%M')}–{ns1.strftime('%H:%M')}")

    for r in ex_rows:
        t0 = parse_iso_local(r["t_start"])
        t1 = parse_iso_local(r["t_end"])
        dur_m = (t1 - t0).total_seconds() / 60.0
        et = (r.get("payload") or {}).get("exercise_type")
        ename = EXERCISE_TYPES.get(et, f"Exercise type {et}")
        lines.append(f"- Exercise: {fmt_hm(t0)}–{fmt_hm(t1)} ({fmt_dur(dur_m)}) — {ename}")

    for r in step_rows:
        cnt = (r.get("payload") or {}).get("count")
        lines.append(f"- Daily steps: {cnt}")

    lines.append("")
    lines.append("## Calendar")
    if cal_rows:
        for r in cal_rows:
            p = r.get("payload") or {}
            if p.get("all_day"):
                lines.append(f"- All-day: {r['title']}")
            else:
                t0 = parse_iso_local(r["t_start"])
                t1 = parse_iso_local(r["t_end"])
                lines.append(f"- {fmt_hm(t0)}–{fmt_hm(t1)}: {r['title']}")
    else:
        lines.append("- (no calendar events)")

    lines.append("")
    lines.append("## Phone Calls (metadata only, no message bodies)")
    if call_rows:
        for r in call_rows:
            p = r.get("payload") or {}
            t0 = parse_iso_local(r["t_start"])
            t1 = parse_iso_local(r["t_end"])
            dur_s = p.get("duration_s", 0)
            who = p.get("name") or "Unknown number"
            direction = p.get("direction", "?")
            lines.append(f"- {fmt_hm(t0)}–{fmt_hm(t1)} ({fmt_dur(dur_s / 60.0)}, {dur_s}s): {direction} call with {who}")
    else:
        lines.append("- (no calls)")

    lines.append("")
    lines.append("## Places (from phone GPS fixes; note: a place does not prove an activity)")
    if stays:
        for s in stays:
            span = f"{fmt_hm(s['t0'])}–{fmt_hm(s['t1'])}" if s["t0"] != s["t1"] else fmt_hm(s["t0"])
            lines.append(f"- {span} ({s['fixes']} fixes): {s['place']}")
    else:
        lines.append("- (no location fixes)")

    lines.append("")
    lines.append(f"## Phone App Sessions ({len(sessions)} sessions >=1m; {glances} brief glances <1m omitted)")
    if sessions:
        for s in sessions:
            top = s["apps"].most_common(4)
            top_str = ", ".join(f"{name} {fmt_dur(sec / 60.0)}" for name, sec in top if sec >= 20)
            if not top_str:
                top_str = ", ".join(f"{name} {int(sec)}s" for name, sec in top[:2])
            lines.append(f"- {fmt_hm(s['t0'])}–{fmt_hm(s['t1'])} (screen {fmt_dur(s['screen_s'] / 60.0)}): {top_str}")
    else:
        lines.append("- (no phone sessions)")

    lines.append("")
    lines.append(f"## T3 User Messages (human role='user' only, timestamps & project only, {len(t3_msgs)} messages)")
    if t3_bursts:
        for b in t3_bursts:
            span = f"{fmt_hm(b['t0'])}–{fmt_hm(b['t1'])}" if b["count"] > 1 else fmt_hm(b["t0"])
            sample_times = ", ".join(b["times"][:8]) + (f", ... (+{b['count'] - 8})" if b["count"] > 8 else "")
            lines.append(f"- {span} [{b['project']}] ({b['count']} msgs: {sample_times})")
    else:
        lines.append("- (no T3 user messages)")

    lines.append("")
    lines.append(f"## Local Git Commit Bursts ({len(commits)} commits; CAUTION: agents commit autonomously, so commits alone do NOT prove Sumeet's active hours)")
    if commit_bursts:
        for b in commit_bursts:
            span = f"{fmt_hm(b['t0'])}–{fmt_hm(b['t1'])}" if b["count"] > 1 else fmt_hm(b["t0"])
            auth = ", ".join(f"{k}:{v}" for k, v in b["authors"].most_common())
            lines.append(f"- {span} [{b['repo']}] ({b['count']} commits; {auth})")
    else:
        lines.append("- (no local commits)")

    return "\n".join(lines) + "\n"


INFERENCE_SYSTEM_PROMPT = """You are reconstructing a single calendar day (00:00–24:00, America/New_York) of Sumeet's life from passive evidence for a time-tracking accuracy trial.

RULES:
1. Cover the ENTIRE calendar day 00:00 to 24:00 with contiguous, non-overlapping spans (every span's end equals the next span's start; first starts at 00:00, last ends at 24:00).
2. Each span must have a `category` chosen from:
   - One of the active LoR Goals or Projects listed in the packet (prefer the specific Project name when evidence clearly points to a project like `Life on Rails`, `astromech (Elite Dangerous copilot)`, `T3 Code on-device dictation (Android)`, `Next cosplay (Starfleet uniform)`, `atelier` -> `Tools that run my life`, `demiurge` -> `Make and play (hobbies and side projects)`, etc.; and set `goal` to the parent goal name).
   - OR one of the 5 non-goal categories: `Work`, `Sleep`, `Leisure`, `Chores and admin`, `Travel`.
   - OR `Unknown` when evidence is absent or genuinely ambiguous.
3. Epistemic honesty is paramount:
   - `certainty` = `"observed"` ONLY when direct passive evidence proves the activity (e.g., Samsung Health sleep span, Health Connect walk/run, phone call, phone app session directly showing the activity, active human T3 user messages to a project).
   - `certainty` = `"guess"` when you infer an activity across a gap or from indirect evidence (e.g., being at Cisco Building 6 or at Home on a weekday during work hours with no personal activity -> `Work` [guess]; brief gaps between T3 messages on the same project; commuting between two locations -> `Travel` [guess]; late-night silence -> `Sleep` [guess] only if corroborated, otherwise `Unknown`).
   - `certainty` = `"unknown"` whenever `category` is `"Unknown"`.
   - NEVER fabricate certainty. Remember:
     * The work laptop (Cisco) is completely invisible to the packet.
     * Being at a place (even Home or Cisco) does NOT prove an activity.
     * Git commits may be made by autonomous agents while Sumeet is doing something else (or sleeping); NEVER infer human hours from git commits alone without corroborating human T3 messages or phone activity.
   - Whenever a span leans on one of those three caveats, explicitly note it in `caveats` (an array of strings, empty if none).
4. Aim for human-readable granularity (roughly 10–25 spans per day, merging tiny 2–5 min phone glances into the surrounding span while mentioning them in evidence, unless a distinct event like a walk or call occurred).
5. Output ONLY valid JSON matching this exact schema (no markdown fences, no commentary outside JSON):
{
  "date": "YYYY-MM-DD",
  "spans": [
    {
      "start": "HH:MM",
      "end": "HH:MM",
      "category": "string",
      "goal": "string or null",
      "certainty": "observed | guess | unknown",
      "evidence": "concise factual evidence citing timestamps from packet",
      "caveats": ["optional strings if leaning on invisible work laptop, place!=activity, or agent commits"]
    }
  ],
  "blind_spots": ["2-4 concise bullets on what the packet could not see on this specific day"]
}
"""


def run_inference(packet_md: str, model: str) -> tuple[dict, dict]:
    prompt = f"Reconstruct this day strictly following the JSON schema and rules.\n\n{packet_md}"
    res = subprocess.run(
        [
            "gemini-api",
            "generate",
            "--stdin",
            "-m",
            model,
            "--system",
            INFERENCE_SYSTEM_PROMPT,
            "--stream=false",
            "-o",
            "json",
        ],
        input=prompt,
        capture_output=True,
        text=True,
        check=True,
    )
    envelope = json.loads(res.stdout)
    usage = envelope.get("usage", {})
    text_parts = []
    for step in envelope.get("steps", []):
        if step.get("type") == "model_output":
            for c in step.get("content", []):
                if c.get("type") == "text":
                    text_parts.append(c.get("text", ""))
    raw_text = "".join(text_parts).strip()
    # Strip accidental markdown code fences if present
    raw_text = re.sub(r"^```(?:json)?\s*", "", raw_text)
    raw_text = re.sub(r"\s*```$", "", raw_text)
    parsed = json.loads(raw_text)
    return parsed, usage


def hm_to_min(hm: str) -> int:
    h, m = map(int, hm.split(":"))
    return h * 60 + m


def validate_and_metrics(account: dict, usage: dict) -> dict:
    spans = account["spans"]
    assert spans, "empty spans"
    assert spans[0]["start"] == "00:00", f"first span starts at {spans[0]['start']}"
    assert spans[-1]["end"] == "24:00", f"last span ends at {spans[-1]['end']}"

    cat_min: collections.Counter[str] = collections.Counter()
    sleep_min = 0
    waking_min = 0
    named_waking_min = 0
    observed_waking_min = 0
    guess_waking_min = 0
    unknown_waking_min = 0

    for i, sp in enumerate(spans):
        s_m = hm_to_min(sp["start"])
        e_m = hm_to_min(sp["end"])
        assert e_m > s_m, f"non-positive span {sp}"
        if i > 0:
            prev_e = hm_to_min(spans[i - 1]["end"])
            assert s_m == prev_e, f"gap/overlap between {spans[i-1]['end']} and {sp['start']}"
        dur = e_m - s_m
        cat = sp["category"]
        cert = sp["certainty"]
        cat_min[cat] += dur
        if cat == "Sleep":
            sleep_min += dur
        else:
            waking_min += dur
            if cat == "Unknown":
                unknown_waking_min += dur
            else:
                named_waking_min += dur
                if cert == "observed":
                    observed_waking_min += dur
                else:
                    guess_waking_min += dur

    return {
        "date": account["date"],
        "span_count": len(spans),
        "sleep_min": sleep_min,
        "waking_min": waking_min,
        "named_waking_min": named_waking_min,
        "observed_waking_min": observed_waking_min,
        "guess_waking_min": guess_waking_min,
        "unknown_waking_min": unknown_waking_min,
        "named_share": named_waking_min / waking_min if waking_min else 0.0,
        "observed_share": observed_waking_min / waking_min if waking_min else 0.0,
        "guess_share": guess_waking_min / waking_min if waking_min else 0.0,
        "unknown_share": unknown_waking_min / waking_min if waking_min else 0.0,
        "categories_min": dict(cat_min.most_common()),
        "tokens_input": usage.get("total_input_tokens", 0),
        "tokens_output": usage.get("total_output_tokens", 0),
        "tokens_thought": usage.get("total_thought_tokens", 0),
        "tokens_total": usage.get("total_tokens", 0),
    }


def render_draft_page(account: dict, metrics: dict, model: str) -> str:
    day = account["date"]
    weekday = dt.datetime.fromisoformat(f"{day}T00:00:00").strftime("%A")
    lines = [
        f"# Time Inference Trial — {day} ({weekday})",
        "",
        f"> **Read-only spike (`lor-tijy`).** Nothing from this page was written to `time_block` or `commitment`. "
        f"Model: `{model}` · Tokens: {metrics['tokens_total']:,} ({metrics['tokens_input']:,} in / {metrics['tokens_output']:,} out / {metrics['tokens_thought']:,} thought).",
        "",
        "## Summary",
        "",
        f"- **Waking hours:** {metrics['waking_min'] / 60:.1f}h (Sleep: {metrics['sleep_min'] / 60:.1f}h)",
        f"- **Named category share (of waking):** {metrics['named_share'] * 100:.1f}% ({metrics['named_waking_min'] / 60:.1f}h)",
        f"  - Observed: {metrics['observed_share'] * 100:.1f}% ({metrics['observed_waking_min'] / 60:.1f}h)",
        f"  - Guess: {metrics['guess_share'] * 100:.1f}% ({metrics['guess_waking_min'] / 60:.1f}h)",
        f"- **Unknown (of waking):** {metrics['unknown_share'] * 100:.1f}% ({metrics['unknown_waking_min'] / 60:.1f}h)",
        "",
        "### Hours by category",
        "",
        "| Category | Hours |",
        "| --- | ---: |",
    ]
    for cat, mins in metrics["categories_min"].items():
        lines.append(f"| {cat} | {mins / 60:.2f}h ({fmt_dur(mins)}) |")

    lines.extend([
        "",
        "## Reconstructed Day (00:00–24:00 America/New_York)",
        "",
        "| Span | Dur | Category | Certainty | Evidence & caveats |",
        "| --- | ---: | --- | --- | --- |",
    ])
    for sp in account["spans"]:
        dur = hm_to_min(sp["end"]) - hm_to_min(sp["start"])
        cat_label = sp["category"]
        if sp.get("goal") and sp["goal"] != sp["category"]:
            cat_label = f"{sp['category']} *(Goal: {sp['goal']})*"
        ev = sp["evidence"].replace("|", "\\|")
        cavs = sp.get("caveats") or []
        if cavs:
            ev += " — **Caveat:** " + "; ".join(c.replace("|", "\\|") for c in cavs)
        lines.append(f"| {sp['start']}–{sp['end']} | {fmt_dur(dur)} | {cat_label} | {sp['certainty']} | {ev} |")

    lines.extend([
        "",
        "## What the evidence packet could not see",
        "",
    ])
    for b in account.get("blind_spots", []):
        lines.append(f"- {b}")

    lines.extend([
        "",
        "---",
        "*For Sumeet (`lor-uxcl`): note which spans are wrong, misattributed, or missing so we can measure real correction rate before building nightly inference.*",
        "",
    ])
    return "\n".join(lines)


def publish_page(slug: str, title: str, body: str) -> None:
    # Check if page already exists
    check = subprocess.run(["lor", "page", "read", slug], capture_output=True, text=True)
    if check.returncode == 0:
        info = json.loads(check.stdout)
        base = str(info["version"])
        subprocess.run(
            ["lor", "page", "update", slug, "--base", base, "--note", "lor-tijy passive time inference trial"],
            input=body,
            text=True,
            check=True,
        )
    else:
        subprocess.run(
            ["lor", "page", "create", slug, "--title", title, "--note", "lor-tijy passive time inference trial"],
            input=body,
            text=True,
            check=True,
        )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", type=pathlib.Path, required=True)
    ap.add_argument("--model", default="gemini-4-hydrogen")
    ap.add_argument("--build-packets", action="store_true")
    ap.add_argument("--infer", action="store_true")
    ap.add_argument("--publish", action="store_true")
    args = ap.parse_args()

    out_dir: pathlib.Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.build_packets:
        gp = load_goals_and_projects()
        places = load_places()
        for day in DAYS:
            md = build_packet_markdown(day, gp, places)
            p = out_dir / f"packet-{day}.md"
            p.write_text(md, encoding="utf-8")
            print(f"Built {p} ({len(md)} bytes, ~{len(md)//4} est tokens)")

    if args.infer:
        def _do_day(day: str) -> dict:
            packet_md = (out_dir / f"packet-{day}.md").read_text(encoding="utf-8")
            print(f"Inferring {day} with {args.model}...", file=sys.stderr)
            account, usage = run_inference(packet_md, args.model)
            metrics = validate_and_metrics(account, usage)
            (out_dir / f"account-{day}.json").write_text(
                json.dumps({"account": account, "usage": usage, "metrics": metrics}, indent=2),
                encoding="utf-8",
            )
            draft_md = render_draft_page(account, metrics, args.model)
            (out_dir / f"draft-{day}.md").write_text(draft_md, encoding="utf-8")
            return metrics

        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
            all_metrics = list(ex.map(_do_day, DAYS))

        for metrics in all_metrics:
            print(
                f"{metrics['date']}: waking={metrics['waking_min']/60:.1f}h "
                f"named={metrics['named_share']*100:.1f}% "
                f"(obs={metrics['observed_share']*100:.1f}%, guess={metrics['guess_share']*100:.1f}%) "
                f"unknown={metrics['unknown_share']*100:.1f}% "
                f"tokens={metrics['tokens_total']:,} "
                f"(in={metrics['tokens_input']:,}, out={metrics['tokens_output']:,}, thought={metrics['tokens_thought']:,})"
            )
        (out_dir / "summary.json").write_text(json.dumps(all_metrics, indent=2), encoding="utf-8")

    if args.publish:
        for day in DAYS:
            draft_md = (out_dir / f"draft-{day}.md").read_text(encoding="utf-8")
            slug = f"drafts/time-trial/{day}"
            publish_page(slug, f"Time Inference Trial — {day}", draft_md)
            print(f"Published {slug}")


if __name__ == "__main__":
    main()
