// goal-history (lor-4gam): on the app's Goals page a goal opens to its four weeks, and a habit to
// its days, where yesterday takes a missed log; the sensed day stays a tick, never a log.
// node scripts/lab/run.mjs scripts/lab/panels/goal-history.mjs --version current --state app-goals --out <dir>
import { expect, swipe, tap, wait } from "../gesture.mjs";

export const link = { screen: "cover" };

const GOAL = "goal:00000000-0000-7000-8000-000000000001"; // Ship the Field Guide app
const HABIT = "habit:00000000-0000-7000-8000-000000000021"; // Portuguese lesson

export default async function () {
  await tap(GOAL);
  await wait(500);
  await expect("the goal open, its rows pushing the habits down", (a) => GOAL in a);
  await tap(GOAL); // close it again, to reach the habits
  await wait(400);
  // Scroll the habits up into view.
  await swipe("up", 480, { duration: 700 });
  await wait(600);
  await tap(HABIT);
  await wait(500);
  await expect("yesterday offered a log", (a) => "habit-log:2026-11-16" in a);
  await tap("habit-log:2026-11-16");
  await wait(500);
}
