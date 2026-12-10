// fold-home-scroll (lor-3lm3): on an overflowing Home page (`overfull`), scrolling down to the
// bottom Apps block on the cover screen preserves that block in the wide right column on unfold,
// and folding back to cover keeps it in view instead of resetting to the top of the stack.
import { anchors, expect, fold, screen, swipe, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { state: "overfull", screen: "cover" };

export default async function () {
  const cover = await screen();
  // Scroll down the overflowing narrow Home stack (clock + today + 9 flags + running + 24 apps)
  // until home app tiles are on screen.
  for (let i = 0; i < 4; i++) {
    await swipe("up", 500, { duration: 300, from: [cover.width / 2, cover.height * 0.7] });
    await wait(350);
    const a = await anchors();
    const visibleApps = Object.keys(a).filter((n) => n.startsWith("home:") && a[n][1] > 80 && shown(a, n, cover));
    if (visibleApps.length > 0) break;
  }
  const a = await anchors();
  const visibleApps = Object.keys(a)
    .filter((n) => n.startsWith("home:") && a[n][1] > 80 && shown(a, n, cover))
    .sort((x, y) => a[x][1] - a[y][1] || a[x][0] - a[y][0]);
  if (!visibleApps.length) throw new Error(`no home app tile visible after scrolling overfull cover; anchors=${Object.keys(a).slice(0, 10).join(",")}`);
  const target = visibleApps[0];

  // Unfold to inner: the Apps block moves to the wide right column and must remain in view.
  await fold("inner");
  await wait(700);
  await expect(`unfold keeps ${target} in view in wide right column`, (b, s) => shown(b, target, s) && b[target][0] > s.width / 2);

  // Fold back to cover: the narrow stack must keep `target` in view instead of jumping to top.
  await fold("cover");
  await wait(700);
  await expect(`fold back to cover keeps ${target} in view`, (c, s) => shown(c, target, s));
}
