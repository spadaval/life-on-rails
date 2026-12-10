// timer (lor-q5rj): My Day's card. Start opens the picker, Unlabelled starts the timer, Pause
// stands its clock, Stop ends it.
// node scripts/lab/run.mjs scripts/lab/panels/timer.mjs --version current --state my-day --out <dir>
import { expect, tap, wait } from "../gesture.mjs";

export const link = { screen: "cover" };

export default async function () {
  await tap("timer-start");
  await wait(500);
  await expect("the picker: its search, Unlabelled and an intent", (a) => "timer-search" in a && "timer-pick:unlabelled" in a && "timer-pick:i-spec" in a);
  await tap("timer-pick:unlabelled");
  await wait(600);
  await expect("the picker closed and the timer going", (a) => !("timer-search" in a) && "timer-pause" in a && "timer-stop" in a && !("timer-start" in a));
  await tap("timer-pause");
  await wait(400);
  await expect("still going, paused", (a) => "timer-pause" in a && "timer-stop" in a);
  await tap("timer-stop");
  await wait(600);
  await expect("stopped: Start again", (a) => "timer-start" in a && !("timer-stop" in a));
}
