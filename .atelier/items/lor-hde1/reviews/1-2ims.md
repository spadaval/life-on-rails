---
schema: atelier.review
schema_version: 3
round: 1
commit: 024a6781f31492112f6ed27fba3e2dbbc3ad7c96
reviewers:
- thread:delegated-task:command%3Amcp%3A71318c4f-708b-43f9-8d58-e22e2c4d32c4%3Adelegate-task%3A6890ea1f-6266-4344-bd35-8bef66d50030
model: claude-opus-5-5
verdict: conditional
created_at: 2026-12-12T18:16:12.988331264Z
---

## Summary

I read the whole diff at 024a6781: the server reads (`deviceHome().focus`, `logged_today` in `habitEvidence.ts`, `activeGoals`), the new `POST /device/habit`, the dashboard's Today and `/?view=time` Time view, `TimeThis` and `TimerProvider`, the Goals page start buttons, the Kotlin `DayFocus` wire type, `FocusView.kt`, `LorPanelView.kt`, `TodayView.kt`, `DayApp.kt`, `MainActivity.kt`, `LorWrites.habit`, the Agent page folding, and the spec and AGENTS.md text.

I ran `pnpm test` (279 passed) and `pnpm test:db` (182 passed) in the item's worktree. `pnpm typecheck` fails here only on the missing generated route tree (`'/tasks'` not assignable to `undefined` and the like), which is the known fresh-checkout problem (lor-iurl), as the Report says. I checked that the server's `focus` JSON matches `DayFocus`'s fields (every nullable field is sent explicitly as null) and that `MainActivity` still routes `--es page` and both health rationale actions, including the `VIEW_PERMISSION_USAGE` alias, to Settings.

Each Done when line is met. I did not build the Android app, run the emulator or drive the dashboard in a browser; the Report's emulator and 360/780/1440 px checks are the author's.

## Finding 1: The phone never marks a restarted session with a note as Running, unlike the web
Recommendation: fix now
`StartHere` in `android/homecore/src/commonMain/kotlin/com/spadaval/lor/lor/FocusView.kt:265` matches the running timer by `running.title == note` whenever a note is given. But `day.running.title` from `deviceHome` (`src/server/device.ts:239`) is the display name: the intent's title for any block with a goal, project, habit or task, and the block's own title only for Uncategorized. So for a recent session such as goal "Spanish" with note "Lesson 4", after Restart the row still offers "Switch" instead of "Running". Tapping it closes the block just started and opens an identical one. The web's `TimeThis` (`src/components/TimerControl.tsx`) compares `intent_id` and the block's own title and does say Running, and the spec says "A running row says so."

Accepted outcome: `day.running` on `/device/home` carries the block's own title (for example `note: r.title`), `LorHome.Running` and `DeviceHome.Running` carry it, and `StartHere` uses the web's rule: with an id, `running.intentId == id && (note == null || running.note == note)`; without one, `note != null && running.note == note`.

## Finding 2: Today in the rail stops being highlighted on another day or with ?brief=1
Recommendation: defer
`src/routes/__root.tsx` now sets `includeSearch: true` on the two `/` links so Today and Time can tell themselves apart. That also compares `date`, `brief`, `block` and `obs`, so on `/?date=2026-12-11` or `/?brief=1` neither Today nor Time is highlighted, and on `/?view=time&date=…` Time is not either. A small fix is to compute the active state from `view` alone.

## Finding 3: Habit logs from the phone record no device
Recommendation: no action
`deviceHabit` writes `via: "ui"` with no `sourceRef`, while the phone's task and timer writes pass the device name. `LorClient.habit` sends none either. It only matters if someone later asks which device logged a habit.
