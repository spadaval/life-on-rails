# Launcher

The Android app's home screen (T3 Launcher, `com.spadaval.lor/.home.HomeActivity`) draws home from `layout.json`, ordered Home pages with My Day and then Agent to their left, and the drawer a swipe up.

## Reach it

- Code: `android/app/src/main/java/com/spadaval/lor/home/` (`HomeActivity.kt`, `HomeStore.kt`), the shared `HomeScreen.kt`, `LauncherPages.kt` and `Layout.kt` in `android/homecore`, the agent page in `agent/`, the Settings app in `MainActivity.kt` and `ui/` (its pages are drawn by `homecore`'s `ui/AppShell.kt`, `ConnectionPages.kt`, `SensorsTab.kt` and `home/HomeSettings.kt`). The schema is `docs/missions/launcher-panels/layout-v2.md`; the parser `Layout.kt` is the truth.
- As a user: with LoR as the default home app, a home press shows home. The "Life on Rails" icon opens Today in the LoR app. Start a goal, check the timer in Time, and log a habit in Goals. Settings still opens an index of Connections (LoR server, T3 Code, WhatsApp backup), Sensors & Permissions, Launcher (Home layout, Drawer categories, Icon pack, the Lock home switch, Home app, Quick Capture & tiles) and About, each row with its state under it. `am start -n com.spadaval.lor/.MainActivity --es page <id>` opens one page: `lor`, `t3`, `backup`, `sensors`, `home-layout`, `drawer`, `icons`, `capture`, `about`.
- Settings > LoR server: the "LoR address" field (`Prefs.serverUrl`, stored as `server_url` in `shared_prefs/lor.xml`), "This phone's name", the two Cloudflare Access fields, Save (refused with the reason while a field is wrong; the typed text stays) and Test connection. T3 pairing is Settings > T3 Code. With no `server_url` set, the app uses `Prefs.DEFAULT_SERVER`, `http://buildbot.tail47515a.ts.net:3847`, which is the REAL server.
- The same Settings opens from the Home overview's Settings and from search ("LoR settings"). Home layout holds the home grid, icons and labels, Notification dots and Hidden apps; Drawer categories holds the tabs (rename, icon, move a list tab left or right, delete, New tab), the drawer grid and Search (open the drawer with the keyboard up, contacts in search); Icon pack holds the pack, themed icons and the shape. The index's Home app row is the one place Settings offers Make LoR home.

## What it does

- **Navigation.** The pages run Agent, My Day, Home pages. Swipe right from the first Home page for My Day and again for Agent; neither has a switcher to the other. Swipe left on Home for additional pages. Swipe up for the drawer, then down to return to the same page; in the drawer, swipe sideways through its tabs, the bar's mark following. A pull down on a Home page opens notifications when the finger lifts 36 dp or more lower. A double tap on empty Home does nothing. Check both ends of the page list and the return from a later page. `logcat -s LorMotion` has one line a release ("goes" or "stays") and one a cancelled swipe.
- **Stacks.** A `clock` block (date or clock, next event, next alarm, weather), an `apps` block (up to 24 apps and folders, in reading order), Android `widget` blocks, and LoR's blocks. There is no dock (lor-bdus): an old file's `dock` apps join the end of home when it is read. Empty home says "Home is empty."
- **Folders** open full screen over a blurred wallpaper. Their menu has Rename…, Cover app… and Remove from home.
- **Drawer**, reached by a swipe up from home: tabs from `layout.json`'s `drawer.tabs` (lor-iyc3), Quick dial first (New for now), list tabs, All last (A–Z with the letter rail). A file with only Quick dial and All (no `drawer.tabs`) draws default category tabs between them (lor-znz1): Social, Work, Media, Games, Travel, Money, each only with two apps or more, from `ApplicationInfo.category` and then the package name; the file stays without `drawer.tabs` until a tab is edited by hand (Home settings, or an app's Move to tab…), which writes the tabs as drawn. A floating bar of tab icons (each `[group]` named for its tab, `[selected]` on the current one) and a `Search` button sit over the list; the drawer opens on the first tab. Tapping Search grows the field (`[text-field]`, with "Close search, ✕"); Back (after the keyboard goes), ✕, or a swipe down while it is empty folds it. Agent-device refs go stale as the bar animates: re-snapshot before each press, and flings at a short list's end move the grid on (use `scroll down 0.5 --duration-ms 600`). Search finds apps, settings pages, contacts (with permission), quick answers (calculator, units), and with no match offers the web, the app store or quick send.
- **Agent page**: Today, Needs you (flagged tasks, with Open in LoR), Running, and T3 cards with Approve, Deny, Answer and Open; a Quick send button; a pair card when T3 isn't paired. Its LoR data comes from `GET /device/home` on the server in `server_url`.
- **Long-press menus** are popovers drawn in home's own window (lor-fhk5): centred on the pressed icon (the finger on empty home), an arrow on its centre, a light dim and an amber ring on the source; a tap outside or back closes one. On an app: its shortcuts, then Add to home and Move to tab… (the list tabs) as rows, then a row of App info, Remove (from home or folder), Hide and Uninstall. A work-profile app (badged; in All, and in a list tab that names it) has the same menu, and its refs are written `work:<package>` (lor-72c3). Boat's `T3_Phone_API35` has a managed profile holding Calendar, Drive and Life on Rails; on that emulator read the file with `boat exec bx_fxc6p2bw -- 'adb -s emulator-5554 shell run-as com.spadaval.lor cat files/layout.json'`. Every edit shows an Undo bar.
- **Dragging a Home icon** (lor-znz1): hold an app or folder until its menu opens, then move. The menu closes, the icon follows the finger and no page turns. Drop between icons to reorder, on an app to make a folder, on a folder to add to it, on the Remove bar at the top to take it off Home; hold at the left or right edge half a second to turn to the next Home page. One Undo bar follows the drop ("Moved.", "Folder made.", "Added to <folder>.", "Removed from home."). Let go without moving and the menu stays open. A locked Home picks nothing up and says "Home is locked. Unlock it in Home settings."
- **The Home overview** (lor-znz1): a long press on empty Home zooms the page out over a bar of Widgets, Wallpaper and Settings. A tap on the page or Back closes it. Widgets opens the picker sheet ("ADD A WIDGET"): LoR's own Timer first, which is added to that page at once or, when the page has one, taken off, then Android's providers by app; a choice binds the widget (Android's allow dialog the first time), runs its set-up screen if it has one, and then adds it to that page with Undo. Cancel the dialog or the set-up and nothing is added: `logcat -s LorWidgets` says `deleted <id>: …`. A long press on a widget offers Resize (drag the amber handle on its bottom edge), Settings (reconfigurable widgets) and Remove.
- **Home press while already on home** opens the quick-send sheet.
- **Set-up card** on a fresh install lists Home app, T3 pairing and LoR reached, until all three hold at once or Skip set-up is tapped, then never again (`setup_done` in `lor.xml`).
- **Broken layout.** If `layout.json` doesn't parse, home keeps the last good layout (`layout.good.json`) and shows a banner, "layout.json has an error. Showing the last good layout." (or "Tap to put it right." with none). Details shows the parser's error, which names the place, and restore moves the bad file to `layout.json.broken`.

## layout.json

It lives at `/data/data/com.spadaval.lor/files/layout.json` (with `layout.good.json`, `layout.json.broken` and `launch-stats.json` beside it). On the debug build:

```
ssh mac Android/Sdk/platform-tools/adb -s <emulator> shell run-as com.spadaval.lor cat files/layout.json
ssh mac Android/Sdk/platform-tools/adb -s <emulator> shell "\"run-as com.spadaval.lor sh -c 'cat > files/layout.json'\"" < layout.json
```

adb runs on the device host (`mac`, or `lor-android-build` for boat), never on this machine.

Home rereads it on resume when its modified time changed, so leave home (open another app) and come back after a write. Version 1 files are converted in memory and become version 2 on the phone's next write. Unknown fields are errors. While `"locked": true`, the phone refuses its own edits to `active` or `layouts`; hand and agent edits of the file still go through. A missing file is written from the default layout on the first read.

## Drive it

1. Build: `node .claude/skills/verify-lor/verify.mjs build`. It runs `android/boat-build.sh` on the boat VM. Never run Gradle on this machine.
2. Install: `node .claude/skills/verify-lor/verify.mjs install`. It copies the debug APK to the device host (the Mac; `--host boat` for the fallback) and runs `adb install -r` there, on the `T3_Phone_API35` emulator only, and sets `server_url` to `http://10.0.2.2:3857`, before and after the install, without clearing data. The test server must be up for anything that reads LoR.
3. Interact only through T3 Code's device tools: `device_list`, then `device_open` with hostId `mac` (`boat` for the fallback) and the id it shows for T3_Phone_API35 (`emulator-5554` once booted), then the `agent-device` command it returns to open the app, snapshot, tap, type and take screenshots. Use `device_screenshot` to look. Never raw `adb shell input`, and never the physical phones.
4. Logs: `node .claude/skills/verify-lor/verify.mjs logs <out>`.

For anything about width or folding, the missions also used `T3_Fold_API35`. Agent page T3 cards need a paired scratch T3 server (`docs/missions/t3-launcher/plan.md`, "The scratch T3 server"), never the live one.

## Proves it works

- A screenshot of the state the change is about, and the `agent-device` snapshot text that names the elements (labels, menu items, banner text).
- Logcat lines from the tags the code logs: `LorHome` (activity created, configuration changes, "read layout.json", "wrote layout.json (an edit from the phone)", "layout edit refused: …", "undid the last edit", "restored layout.json …", "loaded the app list (N activities)"), `LorSearch`, `LorWidgets`, `LorGrid` (debug), `LorIcons`, `LorLook`, `LorDots`, `LorMotion`, `LorReads` ("read /device/home: ok in N ms") and `LorLive`. No crash in `logcat -b crash`.
- For an edit, a `run-as` read of `files/layout.json` after it, showing exactly the field that should change.
- `docs/missions/t3-launcher/device-checks.md` shows the shape of a check: the device, the server it pointed at, a table of check, result and note, and what was not checked.

## Gotchas

- Never `pm clear` LoR. It resets `server_url` to `Prefs.DEFAULT_SERVER`, the real server, and as the emulator's default home it is restarted the moment it is cleared. To simulate a first run, force-stop LoR and use `run-as` to delete `setup_done` from `shared_prefs/lor.xml` and `files/layout.json*`, keeping `server_url`.
- A cold start was checked with `am force-stop com.spadaval.lor` and then a home press.
- Check `server_url` on any new AVD first: the Fold AVD was once still on the real server.
- `10.0.2.2` once failed minutes after an emulator reboot. The fallback was `adb reverse tcp:<port> tcp:<port>` with `http://127.0.0.1:<port>`.
- The clock block's event and weather, the agent page's Today and Needs you, and the set-up card's LoR row all need the test server (`scripts/ui-server.sh`, port 3857). It has no standing seed; `scripts/ui-check.mjs`'s `tasks` flow makes a flagged task and its `today` flow makes calendar events, but those flows wipe and reseed the test database.
- With the test server stopped, the set-up card's LoR row reads "Can't reach 10.0.2.2:3857." That is the expected failure state, not a bug.
- The emulator's code scanner module never downloads, so pairing by scan can't be checked there; paste a pairing link.
- Home rereads `layout.json` only on resume, so a file written while home is in front shows after you leave and come back.
- `install` writes `server_url` before `adb install -r` as well as after, because the install restarts LoR at once when it is the default home. On 2026-11-08 the emulator's app had no `server_url` at all, so it was on the real server until `install` ran; `doctor`'s "app on emulator" check reports this.
- `agent-device open` can fail with a hint that another session holds the device (an earlier thread's, left open). Follow its advice once (`open <app> --wait 30000`); never reuse or close the other session.
- Settings > Test connection reading "Connected. LoR sees you as this box." proves the app reaches the server in `server_url`. The line is not interactive, so `snapshot -i` leaves it out; capture it with `snapshot --force-full`.
