package com.spadaval.lor.home

sealed interface Spot {
    /** The item at [index] of the `apps` block [at]. */
    data class Apps(val at: BlockAt, val index: Int) : Spot
    /** The app at [app] in the folder at `Apps(at, index)`. */
    data class InFolder(val at: BlockAt, val index: Int, val app: Int) : Spot {
        val folder: Apps get() = Apps(at, index)
    }
}

/** Where a moved item comes from: a place in the file, with what home drew there, or the drawer. */
sealed interface From {
    data class At(val spot: Spot, val item: LayoutItem) : From
}

/** Where [LayoutFile.current] holds an app: on home itself (any `apps` block), in a folder. */
data class Places(val home: Boolean, val folder: String?)

/** A drop's result: the edited file, and where the moved item is now (null when it was removed). */
data class Dropped(val file: LayoutFile, val at: Spot?)

/** The activity [this] draws as: the first of [installed] it matches, in their (label) order. */
fun AppRef.resolve(installed: List<AppId>): AppId? = installed.firstOrNull { matches(it) }

/** Whether [this] names [app] as home draws it. */
fun AppRef.names(app: AppId, installed: List<AppId> = emptyList()): Boolean =
    resolve(if (app in installed) installed else installed + app) == app

fun LayoutFile.placesOf(app: AppId, installed: List<AppId> = emptyList()): Places {
    val layout = current
    val items = layout.allItems
    return Places(
        home = items.any { it is AppRef && it.names(app, installed) },
        folder = items.filterIsInstance<Folder>().firstOrNull { f -> f.apps.any { it.names(app, installed) } }?.name,
    )
}

/** What [spot] holds in the active layout, or null when nothing is there. */
fun LayoutFile.itemAt(spot: Spot): LayoutItem? {
    val layout = current
    return when (spot) {
        is Spot.Apps -> layout.items(spot.at)?.getOrNull(spot.index)
        is Spot.InFolder -> (itemAt(spot.folder) as? Folder)?.apps?.getOrNull(spot.app)
    }
}

private fun LayoutFile.check(from: From.At) {
    if (itemAt(from.spot) != from.item) throw LayoutError(HOME_CHANGED)
}

const val HOME_CHANGED = "Home changed; try again"

/**
 * Where [app] is in a folder on home when it isn't on home itself: the first folder holding it, as
 * [placesOf] names it. Add to home takes it out of there (lor-83uq).
 */
fun LayoutFile.folderSpotOf(app: AppId, installed: List<AppId> = emptyList()): Spot.InFolder? {
    val layout = current
    if (layout.allItems.any { it is AppRef && it.names(app, installed) }) return null
    for (at in layout.appsBlocks) {
        layout.items(at)!!.forEachIndexed { i, item ->
            val inside = (item as? Folder)?.apps?.indexOfFirst { it.names(app, installed) } ?: -1
            if (inside >= 0) return Spot.InFolder(at, i, inside)
        }
    }
    return null
}

/**
 * Adds [ref] (written for [app]) to the end of the first page ([Layout.pages]) with room; when
 * every page is full, to a new panel while the start row has room ([Layout.roomForPanel]). An app
 * in a folder on home moves out of it, its ref as the folder wrote it, and a folder that leaves
 * empty goes (lor-83uq).
 */
fun LayoutFile.addToHome(app: AppId, ref: AppRef, installed: List<AppId> = emptyList()): LayoutFile {
    if (placesOf(app, installed).home) throw LayoutError("it's already on home")
    val inFolder = folderSpotOf(app, installed)
    val base = inFolder?.let { withoutItem(From.At(it, itemAt(it)!!)) } ?: current
    val adds = inFolder?.let { itemAt(it) as AppRef } ?: ref
    val layout = base
    val page = layout.pages.firstOrNull { layout.items(it)!!.size < LayoutFile.MAX_HOME }
    val added = when {
        page != null -> layout.withItems(page, layout.items(page)!! + adds)
        layout.roomForPanel -> layout.withNewPanel(listOf(adds)).first
        else -> throw LayoutError("home is full (${LayoutFile.MAX_APPS_PANELS} pages of ${LayoutFile.MAX_HOME})")
    }
    return withCurrent(added.stripEmptyPanels(current))
}

/** Removes the refs in every `apps` block (not in folders) that name [app]. */
fun LayoutFile.removeFromHome(app: AppId, installed: List<AppId> = emptyList()): LayoutFile {
    if (!placesOf(app, installed).home) throw LayoutError("it isn't on home")
    return withCurrent(current.mapApps { items -> items.filterNot { it is AppRef && it.names(app, installed) } }.stripEmptyPanels(current))
}

/** Removes [app] from the first folder (by place, not name) that holds it. */
fun LayoutFile.removeFromFolder(app: AppId, installed: List<AppId> = emptyList()): LayoutFile {
    val layout = current
    layout.appsBlocks.forEach { block ->
        layout.items(block)!!.forEachIndexed { i, item ->
            if (item is Folder) {
                val a = item.apps.indexOfFirst { it.names(app, installed) }
                if (a >= 0) return removeAt(From.At(Spot.InFolder(block, i, a), item.apps[a]))
            }
        }
    }
    throw LayoutError("it isn't in a folder")
}

/** Removes the item [from] names (an app, or a folder with its apps) from where it is. */
fun LayoutFile.removeAt(from: From.At): LayoutFile = withCurrent(withoutItem(from).stripEmptyPanels(current))

