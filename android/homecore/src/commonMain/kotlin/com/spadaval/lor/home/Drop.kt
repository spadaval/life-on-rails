package com.spadaval.lor.home

/*
 * Moving an item on home (launcher polish 4.1, restored by lor-znz1): a drag's steps and its drop.
 * A pure function from the parsed file to the edited one, like AppPlacement.kt's edits: it throws
 * a [LayoutError] whose message says why it refuses, and takes what home drew at the place it
 * moves from, refusing when the file holds something else there now.
 */

/** Where a moved item goes. */
sealed interface Target {
    /** In front of the item at [spot] (an `apps` block or a folder). */
    data class Before(val spot: Spot) : Target
    data class AtEnd(val place: Place) : Target
    /** Onto the app or folder at [spot]: the two make a folder, or the folder takes it. */
    data class Onto(val spot: Spot.Apps) : Target
    data object Remove : Target
}

/** A list an item can be appended to. */
sealed interface Place {
    /** The `apps` block [at]. */
    data class InApps(val at: BlockAt) : Place
    data class InFolder(val folder: Spot.Apps) : Place
    /** A new Home page after the last, made by the drop (launcher polish 4.5). */
    data object NewPanel : Place
}

/** A new folder's name: the drawer tab both apps are in, when they share one, else "Folder". */
fun folderName(a: String?, b: String?): String = if (a != null && a == b) a else "Folder"

/**
 * Moves an item: out of [from], then into [to]. With [strip] false (while a drag holds the item),
 * an extra page the move empties stays, so the page under the finger doesn't vanish; the drop
 * strips it. [nameFor] names a folder two apps make.
 *
 * - Onto an app in an `apps` block makes a folder of the two there; onto a folder appends to it.
 * - A folder goes only to `apps` blocks: not into a folder, or onto anything.
 * - An `apps` block holds 24, and the start row at most 5 stacks with an `apps` block.
 * - Remove takes the item out (a folder with its apps).
 * - Dropping an item where it is returns the file unchanged.
 */
fun LayoutFile.drop(
    from: From.At,
    to: Target,
    strip: Boolean = true,
    nameFor: (AppRef, AppRef) -> String = { _, _ -> "Folder" },
): Dropped {
    if (itemAt(from.spot) != from.item) throw LayoutError(HOME_CHANGED)
    val item = from.item
    val spot = from.spot
    if (item is Folder) when (to) {
        is Target.Before -> if (to.spot !is Spot.Apps) throw LayoutError("folders don't nest")
        is Target.AtEnd -> if (to.place is Place.InFolder) throw LayoutError("folders don't nest")
        is Target.Onto -> throw LayoutError("folders don't nest")
        Target.Remove -> {}
    }
    if (inPlace(spot, to)) return Dropped(this, spot)
    val ref = item as? AppRef

    // Out of where it was.
    var layout = current
    var target = to
    when (spot) {
        is Spot.Apps -> {
            layout = layout.withItems(spot.at, layout.items(spot.at)!!.filterIndexed { i, _ -> i != spot.index })
            target = target.shifted(spot)
        }
        is Spot.InFolder -> {
            val items = layout.items(spot.at)!!.toMutableList()
            val f = items[spot.index] as Folder
            val left = f.apps.filterIndexed { i, _ -> i != spot.app }
            if (left.isEmpty()) {
                items.removeAt(spot.index)
                target = target.shifted(spot.folder)
            } else {
                items[spot.index] = f.copy(apps = left, pinned = true, cover = f.cover.takeUnless { it == f.apps[spot.app] })
                target = target.shiftedInFolder(spot)
            }
            layout = layout.withItems(spot.at, items)
        }
    }

    // Into the target. A folder moved by hand is Sumeet's now (pinned), as any hand edit to a folder.
    val placed = if (item is Folder) item.copy(pinned = true) else item
    var at: Spot? = null
    when (val t = target) {
        Target.Remove -> {}
        is Target.Before -> when (val s = t.spot) {
            is Spot.Apps -> { layout = layout.insertInApps(s.at, s.index, placed); at = s }
            is Spot.InFolder -> { layout = layout.insertInFolder(s.folder, s.app, ref!!); at = s }
        }
        is Target.AtEnd -> when (val p = t.place) {
            is Place.InApps -> {
                // A target from a block that is gone (the file changed under the drag) refuses rather than crashing home.
                val size = layout.items(p.at)?.size ?: throw LayoutError(HOME_CHANGED)
                at = Spot.Apps(p.at, size)
                layout = layout.insertInApps(p.at, size, placed)
            }
            is Place.InFolder -> {
                val f = layout.items(p.folder.at)?.getOrNull(p.folder.index) as? Folder ?: throw LayoutError(HOME_CHANGED)
                at = Spot.InFolder(p.folder.at, p.folder.index, f.apps.size)
                layout = layout.insertInFolder(p.folder, f.apps.size, ref!!)
            }
            Place.NewPanel -> {
                if (!layout.roomForPanel) throw LayoutError("home has ${LayoutFile.MAX_APPS_PANELS} pages already")
                val (made, block) = layout.withNewPanel(listOf(placed))
                at = Spot.Apps(block, 0)
                layout = made
            }
        }
        is Target.Onto -> {
            val items = layout.items(t.spot.at)?.toMutableList() ?: throw LayoutError(HOME_CHANGED)
            val under = items.getOrNull(t.spot.index) ?: throw LayoutError(HOME_CHANGED)
            items[t.spot.index] = when (under) {
                is Folder -> under.copy(apps = under.apps + ref!!, pinned = true)
                is AppRef -> Folder(nameFor(under, ref!!), listOf(under, ref), pinned = true)
            }
            layout = layout.withItems(t.spot.at, items)
            at = Spot.InFolder(t.spot.at, t.spot.index, (items[t.spot.index] as Folder).apps.lastIndex)
        }
    }
    // Places are cells, so a panel that goes moves no other item's place.
    if (strip) layout = layout.stripEmptyPanels(current)
    return Dropped(withCurrent(layout), at)
}

