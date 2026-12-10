---
schema: atelier.review
schema_version: 3
round: 1
commit: 931e114a203146e9d5b881602deb4aa460c39aa4
reviewers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3A18231430-64d8-4e15-978b-cf0ae78db7c4
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-10T09:44:32.096240532Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

Complexity is high. Pointer ownership, serialized layout edits and Android widget setup cross the shared and native launcher.

Value is high. These interactions are the mission's Home editing outcome.

Merge risk is medium. The changes affect everyday launcher interactions and widget placement, and the layout edits have Undo.

I compared the submitted Home and Drawer changes with the item, mission, design and fixture documentation. I inspected all ten fixture screenshots, the reorder script, the live bind cancellation and successful placement recorded in the Report, and the reported live category order. The saved Mac build log ends in success and its APK hash matches the Report. I did not independently repeat the build or the live emulator interactions.

## Finding 1: Important: Fixed-height widgets offer a vertical resize handle
Recommendation: fix now

WidgetHost.kt constructs LauncherWidgetFacts from provider dimensions without carrying AppWidgetProviderInfo.resizeMode. Widgets.kt:162 consequently offers Resize on every unlocked widget. For a provider declaring no resizing or horizontal-only resizing and no maximum height, the handle can stretch its block all the way to the panel height. Carry the provider's vertical resize capability into the shared facts and exercise both a fixed-height and a vertically resizable provider.

## Finding 2: Critical: The emulator check stops before the icon moves
Recommendation: fix now

The last Done when line at item.md:33 names drag-reorder and Undo in the emulator checks. The live check at item.md:67 ends with the stationary context menu. The three emulator screenshots cover the overview, picker and categories. Only the browser script demonstrates a successful drop and restoration. Exercise a held icon through movement, drop and Undo on T3_Phone_API35 and record the icon order before the move, after the drop and after Undo. Also reconcile item.md:76 with the live bind results above it so the report distinguishes the tested bind dialog from provider configuration.
