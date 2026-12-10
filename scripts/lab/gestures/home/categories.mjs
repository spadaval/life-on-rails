// categories (lor-znz1; --state drawer-categories): a file with no drawer tabs of its own shows
// Quick dial, then Social, Work, Media and Travel sorted from the apps, then All. Each holds its
// apps. Moving WhatsApp to Media with its menu's Move to tab… writes the tabs as shown, so they
// stay, and WhatsApp is in Media. Ends in the drawer on Media.
import { expect, longPress, tap, wait } from "../../gesture.mjs";
import { shown } from "./shown.mjs";

export const link = { screen: "cover" };

const TABS = ["Quick dial", "Social", "Work", "Media", "Travel", "All"];
const tab = (a, t) => a[`drawer-tab:${t}`] ?? a[`drawer-tab-on:${t}`];
const inOrder = (a) => TABS.every((t, i) => tab(a, t) && (i === 0 || tab(a, TABS[i - 1])[0] < tab(a, t)[0]));
const open = async (name) => {
  await tap(`drawer-tab:${name}`);
  await wait(700);
};

export default async function () {
  await expect("Quick dial first, the categories between, All last", (a, s) => inOrder(a) && shown(a, "drawer-tab-on:Work", s));
  await expect("no tab for one app alone, or for none", (a) => !tab(a, "Money") && !tab(a, "Games"));
  await expect("Work holds the work apps", (a, s) => shown(a, "drawer-page:Work", s) && shown(a, "drawer:Gmail", s) && shown(a, "drawer:Linear", s) && !shown(a, "drawer:WhatsApp", s));
  await open("Travel");
  await expect("Travel holds Maps and, by its declared category, Komoot", (a, s) => shown(a, "drawer:Maps", s) && shown(a, "drawer:Komoot", s));
  await open("Social");
  await expect("Social holds WhatsApp", (a, s) => shown(a, "drawer:WhatsApp", s) && shown(a, "drawer:Messages", s));

  await longPress("drawer:WhatsApp");
  await wait(500);
  await tap("menu:Move to tab…");
  await wait(400);
  await expect("the categories offered as tabs to move to", (a, s) => shown(a, "menu:Media", s) && shown(a, "menu:Social ✓", s));
  await tap("menu:Media");
  await wait(700);
  await expect("the tabs kept as they were shown", (a, s) => inOrder(a) && shown(a, "undo-bar", s));
  await expect("WhatsApp left Social", (a, s) => !shown(a, "drawer:WhatsApp", s) && shown(a, "drawer:Messages", s));
  await open("Media");
  await expect("and is in Media", (a, s) => shown(a, "drawer:WhatsApp", s) && shown(a, "drawer:Spotify", s));
}
