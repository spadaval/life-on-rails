---
schema: atelier.item
schema_version: 3
id: lor-tijy
title: Can a model account for a recorded day? Five days, read by Sumeet
status: in_review
mission: null
labels:
- chain
- spike
priority: medium
blocked_by: []
implementers:
- mcp:launch:481f3c77f8f5788f27b86ed4385e8df6ec5655ae595813e2459eef25f4642d69
ready:
  by: conversion
  at: 2026-11-10T06:11:16.059957388Z
trivial: null
caused_by: null
created_at: 2026-11-10T06:11:16.059957388Z
---

## Goal

Learn whether inferring where a day went is right enough and cheap enough to build into the nightly run, before building it. For five recorded days (5 to 9 November), an agent builds one evidence packet per day and writes an account of the waking day in spans.

## Done when

- [x] For each of the five days there is an evidence packet (phone sessions, places, sleep and exercise, calendar, calls, the times Sumeet wrote to an agent in T3 and in which project, commits) and an account: spans with a category (a goal, or Work, Sleep, Leisure, Chores and admin, Travel), the evidence for each, and whether it is observed or a guess. Unknown is what is left.
- [x] The accounts are on pages Sumeet can read (`drafts/time-trial/<date>`), with nothing written to `time_block` or `commitment`.
- [x] A report gives, per day: the share of waking hours with a named category, the share marked as a guess, and the tokens the account took.
- [x] The report says what the packet could not see, and names the cheapest missing evidence.

## Scope

A script outside `src/` and pages under `drafts/`. This is a spike: nothing merges into the product, and Atelier's review applies to the report only.

## Context

- `docs/making-lor-useful.md`, "Yesterday, accounted for, as a trial", and the contract it gives for inferred time if this goes ahead.
- T3's store is `~/.t3/userdata/statev2.sqlite` (read-only; `orchestration_v2_projection_messages`, role `user`).
- The work laptop is invisible, a place does not prove an activity, and an agent's commits are not his hours. Say where an account leans on any of these.
- Message bodies and `therapy/` pages are not read.

## Report

### What was built & run

- Script: `scripts/time-trial/run_trial.py` (outside `src/`, no product code touched).
- Built one compact evidence packet per day for **2026-11-05 (Thu)** through **2026-11-09 (Mon)** (~1.6k–2.2k est. packet tokens/day) from:
  - Postgres `life_on_rails` (read-only): phone app sessions (10m-gap merged), GPS location fixes mapped to known places or unknown coordinate clusters, Samsung Health sleep & exercise & steps, Google Calendar events, and call metadata (contact/direction/duration).
  - T3 SQLite `~/.t3/userdata/statev2.sqlite` (read-only, URI `mode=ro`): `orchestration_v2_projection_messages` filtered strictly to human prompts (`role='user'` and `COALESCE(json_extract(payload_json, '$.createdBy'), 'user') = 'user'`), reading only timestamps and project names.
  - Local git repos under `~/projects/` (read-only, skipping symlinks and worktrees): commit bursts authored by Sumeet or T3 Code, explicitly tagged as possibly agent-authored.
  - **Privacy & safety verified:** Zero message bodies (SMS, WhatsApp, Gmail, T3 text) and zero `therapy/` pages were read. Zero rows were written to `time_block` (747 before and after) or `commitment` (147 before and after).
- Reconstructed each full calendar day (`00:00–24:00 America/New_York`, contiguous non-overlapping spans) with `gemini-4-hydrogen` via `gemini-api generate --stream=false -o json` (pure stateless API call, zero harness overhead).
- Published all 5 accounts to LoR wiki pages for Sumeet's review (`lor-uxcl`):
  - `drafts/time-trial/2026-11-05`
  - `drafts/time-trial/2026-11-06`
  - `drafts/time-trial/2026-11-07`
  - `drafts/time-trial/2026-11-08`
  - `drafts/time-trial/2026-11-09`

### Per-day results

Waking hours = `24h - Sleep` on each calendar day (using recorded Samsung Health sleep on Nov 6–9 and inferred overnight sleep on Nov 5 before Fold setup).

| Date | Day | Waking | Sleep | Named (% waking) | Observed | Guess | Unknown | Tokens (in / out / thought = total) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-11-05 | Thu | 15.5h | 8.5h* | **86.6%** | 74.6% | 11.9% | 13.4% | 5,178 / 3,321 / 14,107 = **22,606** |
| 2026-11-06 | Fri | 17.4h | 6.6h | **91.2%** | 61.8% | 29.3% | 8.8% | 5,256 / 3,876 / 10,964 = **20,096** |
| 2026-11-07 | Sat | 15.8h | 8.2h | **69.3%** | 34.0% | 35.3% | 30.7% | 4,920 / 3,956 / 12,785 = **21,661** |
| 2026-11-08 | Sun | 16.9h | 7.1h | **85.1%** | 82.7% | 2.4% | 14.9% | 5,786 / 3,594 / 13,769 = **23,149** |
| 2026-11-09 | Mon | 16.5h | 7.5h | **88.2%** | 54.8% | 33.4% | 11.8% | 4,259 / 4,017 / 15,016 = **23,292** |
| **5-day total / avg** | — | **82.0h** (16.4h/d) | **7.6h/d** | **84.3%** | **61.8%** | **22.5%** | **15.7%** | **5,080 / 3,753 / 13,328 = 22,161/d** (110,804 total) |

