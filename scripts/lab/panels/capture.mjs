// capture: My Day's button opens Quick Capture on Task, the chips change the kind, Cancel closes it.
// node scripts/lab/run.mjs scripts/lab/panels/capture.mjs --version current --state my-day --out <dir>
import { anchors, tap, wait } from "../gesture.mjs";

export const link = { screen: "cover" };

export default async function () {
  await tap("capture");
  await wait(600);
  let a = await anchors();
  for (const name of ["mode:task", "mode:note", "mode:ask", "capture-field", "capture-send", "capture-cancel"]) {
    if (!(name in a)) throw new Error(`capture: the sheet has no ${name}`);
  }
  // Each control is at least 48 dp tall (the item's rule for the sheet).
  for (const name of ["mode:task", "mode:note", "mode:ask", "capture-send", "capture-cancel"]) {
    const tall = a[name][3] - a[name][1];
    if (!(tall >= 48)) throw new Error(`capture: ${name} is ${tall} dp tall`);
  }
  await tap("mode:note");
  await wait(300);
  await tap("mode:ask");
  await wait(300);
  await tap("capture-cancel");
  await wait(600);
  a = await anchors();
  if ("capture-field" in a) throw new Error("capture: the sheet is still open after Cancel");
  if (!("capture" in a)) throw new Error("capture: My Day's button is gone after Cancel");
}
