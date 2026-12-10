// overview (lor-znz1): a long press on empty Home zooms the page out over a bar of Widgets,
// Wallpaper and Home settings; a tap on the page closes it. Widgets opens the picker; a choice
// adds the widget to the page with Undo. The widget's long press opens Resize and Remove: the
// resize handle makes it taller, and Remove takes it off. Ends on the start page without the widget.
import { anchors, down, expect, hold, longPress, move, tap, up, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

// Empty Home: under the last row of apps, above the page dots.
const EMPTY = { anchor: "home-page:1", at: [0.5, 0.8] };
const bar = (a, s) => ["overview-bar", "overview:widgets", "overview:wallpaper", "overview:settings"].every((n) => shown(a, n, s));
const height = (a, name) => a[name][3] - a[name][1];

export default async function () {
  const before = (await anchors())["home-page:1"];
  await longPress(EMPTY);
  await wait(600);
  await expect("the overview's bar, and no popup menu", (a, s) => bar(a, s) && !shown(a, "menu", s));
  await expect("the page drawn smaller", (a) => a["home-page:1"][2] - a["home-page:1"][0] < (before[2] - before[0]) * 0.9);
  await tap({ anchor: "home-page:1", at: [0.5, 0.3] });
  await wait(600);
  await expect("closed by a tap on the page, at full size", (a, s) => !shown(a, "overview-bar", s) && a["home-page:1"][2] - a["home-page:1"][0] > (before[2] - before[0]) * 0.99);

  await longPress(EMPTY);
  await wait(600);
  await tap("overview:widgets");
  await wait(600);
  await expect("the widget picker", (a, s) => shown(a, "widget-picker", s) && shown(a, "widget-pick:Agenda", s) && shown(a, "widget-pick:Forecast", s));
  await tap("widget-pick:Agenda");
  await wait(700);
  await expect("the widget on the page, the picker and overview gone", (a, s) => shown(a, "widget:AgendaWidget", s) && !shown(a, "widget-picker", s) && !shown(a, "overview-bar", s) && shown(a, "undo-bar", s));

  await longPress("widget:AgendaWidget");
  await wait(500);
  await expect("the widget's menu", (a, s) => shown(a, "menu:Resize", s) && shown(a, "menu:Remove", s));
  await tap("menu:Resize");
  await wait(400);
  await expect("the resize handle", (a, s) => shown(a, "widget-resize", s));
  const was = height(await anchors(), "widget:AgendaWidget");
  await down("widget-resize");
  await hold(100);
  await move({ anchor: "widget-resize", by: [0, 60] }, 300);
  await hold(100);
  await up();
  await wait(600);
  // The pull, less the touch slop the handle spends telling a drag from a tap.
  await expect("the widget taller by the pull", (a) => { const d = height(a, "widget:AgendaWidget") - was; return d >= 40 && d <= 60; });

  await longPress("widget:AgendaWidget");
  await wait(500);
  await tap("menu:Remove");
  await wait(600);
  await expect("the widget removed", (a, s) => !shown(a, "widget:AgendaWidget", s) && shown(a, "undo-bar", s));
}
