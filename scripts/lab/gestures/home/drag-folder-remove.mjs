// drag-folder-remove (lor-znz1): Messages dropped on WhatsApp's icon makes a folder of the two;
// Undo takes it apart. Camera dropped into the Work folder's tile joins it; Undo takes it out.
// Strava dropped on Remove leaves home; Undo brings it back. Ends on the start page as it began.
import { drag, expect, tap, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

// A tile's icon is the top of it; its label is below.
const icon = (name) => ({ anchor: name, at: [0.5, 0.36] });
const undo = async () => {
  await tap({ anchor: "undo-bar", at: [1, 0.5], by: [-30, 0] });
  await wait(500);
};

export default async function () {
  await drag(["home:Messages", icon("home:WhatsApp")], [700, 400]);
  await wait(700);
  await expect("a folder where WhatsApp was, both tiles gone into it", (a, s) => shown(a, "folder:Folder", s) && !shown(a, "home:Messages", s) && !shown(a, "home:WhatsApp", s) && shown(a, "undo-bar", s));
  await undo();
  await expect("Undo took the folder apart", (a, s) => !shown(a, "folder:Folder", s) && shown(a, "home:Messages", s) && shown(a, "home:WhatsApp", s));

  await drag(["home:Camera", icon("folder:Work")], [700, 400]);
  await wait(700);
  await expect("Camera went into Work", (a, s) => !shown(a, "home:Camera", s) && shown(a, "folder:Work", s) && shown(a, "undo-bar", s));
  await undo();
  await expect("Undo took Camera out again", (a, s) => shown(a, "home:Camera", s));

  // Remove shows only while something is held, so the finger goes to where it will be: the top.
  await drag(["home:Strava", { anchor: "home-page:1", at: [0.5, 0], by: [0, 40] }], [700, 400]);
  await wait(700);
  await expect("Strava is off home", (a, s) => !shown(a, "home:Strava", s) && shown(a, "home:Spotify", s) && shown(a, "undo-bar", s));
  await undo();
  await expect("Undo brought Strava back", (a, s) => shown(a, "home:Strava", s));
}
