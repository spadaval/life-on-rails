// timer-failed (lor-q5rj): a start LoR refuses leaves the picker open, with what was typed still
// in its search, and says why.
// node scripts/lab/run.mjs scripts/lab/panels/timer-failed.mjs --version current --state timer-picker-failed --out <dir>
import { expect, tap, wait } from "../gesture.mjs";

export const link = { screen: "cover" };

export default async function () {
  // "sp" is typed: the two intents that hold it are listed, and Unlabelled is not.
  await expect("the search's matches", (a) => "timer-pick:i-spanish" in a && "timer-pick:i-spec" in a && !("timer-pick:unlabelled" in a) && !("timer-pick:i-run" in a));
  await tap("timer-pick:i-spanish");
  await wait(600);
  await expect("the picker still open on the same matches, saying why", (a) => "timer-failure" in a && "timer-search" in a && "timer-pick:i-spanish" in a && !("timer-pick:i-run" in a));
}
