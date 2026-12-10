// timer-widget (lor-q5rj): the Timer widget on Home. The overview's Widgets lists it first; a tap
// adds it to the page with Undo. Start opens the picker and an intent starts the timer. A long
// press on the widget, off its buttons, offers Remove, which takes it off.
// node scripts/lab/run.mjs scripts/lab/panels/timer-widget.mjs --version current --state demo --out <dir>
import { expect, longPress, tap, wait } from "../gesture.mjs";
import { shown } from "../gestures/home/shown.mjs";

export const link = { screen: "cover" };

// Empty Home: under the last row of apps, above the page dots.
const EMPTY = { anchor: "home-page:1", at: [0.5, 0.8] };

export default async function () {
  await longPress(EMPTY);
  await wait(600);
  await tap("overview:widgets");
  await wait(600);
  await expect("the picker with Timer in it", (a, s) => shown(a, "widget-picker", s) && shown(a, "widget-pick:Timer", s));
  await tap("widget-pick:Timer");
  await wait(700);
  await expect("the Timer on the page with Undo, the picker and overview gone", (a, s) => shown(a, "widget:Timer", s) && shown(a, "timer-start", s) && !shown(a, "widget-picker", s) && !shown(a, "overview-bar", s) && shown(a, "undo-bar", s));

  await tap("timer-start");
  await wait(500);
  await expect("the picker", (a) => "timer-pick:i-spec" in a);
  await tap("timer-pick:i-spec");
  await wait(600);
  await expect("the timer going on the widget", (a, s) => shown(a, "timer-pause", s) && shown(a, "timer-switch", s) && shown(a, "timer-stop", s));
  await tap("timer-stop");
  await wait(500);

  // Its head, above the row of buttons.
  await longPress({ anchor: "widget:Timer", at: [0.5, 0.12] });
  await wait(500);
  await expect("the widget's menu", (a, s) => shown(a, "menu:Remove", s));
  await tap("menu:Remove");
  await wait(600);
  await expect("the Timer off the page", (a, s) => !shown(a, "widget:Timer", s) && shown(a, "undo-bar", s));
}
