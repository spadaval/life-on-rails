// Changing the wallpaper keeps the open folder on screen.
import { expect, tap, wait, wallpaper } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export default async function () {
  await tap("folder:Work");
  await wait(700);
  await wallpaper("pale");
  await expect("Work stays open", (anchors, screen) => shown(anchors, "folder-open:Work", screen));
}
