// cancel (lor-3lm3): a swipe the system takes away commits nothing. A finger drags the next page
// 250 dp in, far past where a lift would turn it, and is cancelled, not lifted: home snaps back to
// the start page. The same going up: the drawer comes 300 dp up, the finger is cancelled, and the
// drawer goes back down. Ends on the start page.
import { anchors, cancel, down, expect, move, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

const home = (a, s) => shown(a, "home:Phone", s) && !shown(a, "home:Photos", s) && !shown(a, "drawer-search", s) && !shown(a, "drawer-page:Quick dial", s);

export default async function () {
  await expect("home on screen", home);
  const rest = (await anchors())["home:Phone"][0];
  await down([340, 700]);
  await move([90, 700], 250);
  // The page follows the finger: Phone is 250 dp left of where it rests.
  await expect("the start page dragged 250 dp left", (a) => Math.abs(a["home:Phone"][0] - (rest - 250)) < 12);
  await cancel();
  await wait(700);
  await expect("the start page after a cancelled swipe, back where it rests", (a, s) => home(a, s) && Math.abs(a["home:Phone"][0] - rest) < 1);
  await down([240, 760]);
  await move([240, 460], 250);
  await expect("the drawer dragged up", (a, s) => shown(a, "drawer-page:Quick dial", s));
  await cancel();
  await wait(700);
  await expect("home after a cancelled pull on the drawer", home);
}
