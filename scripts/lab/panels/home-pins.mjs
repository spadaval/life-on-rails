// home-pins (lor-iwab): the overview's Widgets lists LoR's goals and habits after the Timer; a tap
// puts one on the page with Undo, and its Start times it. A goal LoR no longer lists says so, with
// Remove; a long press on a block offers Remove too.
// node scripts/lab/run.mjs scripts/lab/panels/home-pins.mjs --version current --state home-pins --out <dir>
import { expect, longPress, swipe, tap, wait } from "../gesture.mjs";
import { shown } from "../gestures/home/shown.mjs";

export const link = { screen: "cover" };

const GOAL = "00000000-0000-7000-8000-000000000027";
const HABIT = "00000000-0000-7000-8000-000000000045";
const GONE = "00000000-0000-7000-8000-00000000dead";
const RUN = "00000000-0000-7000-8000-000000000017"; // the Run habit, not yet on Home

export default async function () {
  await expect("the goal, the habit and the gone goal under Today", (a) => `widget:goal:${GOAL}` in a && `widget:habit:${HABIT}` in a && `widget:goal:${GONE}` in a);
  // The gone goal's own Remove: its note's button, at its foot.
  await longPress({ anchor: `widget:goal:${GONE}`, at: [0.5, 0.2] });
  await wait(500);
  await expect("its menu", (a, s) => shown(a, "menu:Remove", s));
  await tap("menu:Remove");
  await wait(600);
  await expect("the gone goal off the page, with Undo", (a, s) => !(`widget:goal:${GONE}` in a) && shown(a, "undo-bar", s));

  // Empty Home, past the apps: the overview, then Widgets.
  await swipe("up", 500, { from: { anchor: "home-page:1", at: [0.5, 0.6] }, duration: 600 });
  await wait(300);
  await longPress({ anchor: "home-page:1", at: [0.5, 0.97] });
  await wait(600);
  await tap("overview:widgets");
  await wait(600);
  await expect("the picker lists the goal as on this page", (a) => `widget-pick:goal:${GOAL}` in a);
  await swipe("up", 300, { from: { anchor: "widget-picker", at: [0.5, 0.7] }, duration: 500 });
  await wait(400);
  await expect("the Run habit in the picker", (a, s) => shown(a, `widget-pick:habit:${RUN}`, s));
  await tap(`widget-pick:habit:${RUN}`);
  await wait(700);
  await expect("the Run habit on the page, the picker gone", (a) => `widget:habit:${RUN}` in a && !("widget-picker" in a));
}
