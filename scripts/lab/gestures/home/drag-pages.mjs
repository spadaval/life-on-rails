// drag-pages (lor-znz1): Spotify, held at the right edge for half a second, turns home to its
// next page and is dropped there; one Undo returns it to the first page. A second dwell at the
// edge goes on to the empty page a drag offers after the last, and a drop there makes it a page.
// Ends on the page the drop made.
import { down, expect, hold, move, screen, swipe, tap, up, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

export default async function () {
  const { width, height } = await screen();
  await down("home:Spotify");
  await hold(700);
  await move([width - 8, height * 0.55], 500);
  await hold(1300);
  await expect("the second page under the held icon", (a, s) => shown(a, "home:Photos", s) && !shown(a, "home:Phone", s) && shown(a, "held", s));
  // Off the edge before the next dwell would turn again, onto the page's space after its last app.
  await move([width / 2, height * 0.62], 300);
  await hold(500);
  await up();
  await wait(700);
  await expect("Spotify on the second page", (a, s) => shown(a, "home:Spotify", s) && shown(a, "home:Photos", s) && shown(a, "undo-bar", s));
  await tap({ anchor: "undo-bar", at: [1, 0.5], by: [-30, 0] });
  await wait(500);
  await expect("Undo took it off this page", (a, s) => !shown(a, "home:Spotify", s) && shown(a, "home:Photos", s));
  await swipe("right", 260, { duration: 240, from: [120, 700] });
  await wait(600);
  await expect("and it is back on the first", (a, s) => shown(a, "home:Spotify", s) && shown(a, "home:Phone", s));

  // Two dwells: to the second page, then to the new empty one.
  await down("home:Strava");
  await hold(700);
  await move([width - 8, height * 0.55], 500);
  await hold(2600);
  await expect("an empty page after the last", (a, s) => !shown(a, "home:Photos", s) && !shown(a, "home:Phone", s) && shown(a, "held", s));
  await move([width / 2, height * 0.5], 300);
  await hold(500);
  await up();
  await wait(700);
  await expect("Strava alone on a new page", (a, s) => shown(a, "home:Strava", s) && !shown(a, "home:Photos", s) && shown(a, "undo-bar", s));
}
