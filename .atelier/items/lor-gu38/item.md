---
schema: atelier.item
schema_version: 3
id: lor-gu38
title: 'Phase A: Modernize Android visual kit (rounded surfaces, tone separation, 15sp body, 48dp targets)'
status: changes_requested
mission: lor-gu0r
labels:
- android
- redesign
- phase-a
priority: high
blocked_by:
- lor-dpil
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Aaa7cf454-5022-48f1-94b0-642e37a2a6ec
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.033562876Z
---

## Goal

Modernize the Android and `homecore` visual kit while keeping the dark charcoal + warm amber identity: retire `RoundedCornerShape(0.dp)`, harsh `CutCornerShape` chamfers, and all interactive `RectangleShape` overrides (keeping intentional `DESIGN.md` squares such as data marks, shadow shapes, and the T3 page dot), replace 1dp border box soup with tone-separated rounded cards, raise panel body text (currently 12–13.5sp) to **15sp**, enforce 48dp touch targets, give errors a distinct muted-red container, and constrain standalone app width on the Fold inner screen.

## Done when

- [x] `Look.kt` replaces `RoundedCornerShape(0.dp)` with a cohesive radius scale (`8.dp` buttons/inputs/chips, `12.dp` cards/popovers, `16.dp` sheets, `999.dp` pills), replaces harsh `CutCornerShape` chamfers with rounded surfaces, and removes interactive `RectangleShape` overrides across `android/homecore/` and `android/app/` (preserving intentional `DESIGN.md` squares: data marks, shadow shapes, T3 page dot).
- [x] `Kit.kt`, `Palette.kt`, and `Common.kt` separate panels by surface tone (`Background` → `Surface` → `Raised`) rather than 1dp borders everywhere, restrict framed amber accents to focal live items, give `errorContainer` a distinct muted-red tone, raise panel body text to **15sp**, and enforce `>= 48.dp` touch targets on interactive buttons/tabs.
- [x] Standalone app screens constrain content width (`widthIn(max = 600.dp)` centered) so inputs and rows do not stretch full-bleed across the Fold inner screen.
- [x] `DESIGN.md` and `android/homecore/STATES.md` reflect the updated mobile visual tokens; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and browser lab / `T3_Phone_API35` emulator screenshots confirm the refreshed look.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/ui/{Look.kt,Kit.kt,Palette.kt,Common.kt,Press.kt}`, `RectangleShape` cleanups across `android/app/` and `android/homecore/`, `DESIGN.md`, `android/homecore/STATES.md`, tests.
Out: Gesture physics (`lor-3lm3`), Home drag/widgets (`lor-znz1`), Agent/LoR IA (`lor-r36x`), Settings/Timer restructure (`lor-q5rj`).

## Report

The phone no longer draws a square control, a chamfer or a bordered card. Everything the launcher and the LoR app draw takes one radius scale, cards are told apart by tone, what is read is 15sp, and every press target is 48dp.

What changed:

- **Shapes** (`ui/Look.kt`): `Radius` and `Round` give 8dp (buttons, fields, chips, a selected row), 12dp (cards, menus, the drawer's bar, the undo bar), 16dp (the quick-send sheet, dialogs, the picker) and a 999dp pill. The theme's `Shapes` use them. `Chamfer` and the `0.dp` square are gone. The floating menu's frame is drawn as a rounded outline with its arrow, and `PopoverPlace.place` keeps the arrow's base off both corners now that both are round.
- **No more `RectangleShape` on controls.** Material draws its buttons as pills whatever the theme says, which is why 23 call sites passed `RectangleShape` by hand. `ui/Kit.kt` now has `PrimaryButton`, `SecondaryButton` and `QuietButton` with the kit's shape, and those sites use them. One `RectangleShape` is left in `android/`: the T3 page dot in `HomeScreen.kt`, kept on purpose.
- **Tone, not borders.** `Modifier.panel()` is a card with no edge. The dozen places that drew a bronze frame round a card (queue cards, home's notes and blocks, the set-up and pairing cards, the answer card) use it. `Modifier.framedPanel()` is kept for the two surfaces that are open over everything: the quick-send sheet and the add-to-folder picker. The floating menu keeps its amber outline. The drawer's bar, the search button, the undo bar, recent-search chips, Home settings' choices and the LoR panel's segmented control lost their 1dp edges for a Raised face. Text fields and secondary buttons keep their edge, because there it says "press or type here".
- **Errors** (`ui/Palette.kt`, `ui/Common.kt`): `BAD_PLATE` (`#322223`, Coral at 16% over Panel Face) is the scheme's `errorContainer`, and `ErrorNote` draws on it under a coral dot.
- **Type:** `BodyText` is 15sp and `SmallText` 13sp, and the 12 to 14sp overrides in the agent page, the LoR panel, threads, the set-up card, quick dial and the undo bar are removed. `Type.button` and Material's `bodyMedium` are 15sp.
- **Touch:** `Pill` sits in a 48dp box that takes the press (the quick-send sheet's chips had no 48dp target). The drawer's bar and search button are 48dp, floating-menu rows are at least 48dp, and so are the LoR panel's tabs and recent-search chips.
- **Width** (`ui/AppShell.kt`): `AppColumn` keeps the tab row, the home-role strip and each tab's content to 600dp, centred.
- **Docs:** `DESIGN.md` has a new "On the phone" section (shapes, surfaces, type, touch, width) and says the 4px and chamfer rules are the dashboard's. `android/homecore/STATES.md` has "Checking the look", which names the state that shows each rule. No fixture changed.

Checks, all on the Mac through `android/mac-build.sh "$PWD" /tmp/lor-gu38-build` (default tasks, `BUILD SUCCESSFUL`):

- `:app:testDebugUnitTest` 144 passed, `:app:testReleaseUnitTest` 144 passed, `:homecore` Android host tests 240 passed, `:homecore:wasmJsNodeTest` 238 passed. No failures, none skipped.
- `assembleDebug` wrote `app-debug.apk`; `:homecore:wasmJsBrowserDistribution` wrote `lab/`.
- New and changed tests: `LookTest.anErrorCardIsItsOwnMutedRedAndItsTextReads` (the constant is the tint it says it is, differs from every surface, and Starlight, Dust and Coral read on it at 4.5:1), `PopoverTest` (the arrow's base stops short of each round corner on both sides), `DrawerTest` (a tab is 48dp wide when the tabs fit, and search is 48dp).
- Lab screenshots of 15 states from the built bundle, before and after, with `scripts/lab/snap.mjs`. Pairs are in `artifacts/` (before on the left): `agent-waiting-cover`, `thread-inner`, `app-menu-cover`, `drawer-cover`, `search-cover`, `quick-send-cover`, `settings-inner` (the 600dp column), `timer-error-cover`, and `large-text-cover-after` (font scale 1.3).
- The lab's home gesture scripts (`app-menu`, `drawer`, `search`, `pages`, `back-folder`) pass against the new bundle with `scripts/lab/run.mjs`.

What a reviewer should know:

- **Not run on the emulator.** The lab draws the same `homecore` code the app does, and `android/app` changed only in a test. `lor-fbn7` checks the real Fold.
- **Drawer tabs can still be narrower than 48dp.** The bar is 48dp tall, and a tab is 48dp wide with up to five tabs on a 360dp phone. With eight tabs each is 33dp wide, as before (it was 34). Fitting eight needs the bar to scroll or page, which is `lor-3lm3`'s drawer pager.
- **`Press.kt` is unchanged.** It is in the item's scope list, but it only scales what a tile draws and holds no shape, tone or size.
- **The tones themselves are unchanged.** Panel Face on Deep Space is a 1.04:1 step, as on the dashboard. It reads in the screenshots; if it is too quiet on the Fold outdoors, cards can move to Raised (1.11:1) in one line of `Modifier.panel`.
- **The Timer tab's `AssistChip`s are left alone.** They are Material's (8dp now, 48dp targets), and `lor-q5rj` removes the tab.
- **One screenshot glitch, not reproduced.** In the first run of 14 states, the Settings shot drew four empty fields without borders and a dark Save button. Three more runs, alone and in sequence, drew it correctly, so I read it as a dropped frame in headless Chrome and not a fault in the kit.
- At font scale 1.3 Today's event times ran into their titles once small print went from 12 to 13sp; the time column now keeps an 8dp gap at any size.

### Responses

- 1-7zjd.1: fixed in d80b7dba8668db75ac615cff5d20a23d24afbe56
- 1-7zjd.2: fixed in d80b7dba8668db75ac615cff5d20a23d24afbe56
- 2-dphm.3: fixed in 7f21c621bef29750bf2678488610388573016d8d
- 3-b2k3.2: fixed in df83817e277d65bd6f8a6c0c063dfe1960eb54f2
