// shade (lor-3lm3): the notification shade opens on a deliberate pull down, not on a tap that
// drifts. A press that slides 24 dp down and lifts opens nothing; a pull of 60 dp does, on the
// lift. The lab has no shade, so its bar says "Lab: notification shade".
import { down, expect, hold, move, swipe, up, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

export default async function () {
  await expect("home on screen", (a, s) => shown(a, "home:Phone", s));
  await down([200, 420]);
  await move([203, 444], 120);
  await hold(80);
  await up();
  await wait(500);
  await expect("no shade after a 24 dp drift", (a, s) => !shown(a, "undo-bar", s) && shown(a, "home:Phone", s));
  await down([200, 420]);
  await move([200, 480], 200);
  await expect("no shade before the lift", (a, s) => !shown(a, "undo-bar", s));
  await up();
  await wait(400);
  await expect("the shade after a 60 dp pull", (a, s) => shown(a, "undo-bar", s));
}