/** Whether dropping the item at [spot] on [to] leaves it where it is. */
private fun LayoutFile.inPlace(spot: Spot, to: Target): Boolean = when (to) {
    is Target.Before -> when {
        to.spot == spot -> true
        spot is Spot.Apps && to.spot is Spot.Apps -> to.spot.at == spot.at && to.spot.index == spot.index + 1
        spot is Spot.InFolder && to.spot is Spot.InFolder -> to.spot.folder == spot.folder && to.spot.app == spot.app + 1
        else -> false
    }
    is Target.AtEnd -> when (val p = to.place) {
        is Place.InApps -> spot is Spot.Apps && spot.at == p.at && spot.index == current.items(p.at)?.lastIndex
        is Place.InFolder -> spot is Spot.InFolder && spot.folder == p.folder &&
            spot.app == (itemAt(p.folder) as? Folder)?.apps?.lastIndex
        Place.NewPanel -> false
    }
    is Target.Onto -> to.spot == spot || (spot is Spot.InFolder && spot.folder == to.spot)
    Target.Remove -> false
}

/** [this] after the item at [gone] (in an `apps` block) left it. */
private fun Target.shifted(gone: Spot.Apps): Target {
    fun Spot.Apps.after() = if (at == gone.at && index > gone.index) copy(index = index - 1) else this
    return when (this) {
        is Target.Before -> when (val s = spot) {
            is Spot.Apps -> Target.Before(s.after())
            is Spot.InFolder -> {
                val f = s.folder.after()
                Target.Before(Spot.InFolder(f.at, f.index, s.app))
            }
        }
        is Target.AtEnd -> when (val p = place) {
            is Place.InFolder -> Target.AtEnd(Place.InFolder(p.folder.after()))
            else -> this
        }
        is Target.Onto -> Target.Onto(spot.after())
        Target.Remove -> this
    }
}

private fun Target.shiftedInFolder(gone: Spot.InFolder): Target =
    if (this is Target.Before && spot is Spot.InFolder && spot.folder == gone.folder && spot.app > gone.app) {
        Target.Before(spot.copy(app = spot.app - 1))
    } else this

private fun Layout.insertInApps(at: BlockAt, index: Int, item: LayoutItem): Layout {
    val items = items(at) ?: throw LayoutError(HOME_CHANGED)
    if (items.size >= LayoutFile.MAX_HOME) throw LayoutError("this page is full (${LayoutFile.MAX_HOME} items)")
    return withItems(at, items.toMutableList().apply { add(index.coerceIn(0, size), item) })
}

private fun Layout.insertInFolder(folder: Spot.Apps, index: Int, ref: AppRef): Layout {
    val items = items(folder.at)?.toMutableList() ?: throw LayoutError(HOME_CHANGED)
    val f = items.getOrNull(folder.index) as? Folder ?: throw LayoutError(HOME_CHANGED)
    items[folder.index] = f.copy(apps = f.apps.toMutableList().apply { add(index.coerceIn(0, size), ref) }, pinned = true)
    return withItems(folder.at, items)
}
