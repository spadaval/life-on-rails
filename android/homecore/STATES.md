# Named states

Every state the launcher lab and the debug app can open by name. The data is in
`src/commonMain/kotlin/com/spadaval/lor/lab/`: `Fixture.kt` is the shape, `Parts.kt` the parts
states are made of, and `Fixtures.kt` the states. `FixtureCatalogueTest` keeps this file and
`Fixtures.all` the same.

## Opening one

- In the lab (`android/web-dev.sh`, then `http://127.0.0.1:3860/`): the State dropdown, or the hash
  `#<version>/<state>/<screen>/<wallpaper>`, as in `#current/overfull/inner/pale`. The screen
  (`cover`, `inner`) and the wallpaper (`dark`, `pale`, `mixed`) may be left off.
- A one-off: JSON in the state's place. With `base`, it starts from that named state and changes
  what it names, objects key by key: `#current/{"base":"demo","t3":{"status":"NOT_PAIRED"}}/inner`.
  Without `base`, it is the whole fixture, and what it leaves out takes the defaults. Or drop a
  `.json` file on the page. The JSON button shows the open state's full JSON to start from.
- On a device, in the debug build:
  `adb shell am start -n com.spadaval.lor/.home.HomeActivity --es lab_state overfull`
  (`--es lab_version <name>` for a version other than `current`). It draws in its own process
  (`:lab`), where the app starts no sync and no T3 connection, and reads no server, T3 or layout
  file. A banner says it is a fixture. Back leaves it. Release builds have no such entry.

## What a fixture holds

