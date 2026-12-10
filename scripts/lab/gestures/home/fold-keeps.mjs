// fold-keeps (lor-3lm3): unfolding and folding keep the page and the scroll. Home's second page
// stays through an unfold; then the drawer, turned to All and flung down its letters, keeps its
// tab and the app at the top of its list through a fold back to the cover.
import { anchors, expect, fling, fold, screen, swipe, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

export default async function () {
  await swipe("left", 260, { duration: 240, from: [360, 700] });
  await wait(600);
  await expect("the second page", (a, s) => shown(a, "home:Photos", s) && !shown(a, "home:Phone", s));
  await fold("inner");
  await wait(500);
  await expect("the second page still, unfolded", (a, s) => shown(a, "home:Photos", s) && !shown(a, "home:Phone", s));
  const inner = await screen();
  await swipe("up", 420, { duration: 260, from: [inner.width / 2, inner.height - 200] });
  await wait(700);
  for (let i = 0; i < 3; i++) {
    await swipe("left", 260, { duration: 220, from: [inner.width / 2 + 100, 420] });
    await wait(700);
  }
  await expect("the All tab", (a, s) => shown(a, "drawer-tab-on:All", s) && shown(a, "drawer-page:All", s));
  await fling("up", 2500, { distance: 300, from: [inner.width / 2, 600] });
  await wait(1200);
  // The app nearest the top of the list, wholly on screen: the fold must leave it in sight.
  const a = await anchors();
  const tiles = Object.keys(a).filter((n) => n.startsWith("drawer:") && a[n][1] > 80 && shown(a, n, inner)).sort((x, y) => a[x][1] - a[y][1] || a[x][0] - a[y][0]);
  if (!tiles.length) throw new Error("no app tile on screen in All");
  const top = tiles[0];
  if (shown(a, "drawer:Airbnb", inner)) throw new Error("All did not scroll: its first app is still on screen");
  await fold("cover");
  await wait(600);
  await expect(`All still, with ${top} in sight, folded`, (b, s) => shown(b, "drawer-tab-on:All", s) && shown(b, top, s) && !shown(b, "drawer:Airbnb", s));
}
