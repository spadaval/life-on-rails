// arrange (lor-iwab): Settings' My Day page moves a section up and hides one, and Default order
// puts both back.
// node scripts/lab/run.mjs scripts/lab/panels/arrange.mjs --version current --state settings-my-day --out <dir>
import { expect, tap, wait } from "../gesture.mjs";

export const link = { screen: "cover" };

export default async function () {
  const order = (a) => Object.keys(a).filter((k) => k.startsWith("day-section:")).sort((x, y) => a[x][1] - a[y][1]).map((k) => k.slice(12));
  await expect("arranged: goals first", (a) => order(a)[0] === "goals");
  await tap("day-up:tasks");
  await wait(400);
  await expect("tasks moved above needs-you", (a) => order(a).indexOf("tasks") < order(a).indexOf("needs-you"));
  await tap("day-hide:habits");
  await wait(400);
  await tap("day-down:goals");
  await wait(400);
  await expect("goals moved below next", (a) => order(a)[0] === "next");
}
