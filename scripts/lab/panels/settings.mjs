// settings (lor-q5rj): the LoR app is Settings. On a fresh install its index says what each page
// needs; Sensors & Permissions opens from its row with every default sensor waiting on a
// permission and no switch on; Back returns to the index.
// node scripts/lab/run.mjs scripts/lab/panels/settings.mjs --version current --state settings-first-run --out <dir>
import { back, expect, tap, wait } from "../gesture.mjs";

export const link = { screen: "cover" };

const PAGES = ["lor", "t3", "backup", "sensors", "home-layout", "drawer", "icons", "capture", "about"];

export default async function () {
  await expect("the index: a row a page, the lock, Make LoR home once, and no Back", (a) =>
    PAGES.every((p) => `settings-row:${p}` in a) && "settings-lock" in a && "settings-make-home" in a && !("settings-back" in a));
  await tap("settings-row:sensors");
  await wait(500);
  await expect("Sensors & Permissions with Back", (a) => "settings-back" in a && "sensor:calls" in a && "sensor-action:calls" in a && !("settings-row:lor" in a));
  await tap("settings-back");
  await wait(500);
  await expect("the index again", (a) => "settings-row:sensors" in a && !("settings-back" in a));
  await tap("settings-row:lor");
  await wait(500);
  await expect("the LoR server page", (a) => "settings-server" in a && "settings-save" in a);
  await back();
  await wait(500);
  await expect("the index by the system's Back", (a) => "settings-row:lor" in a && !("settings-save" in a));
}