The layout as `layout.json` holds it; the app list (placeholder icons unless one names a bundled
icon); LoR's `/device/home`, `/device/tasks` and `/device/people` replies as the server sends them,
each loading, read, stale or failed, and when stale or failed, which way LoR is down (`down`: `Unconfigured`,
`AuthRequired` or `Offline`, as the app's `LorClient.state` says it); T3's connection, threads (cards come from their requests),
questions and transcripts; the timer; sensors, the last sync, notification dots and permissions;
settings (and Android's font size, `phone.fontScale`, which the lab draws every version at); what search, the drawer and quick dial read (contacts, shortcuts and conversations,
settings pages, launch counts, recent searches, quick dial's ranking); and where the screen is: the
cell, what is open and what it points at, the scroll, the typed text, the selected item.

The default, `demo`, is the demo set's day (`seeds/demo/`) at 15:00 on 2026-11-17, the moment the
dashboard's design tools open on. LoR's replies are in `DemoDay.kt`, written by
`node scripts/lab/demo-fixture.mjs` from a test server with the demo set loaded
(`--check` says whether the checked-in file still matches).

## States

Each is a condition of the whole app; a surface draws the part of it it reads.

- `demo`: The demo day at 15:00: a full home, LoR's replies, T3 live with one approval and a running turn.
- `empty`: The first start: no layout yet, no server, T3 unpaired, nothing counted.
- `loading`: Every read under way: the app list, LoR's three reads, T3 connecting, the timer unknown.
- `stale`: LoR last read two hours ago and timing out since; T3 retrying on what it saw 40 minutes ago.
- `failed`: LoR unreachable, T3's pairing revoked, the last sync failed, two permissions gone, the layout file broken.
- `overfull`: Everything at its most: 200 apps, five full pages, twelve cards, nine flags, long names everywhere.
- `home-full`: A full home: five pages of 24 with folders, on the cover screen over a pale wallpaper (#current/home-full/cover/pale).
- `drawer-all-scrolled`: The drawer's All tab, scrolled 600 dp down its letters.
- `search-mixed`: Search with an app, contacts and a settings page among the results.
- `app-menu`: WhatsApp's long-press menu on home.
- `sensors-failed`: Sensors after a failed sync with two permissions missing.
- `home-settings-tabs`: Home settings with hidden apps and four drawer tabs.
- `home-overview`: The Home overview a long press on empty Home opens: the page zoomed out over Widgets, Wallpaper and Home settings.
- `widget-picker`: The widget picker over the overview, with two made-up apps' widgets.
- `drawer-categories`: The drawer of a file with no tabs of its own: Social, Work, Media and Travel sorted from the apps, open on Work.
- `first-run`: A first-run home with the set-up card: not yet the home app, T3 unpaired, LoR not reached at the address.
- `agent-waiting`: The Agent page with one approval, one question, a failed turn, a running turn and the agent's queue.
- `agent-t3-stale`: The Agent page with T3 disconnected: one banner over what it saw 40 minutes ago.
- `thread-long`: The Agent page with the approval's thread open beside it and a long transcript (inner screen).
- `quiet`: Nothing wants you: no flags, no T3 cards, no tasks due, at 15:00 on the demo day.
- `empty-day`: An empty day at 09:00: nothing recorded or synced yet, nothing flagged, the day's events ahead.
- `sync-failed`: The demo day with the phone's last sync failed, as home and the agent page see it.
- `large-text`: The demo day with Android's font size at 1.3.
- `my-day`: My Day on the demo day: Today, three flags, the tasks due and people, and nothing of T3.
- `my-day-stale`: My Day with LoR not answering: one banner over what it read two hours ago.
- `my-day-unconfigured`: My Day with no usable LoR address: one card, Open Settings.
- `my-day-signed-out`: My Day with LoR refusing this phone: one card, Open Settings.
- `my-day-offline`: My Day with LoR never reached: one card, Retry.
- `agent-unpaired`: The Agent page with T3 never paired: one card, Pair with T3.
- `agent-signed-out`: The Agent page with T3's pairing revoked: one card, Pair with T3.
- `agent-offline`: The Agent page with T3 never reached: one card, Retry.
- `quick-capture`: The Quick Capture sheet on Ask Agent, with T3's projects to pick from.
- `quick-capture-task`: The Quick Capture sheet on Task, with a task typed.
- `quick-capture-unpaired`: The Quick Capture sheet on Ask Agent with T3 unpaired: one line, Send off.

## Surfaces in the module

| Surface | States it draws |
| --- | --- |
| Home pages, Agent, My Day and the drawer | Every launcher fixture, including folders, app menus and search. Swipe right from the first Home page for My Day and again for Agent, or swipe up for all apps and sideways through the drawer's tabs. A double tap on empty Home does nothing. A long press on empty Home opens the overview (`where.open` `HOME_MENU`; with `where.target` `widgets`, its widget picker): `home-overview`, `widget-picker`. A drawer whose file has no tabs of its own sorts itself into category tabs: `drawer-categories`. |
| The LoR app's tabs (`current`): `where.open` `APP_TAB`, `where.target` `timer`, `sensors`, or `settings` | Every state, as one-offs over it; the links below. |
| Home settings (`current`): `where.open` `HOME_SETTINGS` | `home-settings-tabs`, and every state as a one-off; the links below. |
| The Agent page (`current`, `where.cell` at the layout's `t3` panel, `[0, 0]` in the demo's) | T3's connection, cards, running turns and threads, and `/device/home`'s `agent_queue`; nothing else of LoR's. `where.open` THREAD with `where.target` a thread id opens that thread beside the list on the inner screen. `agent-waiting`, `thread-long`, its gates below, and any state with `"where":{"cell":[0,0]}`. |
| My Day, the page between Agent and Home (`current`, `where.cell` at the layout's `lor` panel, `[3, 0]` in the demo's; or a swipe right from Home) | `/device/home` (Today and LoR's flags), `/device/tasks`, `/device/people`; nothing of T3's. One page on both screens: on the inner one Today runs the whole width, with the flags and people beside every open task. `my-day`, its gates below, and any state with `"where":{"cell":[3,0]}`. |
| LoR's blocks (`current`, `where.cell` at a stack holding `today`, `needs-you`, `running` or `t3-queue`) | Those blocks one under another, as the stack draws them (home's other blocks are lor-xdoi's). |
| The set-up card (`current`, a state with no layout file and `settings.setupDone` false) | The home role (`phone.permissions.home`), T3's pairing, LoR's `/device/home` read (OK reached, loading checking, else failed). `first-run`, `empty`. |
| The Quick Capture sheet (`current`, `where.open` QUICK_SEND; or the capture button on Agent or My Day) | The kind `where.target` names (`task`, `note`, else Ask Agent), `where.typed` as the field's start, and for Ask Agent T3's connection and projects; `where.target` "assist" opens it as the assistant does, with a stand-in screenshot. `quick-capture`, `quick-capture-task`, `quick-capture-unpaired`. |
| The gesture test surface (`gestures`) | One look for every state: a pager, a list, a tile with a long-press menu, two panes on the inner screen. Not a launcher; `scripts/lab/run.mjs` is proven on it. |

A screen in each of its states, by link (`android/web-dev.sh`, then `http://127.0.0.1:3860/` and the hash;
`shots/lab.json` has them all):

- Timer idle: `#current/{"base":"demo","where":{"open":"APP_TAB","target":"timer"}}`; running:
  `{"base":"demo","timer":{"state":"RUNNING","intent":"Offline maps spec","title":"Tile sources","start":"2026-11-17T19:12:00Z"},"where":{"open":"APP_TAB","target":"timer"}}`;
  paused: the same with `"state":"PAUSED","pausedAt":"2026-11-17T19:47:00Z"`; unreachable: `"timer":{"state":"UNREACHABLE"}`.
- Sensors all allowed: `{"base":"demo","where":{"open":"APP_TAB","target":"sensors"}}`; some not allowed, the sync fine:
  `{"base":"sensors-failed","phone":{"sync":{"uploaded":72,"pending":0,"errors":[]}}}`; a failed sync with errors: `sensors-failed`.
- Settings saved, testing, failed: `{"base":"demo","settings":{"result":"Saved."},"where":{"open":"APP_TAB","target":"settings"}}`,
  with `"Checking…"`, or `"Cannot connect: failed to connect to /10.0.2.2 (port 3857) after 10000ms"`.
- Home settings with hidden apps, four drawer tabs and an icon-pack list: `home-settings-tabs`; its broken-layout banner:
  `{"base":"failed","where":{"open":"HOME_SETTINGS"}}`; a first run's: `{"base":"empty","where":{"open":"HOME_SETTINGS"}}`.
- Settings and Pairing, the one place the phone pairs with T3: `{"base":"demo","where":{"open":"APP_TAB","target":"settings"}}`; use `empty` for an unpaired phone.

## What a page says about its service

Agent reads T3 and My Day reads LoR, and each says one thing about its service at most (lor-r36x,
`agent/ServiceState.kt`). The state is one of `Unconfigured`, `AuthRequired`, `Offline` and `Ready`.

| The service | Nothing was ever read | Something was read before |
| --- | --- | --- |
| `Unconfigured` | One card, and nothing else on the page: `my-day-unconfigured` (Open Settings), `agent-unpaired` (Pair with T3) | LoR: the banner. T3: the card, since an unpaired phone has nothing of T3's to show |
| `AuthRequired` | One card: `my-day-signed-out` (Open Settings), `agent-signed-out` (Pair with T3) | The same as above |
| `Offline` | One card with Retry: `my-day-offline`, `agent-offline` | One banner over the page, "Last updated 2h ago · Retry": `my-day-stale`, `agent-t3-stale` |
| `Ready` | The first read is under way, one quiet line: `{"base":"loading","where":{"cell":[3,0]}}` | The page, with nothing said: `my-day`, `agent-waiting` |

A card hides every section and the capture button. Pairing with T3 is in Settings alone, so both
"Pair with T3" and "Open Settings" open it; the set-up card's T3 step does too (`first-run`).
No page shows a status code, a reply's body or an exception's name: `GatesTest` and the app's
`LorDescribeTest` check the words. Home's blocks stand alone in a stack with no page around them,
so each keeps one plain line of its own.

Both screen sizes are the link's `cover` and `inner`, for every state, and either turned on its side
with `landscape` as the link's fifth part (`#current/demo/inner/dark/landscape`).

## Checking the look

The phone's visual rules are DESIGN.md's "On the phone" (radii of 8, 12 and 16 dp, cards told apart by
tone, 15 sp body text, 48 dp touch targets, the app's column no wider than 600 dp). Each shows in a
state that already exists, so a change to the kit (`ui/Look.kt`, `ui/Kit.kt`) is checked by looking at
these, on `cover` and on `inner`:

| What to look at | Where |
| --- | --- |
| Cards on the veil with no frame, the queue card's tile, small buttons, a section's card | `agent-waiting`, `my-day`, and `thread-long` on `inner` for the selected row and the thread's card |
| The full-page card and its one 48 dp button; the stale banner | `agent-unpaired`, `my-day-offline`; `my-day-stale`, `agent-t3-stale` |
| Home's notes and blocks over the wallpaper | `first-run` (the set-up card), `demo` |
| The floating menu's rounded frame and arrow, its 48 dp rows | `app-menu` |
| The drawer's bar, the search field, the selected result, recent-search chips, the answer card | `{"base":"demo","where":{"open":"DRAWER"}}`, `search-mixed` |
| The Quick Capture sheet (the one framed surface): the segmented control, its field, project chips, 48 dp buttons, the error container | `quick-capture`, `quick-capture-task`, `quick-capture-unpaired` |
| The app's cards, buttons, fields and tab row, and the 600 dp column | the Timer, Sensors and Settings links above, on `inner` |
| The error card's own tone | `{"base":"failed","where":{"open":"APP_TAB","target":"timer"}}`, `sensors-failed` |
| Choice chips and the undo bar in Home settings | `home-settings-tabs` |
| The overview's rounded page and action bar, the picker sheet and its rows | `home-overview`, `widget-picker` |
| 15 sp body text at Android's largest common font size | `large-text` |

`node scripts/lab/snap.mjs --out <dir> <hash>...` writes one picture a link.

## Gestures

The lab takes the mouse as a finger (a drag is a swipe, a held press a long press, the wheel
scrolls) and touch as itself. Its toolbar has Home (the state drawn afresh), Back (Compose's back
handlers, through the navigation-event dispatcher), Fold and Unfold, Rotate, and the animation speed
(1, a quarter, none); the keys are H, Escape or B, F, R and S. Fold, Rotate and a new wallpaper keep
the surface's place; Home and a new state or version start it again.

A script plays gestures with a recording to look at:
`node scripts/lab/run.mjs scripts/lab/gestures/drag.mjs --version gestures --state demo --out /tmp/drag`
writes `recording.webm`, `strip.png` (the screen every 50 ms from the first touch until it settles),
`final.png` and `run.json`. The helpers are in `scripts/lab/gesture.mjs`; a script names places
in dp or by an anchor a surface sets with `Modifier.labAnchor("name")`. `scripts/lab/gestures/`
has one script per helper, for `gestures`. Each item that moves a surface into the module writes
that surface's scripts and anchors. Anchors exist only on the lab page (`LabAnchors.on`); the app's
screens carry none. `type()` types into the field that has focus, and `expect()` fails a run whose
anchors don't show what a gesture should have done.

Home's scripts are `scripts/lab/gestures/home/` (`--version current --state demo`): `drawer` (open
and close by swipe), `pages` (left and right), `app-menu`, `search` and `back-folder`; and for the
gesture rules (lor-3lm3) `left-pages` (Home, My Day, Agent and back), `drawer-tabs` (the drawer's
tabs as pages, the bar following), `light-swipes` (how little a swipe needs), `cancel` (a swipe the
system takes away commits nothing; `cancel()` in `gesture.mjs` sends the `touchcancel`), `shade`
(the pull that opens notifications, which the lab's bar reports) and `fold-keeps` (the page, the
tab and the scroll through a fold). The pages left of Home carry the anchors `page:agent` and
`page:my-day`, a drawer tab's page `drawer-page:<tab>`, and its button `drawer-tab:<tab>`, or
`drawer-tab-on:<tab>` while it is the marked one.

Dragging a Home icon, the overview and the default tabs (lor-znz1) have five more. On `demo`:
`drag-reorder` (a hold let go keeps the menu; a hold then a move lifts the icon, turns no page,
reorders the row and leaves one Undo), `drag-folder-remove` (a drop on an app makes a folder, on a
folder joins it, on Remove takes the icon off home, each undone), `drag-pages` (a dwell at the
screen's edge turns the page under the held icon, and a second reaches the empty page a drag
offers) and `overview` (the long press on empty Home, the bar, the picker, then a widget added,
resized and removed). On `drawer-categories`: `categories` (the tab order, each tab's apps, and
Move to tab… keeping the tabs as shown). Their anchors: a Home page `home-page:<column>`, the icon
under the finger `held`, the Remove bar `remove-bar`; the overview's press layer `overview`, its
bar `overview-bar` and its actions `overview:widgets`, `overview:wallpaper` and
`overview:settings`; the picker `widget-picker` and a row of it `widget-pick:<label>`; a widget
on a page `widget:<label>` and its resize handle `widget-resize`.

Opened on a phone (a touch screen under 1,000 px), the lab fills the screen: no toolbar or bezel
until its Lab button is pressed, and the screen follows the viewport's width (the cover under 600 px,
the inner one from there), so folding the phone flips it. `?fill` forces this, `?framed` turns it off.

## Widgets

Widgets: a fixture's layout names a widget by its provider, and in the lab a widget is drawn as a
labelled box of its height, not a snapshot image (`PlaceholderPlatform.WidgetView`).

The lab has no widget host. Its picker offers two made-up apps' widgets
(`PlaceholderPlatform.widgetProviders`), and a choice is taken as bound and set up at once: the
block is written as the phone writes it once set-up succeeds (`LabPlatform.addWidget`). Android's
bind dialog, a widget's own set-up screen, and the release of the id when either is cancelled are
the phone's, and are checked on the emulator.

## Default drawer tabs

A fixture's app may carry the `category` its developer declared, by `AppCategory`'s name in lower
case (`"game"`, `"social"`, `"productivity"`, `"maps"`, `"audio"`, `"video"`, `"image"`, `"news"`,
`"accessibility"`), as Android's `ApplicationInfo.category` gives it on the phone. A layout with
no `drawer.tabs` draws the default tabs from it and from the package names (`Categories.kt`):
`drawer-categories` is the demo's apps, four of them with a category, over the demo's layout
without its tabs. Home settings on that state lists the same tabs
(`{"base":"drawer-categories","where":{"open":"HOME_SETTINGS"}}`).
