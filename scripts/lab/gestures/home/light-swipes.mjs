// light-swipes (lor-3lm3): how little a swipe needs. A slow 80 dp drag turns the page (it commits
// at 64 dp), a slow 40 dp drag falls back, and a 30 dp flick turns it by its speed. A slow 100 dp
// drag up opens the drawer (80 dp) and one down closes it. Each slow drag holds still before the
// lift, so none of them flings. Ends on the start page.
import { expect, fling, swipe, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

const first = (a, s) => shown(a, "home:Phone", s) && !shown(a, "home:Photos", s);
const second = (a, s) => shown(a, "home:Photos", s) && !shown(a, "home:Phone", s);

export default async function () {
  await expect("home on screen", first);
  await swipe("left", 80, { duration: 400, from: [300, 700], hold: 200 });
  await wait(600);
  await expect("the second page after a slow 80 dp", second);
  await swipe("right", 80, { duration: 400, from: [100, 700], hold: 200 });
  await wait(600);
  await expect("the start page after a slow 80 dp back", first);
  await swipe("left", 40, { duration: 300, from: [300, 700], hold: 200 });
  await wait(600);
  await expect("still the start page after a slow 40 dp", first);
  await fling("left", 600, { distance: 30, from: [300, 700] });
  await wait(600);
  await expect("the second page after a 30 dp flick", second);
  await fling("right", 600, { distance: 30, from: [100, 700] });
  await wait(600);
  await expect("the start page after a flick back", first);
  await swipe("up", 100, { duration: 400, from: [240, 760], hold: 200 });
  await wait(700);
  await expect("the drawer after a slow 100 dp up", (a, s) => shown(a, "drawer-search", s) && !shown(a, "home:Phone", s));
  await swipe("down", 100, { duration: 400, from: [240, 300], hold: 200 });
  await wait(700);
  await expect("home after a slow 100 dp down", (a, s) => first(a, s) && !shown(a, "drawer-search", s));
}