*\*Nov 5 had no Samsung Health sleep row and no phone sessions/GPS prior to 14:18/18:26 because Sumeet was migrating to the Galaxy Z Fold (`Android Switch`, `Smart Switch`, `Samsung setup wizard` 14:18–15:40).*

### Key observations

1. **Cost is trivial — well within a nightly budget.** Averaging **22,161 total tokens/day** (~5.1k input, ~3.8k output, ~13.3k thought) on `gemini-4-hydrogen` costs pennies per month. Even with 60% of tokens going to reasoning, a **30,000 tokens/day** nightly budget gives ~30% headroom over the peak day (23,292). Capping thinking tokens or omitting prose caveats for routine observed spans could cut this roughly in half (~10–12k/day).
2. **T3 human-user timestamps are the single strongest signal.** Filtering `orchestration_v2_projection_messages` to `createdBy='user'` cleanly separated 574 human prompts from 2,105 agent/subagent/delegated messages. On evenings when the phone sat idle on the desk (e.g., Fri 19:00–23:59, Sun 10:00–24:00), T3 timestamps alone captured active project work (`astromech`, `atelier`, `life-on-rails`, `t3code`).
3. **Autonomous git commits cannot be used as human hours.** On Sunday Nov 8, hundreds of commits landed across `life-on-rails`, `t3code`, `atelier`, and `agents-skills` between `02:49` and `06:44` — under both `T3 Code` and `Sumeet(git-config)` — while Samsung Health proved Sumeet was asleep (`02:36–09:43`). The model respected this warning and refused to count overnight or silent-gap commit bursts (e.g., 148 `atelier` commits on Mon `20:00–21:17`) as human time.
4. **Calibration note for the nightly contract:** The model occasionally marked long T3-bridged blocks as `observed` even when they contained 20–30m gaps between prompts (Nov 5 `10:15–13:05`) or overlapped time physically at Cisco Building 6 (Nov 9 `18:17–19:45`). Before shipping nightly inference, the prompt should enforce a stricter rule: gaps >15m between T3 prompts and any personal-project span while physically at Cisco default to `guess` (not `observed`), so `commitment` rows are only written for genuinely high-confidence spans.

### What the packet could not see

1. **Work laptop & work calendar (biggest blind spot):** Cisco work laptop activity and Cisco/Outlook meetings are completely invisible. All `Work` spans (`1h48m` Fri WFH, `3h58m` Mon at Cisco Building 6) are `guess`, and weekday daytime T3 prompts cannot distinguish quick breaks during work from WFH/PTO personal sessions.
2. **Unnamed out-of-home places:** GPS fixes landed at 1–5 unknown coordinate clusters per day (Fri `10:57–11:44`, Fri `17:34–18:04` with Google Wallet, Sat `16:44–17:00`, Mon `11:41–11:56`). Without place names or reverse-geocoding, errands, meals, and appointments stay `Unknown`.
3. **T3 `[No project]` threads & multi-project `atelier` threads:** Because only project titles (not thread titles) were included, 13 `[No project]` prompts on Sun `00:01–00:47` and 4 on Sat `23:24–23:55` fell back to generic `Tools that run my life` or `Unknown`.
4. **Offline home activities & non-T3 personal PC (`legend`) use:** Silent stretches at Home (typically 15–90m, except Saturday's 4h50m total `Unknown`) cannot distinguish meals, chores, reading, or offline breaks from non-T3 PC use (e.g., gaming/Elite Dangerous, YouTube, or direct IDE coding without T3 prompts).
5. **Call/chat/media context (by design):** Message bodies and call contents were not read, so long WhatsApp sessions (e.g., Sat 37m morning) and unknown-number calls have no topic.

### Cheapest missing evidence & verdict on a Windows/PC (`legend`) heartbeat

Ranked from cheapest/highest-leverage to most invasive:

1. **Free / zero new sensors — T3 thread titles + recurring place names:**
   - Include T3 `thread.title` (still no message bodies) to resolve `[No project]` and `atelier` threads to specific LoR projects.
   - Name the recurring GPS clusters already surfaced by `lor places` (or reverse-geocode unknown stops to venue category like restaurant/grocery/gym) to turn out-of-home `Unknown` blocks into `Chores and admin` / `Leisure` / `Body that works`.
2. **Low effort, high weekday leverage — read-only work calendar free/busy ICS feed:**
   - If Cisco permits a read-only free/busy or OOO calendar feed, it turns weekday `Work [guess]` blocks into `Work [observed]` and resolves WFH-vs-PTO ambiguity without installing anything on the work laptop.
3. **Verdict on a lightweight Windows/PC (`legend`) heartbeat: Defer for Phase 3 v1 (not worth building yet).**
   - **Why:** Across these 5 days, T3 human-user timestamps already captured the vast majority of Sumeet's personal PC hours on `legend` (84.3% weighted named waking share; 85–91% on 4 of 5 days) even when his phone was idle. Most remaining Home `Unknown` spans on Thu/Fri/Sun/Mon are 20–80m meal/wind-down gaps (`19:47–20:32` Fri, `20:00–21:17` Mon, `11:57–12:30` & `14:29–15:15` Sun) where a PC sensor would also read idle.
   - **Revisit trigger:** Build a ~50-line active-window/idle heartbeat on `legend` **only if** Sumeet's review (`lor-uxcl`) shows that Saturday's larger Home `Unknown` blocks (`13:22–14:25`, `17:50–19:16`, `23:10–24:00`) were actually active non-T3 PC sessions (e.g., Elite Dangerous, Steam, browser, direct coding) that he wants attributed instead of left `Unknown`.