private fun LayoutFile.withoutItem(from: From.At): Layout {
    check(from)
    return when (val spot = from.spot) {
        is Spot.Apps -> current.withItems(spot.at, current.items(spot.at)!!.filterIndexed { i, _ -> i != spot.index })
        is Spot.InFolder -> {
            val items = current.items(spot.at)!!.toMutableList()
            val folder = items[spot.index] as Folder
            val left = folder.apps.filterIndexed { i, _ -> i != spot.app }
            if (left.isEmpty()) items.removeAt(spot.index)
            else items[spot.index] = folder.copy(apps = left, pinned = true, cover = folder.cover.takeIf { it in left })
            current.withItems(spot.at, items)
        }
    }
}

/**
 * Hides every activity of [packageName] in one profile (the work profile when [work]): adds it to
 * `hidden` and removes, in every layout, each ref to that package in that profile from every
 * `apps` block and folders.
 */
fun LayoutFile.hide(packageName: String, work: Boolean = false): LayoutFile {
    if (hidden.any { it.packageName == packageName && it.work == work && it.className == null }) throw LayoutError("it's already hidden")
    val gone = { ref: AppRef -> ref.packageName == packageName && ref.work == work }
    val layouts = layouts.map { layout ->
        layout.mapApps { items ->
            items.mapNotNull { item ->
                when (item) {
                    is AppRef -> item.takeUnless(gone)
                    is Folder -> if (item.apps.any(gone)) item.without(gone) else item
                }
            }
        }.stripEmptyPanels(layout)
    }
    return copy(layouts = layouts, hidden = hidden + AppRef(packageName, work = work))
}

/** Takes [packageName] in one profile out of `hidden`, nothing else: what hiding removed stays removed. */
fun LayoutFile.unhide(packageName: String, work: Boolean = false): LayoutFile {
    val named = { ref: AppRef -> ref.packageName == packageName && ref.work == work }
    if (hidden.none(named)) throw LayoutError("it isn't hidden")
    return copy(hidden = hidden.filterNot(named))
}

/** Renames the folder [at] holds. */
fun LayoutFile.renameFolder(at: From.At, name: String): LayoutFile {
    val n = name.trim()
    if (n.isEmpty()) throw LayoutError("a folder needs a name")
    return changeFolder(at) { it.copy(name = n) }
}

/** Makes [cover], one of the folder's apps, its tile; null for the four-app preview. */
fun LayoutFile.setCover(at: From.At, cover: AppRef?): LayoutFile = changeFolder(at) { f ->
    if (cover != null && cover !in f.apps) throw LayoutError("\"$cover\" isn't in ${f.name}")
    f.copy(cover = cover)
}

/**
 * Adds [apps], each with the ref Add writes for it, to the end of the folder [at] holds, in order
 * (lor-gnk0: the open folder's +). An app is on home once, so one already elsewhere on home (in an
 * `apps` block or another folder) moves into this folder; a folder that leaves empty goes, and so
 * does an extra page's panel. Refuses an app this folder already holds.
 * The result's place is the folder's, which moves up by the items that left ahead of it.
 */
fun LayoutFile.addToFolder(at: From.At, apps: List<Pair<AppId, AppRef>>, installed: List<AppId> = emptyList()): Dropped {
    check(at)
    val spot = at.spot as? Spot.Apps ?: throw LayoutError("that isn't a folder")
    val folder = at.item as? Folder ?: throw LayoutError("that isn't a folder")
    val adding = apps.distinctBy { it.first }
    if (adding.isEmpty()) throw LayoutError("no apps were picked")
    if (adding.any { (app, _) -> folder.apps.any { it.names(app, installed) } }) throw LayoutError("it's already in ${folder.name}")
    val gone = { ref: AppRef -> adding.any { (app, _) -> ref.names(app, installed) } }
    var layout = current
    var index = spot.index
    layout.appsBlocks.forEach { block ->
        val items = layout.items(block)!!.mapIndexedNotNull { i, item ->
            if (block == spot.at && i == spot.index) return@mapIndexedNotNull folder.copy(apps = folder.apps + adding.map { it.second }, pinned = true)
            val kept = when (item) {
                is AppRef -> item.takeUnless(gone)
                is Folder -> if (item.apps.any(gone)) item.without(gone) else item
            }
            if (kept == null && block == spot.at && i < spot.index) index--
            kept
        }
        layout = layout.withItems(block, items)
    }
    // Places are cells, so a panel that goes moves no other item's place.
    return Dropped(withCurrent(layout.stripEmptyPanels(current)), spot.copy(index = index))
}

private fun LayoutFile.changeFolder(at: From.At, change: (Folder) -> Folder): LayoutFile {
    check(at)
    val spot = at.spot as? Spot.Apps ?: throw LayoutError("that isn't a folder")
    val folder = at.item as? Folder ?: throw LayoutError("that isn't a folder")
    val layout = current
    val items = layout.items(spot.at)!!.toMutableList()
    items[spot.index] = change(folder).copy(pinned = true)
    return withCurrent(layout.withItems(spot.at, items))
}

internal fun LayoutFile.withCurrent(layout: Layout) = copy(layouts = layouts.map { if (it.name == active) layout else it })

/** This folder without the apps [gone] picks, pinned and without a cover that went; null when that leaves it empty. */
private fun Folder.without(gone: (AppRef) -> Boolean): Folder? =
    apps.filterNot(gone).takeIf { it.isNotEmpty() }?.let { copy(apps = it, pinned = true, cover = cover?.takeUnless(gone)) }
