// left-pages (lor-3lm3): Agent and My Day are two pages left of Home. From the start page a swipe
// right shows My Day, another shows Agent, a third finds nothing further left; two swipes left come
// back through My Day to Home. Ends on the start page with "home:Phone" shown.
import { expect, swipe, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

const only = (a, s, name) => ["page:agent", "page:my-day", "home:Phone"].every((n) => shown(a, n, s) === (n === name));

export default async function () {
  await expect("home on screen", (a, s) => only(a, s, "home:Phone"));
  await swipe("right", 220, { duration: 240, from: [100, 700] });
  await wait(600);
  await expect("My Day, left of Home", (a, s) => only(a, s, "page:my-day"));
  await swipe("right", 220, { duration: 240, from: [100, 700] });
  await wait(600);
  await expect("Agent, left of My Day", (a, s) => only(a, s, "page:agent"));
  await swipe("right", 220, { duration: 240, from: [100, 700] });
  await wait(600);
  await expect("still Agent: nothing is left of it", (a, s) => only(a, s, "page:agent"));
  await swipe("left", 220, { duration: 240, from: [320, 700] });
  await wait(600);
  await expect("My Day again", (a, s) => only(a, s, "page:my-day"));
  await swipe("left", 220, { duration: 240, from: [320, 700] });
  await wait(600);
  await expect("home again", (a, s) => only(a, s, "home:Phone"));
}
