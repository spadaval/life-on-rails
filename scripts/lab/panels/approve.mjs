// The shell can't prove the exact command or target. Review opens T3 and leaves the request pending.
// node scripts/lab/run.mjs scripts/lab/panels/approve.mjs --version current --state agent-waiting --out <dir>
import { anchors, expect, tap } from "../gesture.mjs";

export const link = { screen: "cover" };

export default async function () {
  const card = "card:t-approve";
  if (card + "/approve" in (await anchors())) throw new Error("An unverified command offers approval");
  await tap(card + "/review");
  await expect("review opened T3 without clearing the request", a =>
    a["agent-notice"] && a[card + "/deny"] && a[card + "/review"]);
  await tap(card + "/deny");
  await expect("denying the request clears it", a => !(card in a));
}
