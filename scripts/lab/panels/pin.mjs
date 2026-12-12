// pin (lor-iwab): on the app's Goals a goal outside My Day's first three is chosen on the inner
// screen, its detail beside the list; a fold to the cover keeps it open in place, and an unfold
// keeps it beside the list. Unpin and Pin to My Day change the page's mark, with no reload.
// node scripts/lab/run.mjs scripts/lab/panels/pin.mjs --version current --state app-goals --out <dir>
import { expect, fold, tap, wait } from "../gesture.mjs";

export const link = { screen: "inner" };

const GOAL = "goal:00000000-0000-7000-8000-000000000027"; // Build the cabin bookshelf, fourth by target

export default async function () {
  await expect("nothing chosen yet: the detail asks for a choice", (a) => "goal-detail" in a && !("pin" in a));
  await tap(GOAL);
  await wait(500);
  await expect("the goal beside the list, with Pin to My Day", (a) => "pin" in a);
  await tap("pin");
  await wait(400);
  await expect("pinned: the chip offers Unpin", (a) => "unpin" in a && !("pin" in a));
  await fold("cover");
  await wait(800);
  await expect("on the cover the goal stays open in place, still pinned", (a) => "unpin" in a && !("goal-detail" in a));
  await fold("inner");
  await wait(800);
  await expect("unfolded, the goal is beside the list again", (a) => "unpin" in a && "goal-detail" in a);
}
