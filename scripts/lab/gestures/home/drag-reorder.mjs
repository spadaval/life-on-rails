// drag-reorder (lor-znz1): a held Home icon is the drag's alone. A long press let go where it
// was leaves WhatsApp's menu open. Phone, held and then moved, closes its menu and lifts; a long
// sideways move turns no page; let go past Chrome, it lands after it, the row closing up, with one
// Undo that puts the whole row back. Ends on the start page as it began.
import { anchors, down, expect, hold, longPress, move, screen, tap, up, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

const left = (a, name) => a[`home:${name}`]?.[0] ?? NaN;
const row = (...names) => (a) => names.every((n, i) => i === 0 || (a[`home:${names[i - 1]}`]?.[1] === a[`home:${n}`]?.[1] && left(a, names[i - 1]) < left(a, n)));

export default async function () {
  await expect("the first row as the file has it", row("Phone", "Messages", "WhatsApp", "Chrome"));

  // Held and let go where it was: the menu stays.
  await longPress("home:WhatsApp");
  await wait(400);
  await expect("WhatsApp's menu still open after the lift", (a, s) => shown(a, "menu", s) && !shown(a, "held", s));
  const { width } = await screen();
  await tap([width / 2, 40]);
  await wait(400);
  await expect("the menu closed by a tap away", (a, s) => !shown(a, "menu", s));

  // Held, then moved: the menu closes, the icon lifts, and the pages stay.
  await down("home:Phone");
  await hold(700);
  await expect("Phone's menu after the hold", (a, s) => shown(a, "menu", s));
  const a0 = await anchors();
  const y = (a0["home:Phone"][1] + a0["home:Phone"][3]) / 2;
  await move([width - 40, y + 150], 500);
  await expect("the icon lifted, its menu gone, Remove offered", (a, s) => shown(a, "held", s) && !shown(a, "menu", s) && shown(a, "remove-bar", s));
  await move([60, y + 150], 500);
  await expect("no page turned under the held icon", (a, s) => shown(a, "home:Messages", s) && !shown(a, "home:Photos", s) && !shown(a, "page:my-day", s));
  // To Chrome's right half: after it.
  await move({ anchor: "home:Chrome", at: [0.9, 0.5] }, 400);
  await hold(500);
  await up();
  await wait(700);
  await expect("Phone after Chrome, the row closed up", row("Messages", "WhatsApp", "Chrome", "Phone"));
  await expect("one Undo bar for the move", (a, s) => shown(a, "undo-bar", s) && !shown(a, "held", s) && !shown(a, "remove-bar", s));

  await tap({ anchor: "undo-bar", at: [1, 0.5], by: [-30, 0] });
  await wait(500);
  await expect("Undo put the row back", row("Phone", "Messages", "WhatsApp", "Chrome"));
}
