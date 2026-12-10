// drawer-tabs (lor-3lm3): the drawer's tabs are pages. Swipes left go Quick dial, Work, Travel,
// All, the bar's mark going with them; one more finds no page; a tap on Quick dial's tab turns
// back to it; a swipe right there moves nothing, and a swipe down still closes the drawer. Ends on
// the start page.
import { expect, swipe, tap, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

const TABS = ["Quick dial", "Work", "Travel", "All"];
// The page on screen and the bar's mark are both [name]'s, and no other tab's.
const on = (name) => (a, s) =>
  shown(a, "drawer-search", s) && TABS.every((t) => shown(a, `drawer-page:${t}`, s) === (t === name) && shown(a, `drawer-tab-on:${t}`, s) === (t === name));

export default async function () {
  await swipe("up", 420, { duration: 260, from: [240, 760] });
  await wait(700);
  await expect("the drawer on Quick dial", on("Quick dial"));
  for (const name of ["Work", "Travel", "All"]) {
    await swipe("left", 200, { duration: 220, from: [320, 420] });
    await wait(700);
    await expect(`the ${name} tab after a swipe left`, on(name));
  }
  await swipe("left", 200, { duration: 220, from: [320, 420] });
  await wait(700);
  await expect("still All: it is the last tab", on("All"));
  await swipe("right", 200, { duration: 220, from: [100, 420] });
  await wait(700);
  await expect("Travel after a swipe right", on("Travel"));
  await tap("drawer-tab:Quick dial");
  await wait(900);
  await expect("Quick dial after a tap on its tab", on("Quick dial"));
  await swipe("right", 200, { duration: 220, from: [100, 420] });
  await wait(700);
  await expect("still the drawer on Quick dial: no page is left of it", on("Quick dial"));
  await swipe("down", 420, { duration: 260, from: [240, 300] });
  await wait(700);
  await expect("home after a swipe down", (a, s) => shown(a, "home:Phone", s) && !shown(a, "drawer-search", s));
}
