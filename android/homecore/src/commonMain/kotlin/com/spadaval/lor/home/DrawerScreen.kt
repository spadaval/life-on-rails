package com.spadaval.lor.home

import com.spadaval.lor.ui.*
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerDefaults
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.snapshotFlow
import com.spadaval.lor.lab.labAnchor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.spadaval.lor.collect.LaunchFrom
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.lerp
import kotlinx.coroutines.delay
import kotlinx.coroutines.CancellationException
import com.spadaval.lor.lor.LorFound
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.datetime.TimeZone
import kotlin.time.Instant
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.TouchTarget
import com.spadaval.lor.ui.Raised
import androidx.compose.foundation.layout.heightIn

/*
 * The drawer (lor-iyc3): tabs from `drawer.tabs`, quick dial first and All last, with a floating
 * bar of their icons and a search button over the list (TabBar.kt), where the thumb is (lor-sqfe).
 * The tabs are the pages of a pager (lor-3lm3): a swipe left or right goes to the next tab, the
 * bar following, and a tap on the bar turns the pager.
 * A list tab shows its apps in the file's order; All is A–Z with letter headers and a rail that
 * jumps to a letter, as Launcher3's all-apps fast scroller does. The search button grows into the
 * field, the tabs folding away; results run upward from it, the best nearest it, as Kvaesitso's
 * bottom search bar has them (GPL-3.0, ideas only: `SearchColumn`'s `reverseLayout`, padded by the
 * keyboard in an `adjustResize` window). One layout for both widths: at full width on the inner
 * screen, `look.grid.wide`'s columns and the controls at most 560 dp wide, centred.
 */

/** One cell or full-width line of the drawer's grid. Keys are unique. */
internal sealed interface Entry {
    val key: String

    /** A section's title, with [sub] beside it (quick dial's "Sunday evening"). */
    class Header(val title: String, override val key: String, val sub: String? = null) : Entry
    class Tile(val app: HomeApp, val dot: Boolean, override val key: String, val go: Boolean = false) : Entry
    /** A search result drawn as a row: a shortcut, a settings page, a contact (launcher polish 5.2 on). */
    class Row(val value: Any, override val key: String, val go: Boolean) : Entry
    /** A line saying why a tab is empty. */
    class Note(val text: String, override val key: String) : Entry
    /** Quick dial's card for what's next from LoR. */
    class Card(val card: QuickCard) : Entry {
        override val key = "quick-card"
    }
    /** Quick dial's people row. */
    class People(val people: List<SearchShortcut>) : Entry {
        override val key = "quick-people"
    }
    class HiddenApps(val count: Int) : Entry {
        override val key = "hidden-apps"
    }
    /** Something LoR found for the search, with its buttons (lor-uh4l). */
    class LorHit(val hit: com.spadaval.lor.lor.LorFind.Hit, override val key: String) : Entry
    /** Add (the words as a task) or Ask Agent, from LoR's block. */
    class LorMake(val kind: LorMakeKind, val text: String, val capture: com.spadaval.lor.lor.LorFind.Capture?, val ask: String?, override val key: String) : Entry
}

/** The grid's entries for a tab, and All's letters with the index of each header. */
internal class Built(val entries: List<Entry>, val letters: List<Pair<String, Int>>)

/** What quick dial shows besides the app list: its card and people, read in [Drawer]. */
internal class QuickParts(val opens: AppOpens, val card: QuickCard?, val people: List<SearchShortcut>)

private fun build(tab: DrawerTab, apps: List<HomeApp>, file: LayoutFile?, stats: LaunchStats, quick: QuickParts, now: Long, zone: TimeZone): Built {
    val launched = stats.entries
    // New, and not opened since it was installed: from the launcher, or anywhere usage events saw.
    // Main-profile apps only: a work-profile app's install time can't be read (see HomeApp.firstInstalled).
    fun dot(app: HomeApp) = app.mainProfile &&
        isNew(app.firstInstalled, maxOf(launched[app.key]?.last ?: 0, quick.opens.last[opensKey(app.id)] ?: 0), now)
    val out = mutableListOf<Entry>()
    fun header(title: String, sub: String? = null) = out.add(Entry.Header(title, "h${out.size}:$title", sub))
    fun tiles(prefix: String, list: List<HomeApp>) = list.forEach { out.add(Entry.Tile(it, dot(it), "$prefix:${it.key}")) }
    fun note(text: String) = out.add(Entry.Note(text, "n${out.size}"))
    val letters = mutableListOf<Pair<String, Int>>()
    when (tab.kind) {
        // Quick dial (lor-2imw): the card, the apps for now, the people, the new installs.
        TabKind.QUICK -> {
            quick.card?.let { out.add(Entry.Card(it)) }
            header("Now", HourSlot.of(Instant.fromEpochMilliseconds(now), zone).words(Instant.fromEpochMilliseconds(now), zone))
            val ranked = rankForNow(apps, { it.id }, quick.opens, now, zone)
            if (ranked.isEmpty()) note("The apps you open at this time of day will show here.")
            else tiles("now", ranked)
            if (quick.people.isNotEmpty()) {
                header("People")
                out.add(Entry.People(quick.people))
            }
            val new = apps.filter(::dot).sortedByDescending { it.firstInstalled }
            if (new.isNotEmpty()) { header("New"); tiles("new", new) }
        }
        TabKind.LIST -> {
            header(tab.name)
            val shown = tab.shown(apps) { it.id }
            if (shown.isEmpty()) note("No apps here yet. Long-press an app and choose Move to tab.")
            else tiles("t", shown)
        }
        TabKind.ALL -> {
            apps.groupBy { letterOf(it.label) }.forEach { (letter, list) ->
                letters.add(letter to out.size)
                header(letter)
                tiles("az", list)
            }
            val hidden = file?.hidden?.size ?: 0
            if (hidden > 0) out.add(Entry.HiddenApps(hidden))
        }
    }
    return Built(out, letters)
}

/**
 * The grid's entries for search results, for a grid laid out bottom up (the first entry nearest
 * the field): each block's entries best first, then its header, which a reversed grid draws above
 * them, when more than one block shows.
 */
internal fun searchEntries(results: Results<Any>, goKey: String?, lor: List<Entry> = emptyList(), lorFirst: Boolean = false): Built {
    val out = mutableListOf<Entry>()
    if (lorFirst) out.addAll(lor)
    val headers = results.blocks.size > 1
    results.blocks.forEach { block ->
        block.entries.forEach { e ->
            when (val v = e.value) {
                is HomeApp -> out.add(Entry.Tile(v, false, "q:${e.key}", go = e.key == goKey))
                else -> out.add(Entry.Row(v, "q:${e.key}", e.key == goKey))
            }
        }
        if (headers || lor.isNotEmpty()) out.add(Entry.Header(block.kind.title, "qh:${block.kind}"))
    }
    if (!lorFirst) out.addAll(lor)
    return Built(out, emptyList())
}

/**
 * Whether a tap on a drawer entry opens it (lor-3lm3): always while browsing; while [searching],
 * only when the results drawn are for the text [typed], which is the rule Go has.
 */
internal fun resultsLive(searching: Boolean, resultsFor: String, typed: String): Boolean = !searching || resultsFor == typed

/** The A–Z header an app sits under: its first letter without accents, or # for anything else. */
internal fun letterOf(label: String): String {
    val c = Match.normalize(label).firstOrNull()?.uppercaseChar()
    return if (c != null && c in 'A'..'Z') c.toString() else "#"
}

/**
 * Searches the drawer's [apps] and [sources] for [query] (launcher polish 5.1), logging how many
 * items it scored and how long it took (never the query). Off the main thread, except for Go's
 * fallback when the results on screen are for an older text.
 */
internal fun searchAll(query: String, apps: List<HomeApp>, sources: SearchSources, stats: LaunchStats, check: () -> Unit = {}): Results<Any> {
    val start = nanoTime()
    // A shortcut shows only when its app is in the drawer's list (launcher polish 5.2), so a hidden app's don't.
    val owners = apps.map { Owner(it.packageName, it.id.className, it.profile) to it }
    val shortcuts = sources.shortcuts.mapNotNull { f ->
        val hit = f.value as ShortcutHit
        val i = hit.info
        ownerOf(owners, i.packageName, i.activityClass, i.profile)?.let { Found<Any>(f.kind, f.key, f.names, SearchShortcut(hit, it)) }
    }
    val entries: List<Found<Any>> = apps.map { Found(Kind.APPS, it.key, listOf(it.searchName), it) } +
        shortcuts + sources.settings + sources.contacts
    val results = Search.run(query, entries, { e -> if (e.kind == Kind.APPS) stats.entries[e.key]?.weight ?: 0.0 else 0.0 }, { Answers.of(it) }, check)
        .withShortcutsOfOneApp({ (it.value as HomeApp).packageName }) { one ->
            // The app's menu's shortcuts: its own activity's, manifest first, then by rank (1.2); not its cached chats.
            shortcuts.filter { (it.value as SearchShortcut).owner === one.value && !it.value.hit.info.isCached }
                .sortedWith(compareBy({ !(it.value as SearchShortcut).hit.info.isDeclaredInManifest }, { (it.value as SearchShortcut).hit.info.rank }))
        }
    Log.d(SEARCH_TAG, "searched ${entries.size} items in ${fixed((nanoTime() - start) / 1e6, 2)} ms")
    return results
}

@Composable
internal fun Drawer(apps: List<HomeApp>, stats: LaunchStats, sources: SearchSources, ui: HomeUi, home: HomeContext) {
    // The file's tabs, or the default categories while it has none of its own (lor-znz1).
    val tabs = home.tabs
    val current = ui.tab.coerceIn(tabs.indices)
    val platform = home.actions
    // Quick dial's counts, read up to now each time the drawer opens (lor-2imw).
    val opens by platform.opens.collectAsStateWithLifecycle()
    LaunchedEffect(ui.drawer) { if (ui.drawer) platform.readUsage() }
    // Quick dial's card holds LoR's reader while it shows, as home's header does.
    val quickShown = ui.drawer && tabs[current].kind == TabKind.QUICK
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(quickShown, lifecycle) { if (quickShown) lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { platform.holdLor() } }
    val reads = platform.lor.value
    // Greyed while the kept reply isn't current or the last read failed, as the lor panel's lists are.
    val card = quickCard(reads.home?.one, reads.current && !reads.failed, reads.at, platform.zone)
    val people = remember(apps, sources.shortcuts) { quickPeople(apps, sources, platform.now()) }
    val quick = QuickParts(opens, card, people)
    val open = ui.searchOpen
    // Something typed makes it a search, recorded with the text as typed.
    val searching = open && ui.query.isNotBlank()
    val at = if (searching) At(LaunchFrom.SEARCH, query = ui.query) else At(LaunchFrom.DRAWER)
    // Each keystroke starts a search off the main thread and cancels the one before (launcher polish 5.1).
    val results by produceState(Results.empty<Any>(""), ui.query, apps, sources, stats) {
        val q = ui.query
        value = if (q.isBlank()) Results.empty(q) else withContext(Dispatchers.Default) {
            val job = coroutineContext.job
            searchAll(q, apps, sources, stats) { job.ensureActive() }
        }
    }
    // Results for the text in the field; "nothing" waits for them so it doesn't flicker while typing.
    val fresh = results.query == ui.query
    // While the app list loads (launcher polish 3.2), nothing matches, but there's nothing to say yet.
    val nothing = searching && fresh && results.nothing && apps.isNotEmpty()
    val ways = remember(nothing, ui.query, sources.targets) { if (nothing) elsewhere(sources.targets, ui.query) else emptyList() }
    // LoR's answer for the text (lor-uh4l), asked a moment after typing stops, so each keystroke
    // doesn't make a round trip. Reading it changes nothing; only a tap on a row acts.
    val lorFound by produceState<LorFound?>(null, ui.query, searching) {
        val q = ui.query
        if (!searching || !asksLor(q)) {
            value = null
            return@produceState
        }
        value = LorFound.Waiting(q)
        delay(LOR_ASK_AFTER_MS)
        value = try {
            LorFound.Read(q, platform.findLor(q.trim()))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            LorFound.Failed(q, e.message?.takeIf { it.isNotBlank() }?.let { if (it.endsWith(".")) it else "$it." } ?: "LoR didn't answer.")
        }
    }
    var focused by remember { mutableStateOf(false) }
    // The field's text and cursor; a chip or a home press changes ui.query, which puts the cursor at the end.
    var field by remember { mutableStateOf(TextFieldValue(ui.query, TextRange(ui.query.length))) }
    if (field.text != ui.query) field = TextFieldValue(ui.query, TextRange(ui.query.length))
    val focus = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    // Opened with the field grown, when the file asks (launcher polish 5.5), once the drawer has
    // settled open (7.1), so a swipe that goes back down leaves no keyboard.
    val settledOpen by remember { derivedStateOf { ui.drawer && !ui.grid.follow.held && ui.drawerShown >= 1f } }
    LaunchedEffect(settledOpen) {
        if (settledOpen && home.file?.drawer?.keyboard == true) ui.searchOpen = true
    }
    // The field takes the keyboard as it grows; folded, the keyboard goes with it.
    LaunchedEffect(open) {
        if (open) {
            focus.requestFocus()
            keyboard?.show()
        } else if (focused) {
            keyboard?.hide()
            focusManager.clearFocus()
        }
    }
    // Leaving the drawer puts the keyboard away once the move commits (lor-3lm3): a finger that
    // takes the drawer and lets it fall back leaves the field and its keyboard as they were.
    LaunchedEffect(ui.drawer) {
        if (!ui.drawer && focused) {
            keyboard?.hide()
            focusManager.clearFocus()
        }
    }
    // Where each result's icon is, by its entry's key, so Go grows its app out of it (launcher polish 7.4).
    val spots = remember(results) { HashMap<String, IconSpot>() }
    fun go() {
        val r = if (fresh) results else searchAll(ui.query, apps, sources, stats)
        val first = r.go
        if (first != null) openFound(first.value, at, home, spots["q:${first.key}"]) else elsewhere(sources.targets, ui.query).firstOrNull()?.let { home.actions.elsewhere(it, ui.query) }
    }
    // The tab's name, shown above the bar for a moment after a switch; the time makes each switch its own.
    var flash by remember { mutableStateOf<Pair<String, Long>?>(null) }
    LaunchedEffect(flash) {
        if (flash != null) {
            delay(FLASH_MS)
            flash = null
        }
    }
    // The tabs as pages (lor-3lm3). `ui.tab` is the tab chosen; the pager turns to it, and a swipe
    // that settles on another page chooses that one. Read `latestTabs` inside the collector so live
    // tab additions/renames while the drawer is open never leave `ui.tab` and the visible page out of sync.
    val latestTabs by rememberUpdatedState(tabs)
    val pager = rememberPagerState(initialPage = current) { latestTabs.size }
    LaunchedEffect(tabs.size) {
        val clamped = ui.tab.coerceIn(tabs.indices)
        if (clamped != ui.tab) ui.tab = clamped
    }
    LaunchedEffect(current) { if (pager.targetPage != current) pager.animateScrollToPage(current) }
    LaunchedEffect(pager) {
        snapshotFlow { pager.settledPage }.collect { page ->
            settledDrawerTab(page, ui.tab, latestTabs)?.let { (next, name) ->
                ui.tab = next
                flash = name to nanoTime()
            }
        }
    }
    // The bar marks the page the pager is turning to, so it moves with the swipe, not after it.
    val marked = if (pager.isScrollInProgress) pager.targetPage.coerceIn(tabs.indices) else current
    // A result opens only while the results are for the text in the field (as Go does): a tap on
    // one drawn for older text would open something the next frame replaces.
    val live = { resultsLive(searching, results.query, ui.query) }
    val drag = remember {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput || available.y == 0f) return Offset.Zero
                // A drag on the list puts the keyboard away so the list can be read (as Kvaesitso does).
                if (focused) {
                    // Hidden as well as unfocused, so the keyboard goes whatever losing focus does.
                    keyboard?.hide()
                    focusManager.clearFocus()
                }
                // A swipe down while the field is empty folds it back.
                if (available.y > 0 && ui.searchOpen && ui.query.isBlank()) ui.foldSearch()
                return Offset.Zero
            }
        }
    }
    // The list and the controls end at the keyboard: only the drawer lifts, never the grid (lor-sqfe).
    BoxWithConstraints(Modifier.fillMaxSize().background(Bg).swallowTaps().cellInsetsPadding().imePadding()) {
        val columns = LocalHomeLook.current.columnsFor(maxWidth.value).drawer
        val goKey = if (focused && fresh) results.go?.key else null
        val now = home.actions.now()
        // Each tab keeps its own place, and the results theirs, so clearing a search or swiping
        // back to a tab finds it where it was; a fold keeps them too (lor-3lm3).
        val browse = remember(tabs.size) { List(tabs.size) { LazyGridState() } }
        val found = rememberLazyGridState()
        // A named state's scroll (only the lab asks, lor-xdoi), once the tab is on screen.
        val scrollDensity = LocalDensity.current.density
        if (ui.fixtureRequests) LaunchedEffect(ui.scrollRequest, current) {
            val dp = ui.scrollRequest
            if (dp > 0) {
                ui.scrollRequest = 0
                browse[current].scrollBy(dp * scrollDensity)
            }
        }
        // New results start at their best, by the field.
        LaunchedEffect(results) { found.scrollToItem(0) }
        // The floating controls' height, which the list keeps clear below its last row.
        var controlsPx by remember { mutableIntStateOf(0) }
        val controls = with(LocalDensity.current) { controlsPx.toDp() }
        val folds = { ui.searchOpen && ui.query.isBlank() }
        Box(Modifier.fillMaxSize().nestedScroll(drag)) {
            if (searching) {
                val entries = remember(results, goKey, lorFound, nothing) {
                    searchEntries(results, goKey, lorEntries(lorFound, results.query, askedElsewhere = nothing), lorFirst(lorFound))
                }
                // Results run upward from the field, the best nearest it (Kvaesitso's bottom search bar).
                EntryGrid(entries, found, columns, reversed = true, controls, folds, at, home, spots, live, Modifier.fillMaxSize())
            } else {
                // A swipe sideways turns to the next tab. The grid's finger leaves it to the pager:
                // the drawer's cell has no page beside it. While the field is open the tabs are
                // folded away, so the page stays.
                HorizontalPager(
                    pager, Modifier.fillMaxSize(), userScrollEnabled = !open, key = { tabs[it].name },
                    // A fifth of the way turns the page, as a fifth of the width turns a Home page.
                    flingBehavior = PagerDefaults.flingBehavior(pager, snapPositionalThreshold = FollowMotion.COMMIT_SHARE_H),
                ) { page ->
                    val tab = tabs[page]
                    // Now is read again each time the drawer opens, so quick dial ranks for the hour it opens in.
                    val built = remember(tab, apps, home.file, stats, quick.opens, quick.card, quick.people, ui.drawer, home.actions.zone) {
                        build(tab, apps, home.file, stats, quick, now, home.actions.zone)
                    }
                    Box(Modifier.fillMaxSize().labAnchor("drawer-page:${tab.name}")) {
                        EntryGrid(built, browse[page], columns, reversed = false, controls, folds, at, home, spots, live, Modifier.fillMaxSize())
                        if (built.letters.isNotEmpty()) LetterRail(built.letters, browse[page], Modifier.align(Alignment.CenterEnd).padding(bottom = controls))
                    }
                }
            }
        }
        // The list fades out under the controls, as the mock's does.
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(controls + 24.dp)
                .background(Brush.verticalGradient(0f to Color.Transparent, 0.6f to Bg.copy(alpha = 0.9f))),
        )
        // The tab's name, just above the bar.
        val name = flash?.first
        AnimatedVisibility(
            name != null && !open,
            Modifier.align(Alignment.BottomCenter).padding(bottom = BarHeight + 28.dp),
            enter = fadeIn(Motion.quick()),
            exit = fadeOut(Motion.move()),
        ) {
            Text((name ?: "").uppercase(), style = Type.label.copy(color = Mute, fontSize = 12.sp, letterSpacing = 0.1.em))
        }
        // The controls, upward from the bottom: the bar with the search button, or the field; above
        // the field, the recent searches while it is empty, the answer, or the ways out of an empty
        // search. At most 560 dp wide, centred, within the thumb's reach.
        Column(
            Modifier.align(Alignment.BottomCenter).widthIn(max = 560.dp).fillMaxWidth().padding(bottom = 16.dp).onSizeChanged { controlsPx = it.height },
        ) {
            if (nothing) NoResults(ui.query, ways, line = results.answer == null && !lorFoundAny(lorFound, results.query)) { home.actions.elsewhere(it, ui.query) }
            // A quick answer (launcher polish 5.4) is the result nearest the field; it opens nothing, so Go passes it by.
            if (searching) results.answer?.let { AnswerCard(it) }
            // Recent searches, while the field is open and empty (launcher polish 5.5).
            if (open && !searching && stats.searches.isNotEmpty()) {
                RecentSearches(stats.searches, { ui.query = it }, home.actions::clearSearches)
            }
            BoxWithConstraints(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 10.dp), contentAlignment = Alignment.Center) {
                // The field grows out of the button as the tabs fold away.
                val grown by animateFloatAsState(if (open) 1f else 0f, Motion.move(), label = "search")
                val full = maxWidth
                Row(verticalAlignment = Alignment.CenterVertically) {
                    AnimatedVisibility(!open, enter = fadeIn(Motion.move()) + expandHorizontally(Motion.move()), exit = fadeOut(Motion.quick()) + shrinkHorizontally(Motion.move())) {
                        Row {
                            // Search keeps its size; tabs keep 48 dp width and scroll when they overflow (lor-gu38).
                            TabBar(tabs, marked, tabWidth(full.value, tabs.size).dp, tabBarMaxWidth(full.value).dp) { i ->
                                if (i != ui.tab) flash = tabs[i].name to nanoTime()
                                ui.tab = i
                            }
                            Spacer(Modifier.width(BarSize.GAP.dp))
                        }
                    }
                    if (open) {
                        SearchField(
                            lerp(BarHeight, full, grown),
                            field,
                            { field = it; ui.query = it.text },
                            focus,
                            { focused = it },
                            ::go,
                            ui::foldSearch,
                        )
                    } else {
                        SearchButton { ui.searchOpen = true }
                    }
                }
            }
        }
    }
}

/**
 * One list of the drawer: a tab's entries, or the search results [reversed], running upward from
 * the field. A swipe it can't take, at its top or its end, moves the launcher's grid (lor-qdmy;
 * 7.1's pull down), except a swipe down while the search is open and empty, which [folds] it.
 */
@Composable
private fun EntryGrid(built: Built, state: LazyGridState, columns: Int, reversed: Boolean, controls: androidx.compose.ui.unit.Dp, folds: () -> Boolean, at: At, home: HomeContext, spots: HashMap<String, IconSpot>, live: () -> Boolean, modifier: Modifier) {
    LazyVerticalGrid(
        GridCells.Fixed(columns),
        modifier.scrollsInGrid { (folds() && it == Way.UP) || listTakes(it, state.canScrollForward, state.canScrollBackward, reversed) },
        state = state,
        contentPadding = PaddingValues(start = 8.dp, end = if (built.letters.isEmpty()) 8.dp else 28.dp, top = 8.dp, bottom = controls + 28.dp),
        reverseLayout = reversed,
        verticalArrangement = Arrangement.spacedBy(12.dp, if (reversed) Alignment.Bottom else Alignment.Top),
    ) {
        items(built.entries, key = { it.key }, span = { if (it is Entry.Tile) GridItemSpan(1) else GridItemSpan(maxLineSpan) }) { e ->
            when (e) {
                is Entry.Header -> SectionHeader(e.title, e.sub)
                is Entry.Card -> QuickCardView(e.card, home.actions::calendar)
                is Entry.People -> PeopleRow(e.people, at, home)
                is Entry.Tile -> Box(
                    contentAlignment = Alignment.TopCenter,
                ) {
                    // Go's target, while the field has focus (launcher polish 5.1): DESIGN.md's selection.
                    if (e.go) Box(Modifier.matchParentSize().selection(Round.medium))
                    MenuTile(e.app, at, home, dot = e.dot, icon = spots.getOrPut(e.key) { IconSpot() }, live = live)
                }
                is Entry.Row -> ResultRow(e.value, e.go, at, home, spots.getOrPut(e.key) { IconSpot() }, live)
                is Entry.LorHit -> LorHitRow(e.hit, at.query.orEmpty(), home, live)
                is Entry.LorMake -> LorMakeRow(e, at.query.orEmpty(), home, live)
                is Entry.Note -> Text(
                    e.text,
                    style = Type.body.copy(color = Dim, fontSize = 13.sp),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                )
                is Entry.HiddenApps -> Text(
                    "Hidden apps (${e.count})",
                    style = Type.body.copy(color = Dim, fontSize = 13.sp, textAlign = TextAlign.Center),
                    modifier = Modifier.fillMaxWidth().clickable { home.actions.settings() }.padding(vertical = 20.dp),
                )
            }
        }
    }
}

/** How long after the last keystroke the drawer asks LoR (lor-uh4l). */
private const val LOR_ASK_AFTER_MS = 300L

/** How long a tab's name shows above the bar after a switch. */
private const val FLASH_MS = 1200L

/** The recent searches as chips, with Clear last; a tap types one in. */
@Composable
private fun RecentSearches(searches: List<String>, pick: (String) -> Unit, clear: () -> Unit) {
    Row(
        Modifier.horizontalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        searches.forEach { q -> Chip(q, Txt, filled = true) { pick(q) } }
        Chip("Clear", Mute, filled = false, clear)
    }
}

@Composable
private fun Chip(text: String, color: Color, filled: Boolean, onClick: () -> Unit) {
    // The chip is small; the 48 dp around it takes the press too.
    Box(Modifier.heightIn(min = TouchTarget).clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onClick), contentAlignment = Alignment.Center) {
        Text(
            text,
            style = Type.body.copy(color = color, fontSize = 13.sp),
            maxLines = 1,
            modifier = Modifier.then(if (filled) Modifier.background(Raised, Round.pill) else Modifier).padding(horizontal = 12.dp, vertical = 6.dp),
        )
    }
}

@Composable
private fun SectionHeader(title: String, sub: String? = null) {
    Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 10.dp).semantics(mergeDescendants = true) { heading() }, verticalAlignment = Alignment.Bottom) {
        Text(title.uppercase(), style = Type.title, modifier = Modifier.weight(1f))
        sub?.let { Text(it, style = Type.body.copy(color = Dim, fontSize = 13.sp)) }
    }
}

/**
 * Quick dial's people (lor-2imw): the conversation shortcuts search holds, cached ones included,
 * of apps the drawer lists, by [recentPeople].
 */
internal fun quickPeople(apps: List<HomeApp>, sources: SearchSources, now: Long): List<SearchShortcut> {
    val owners = apps.map { Owner(it.packageName, it.id.className, it.profile) to it }
    val chats = sources.shortcuts.mapNotNull { f ->
        val hit = f.value as ShortcutHit
        if (!hit.conversation) return@mapNotNull null
        val i = hit.info
        ownerOf(owners, i.packageName, i.activityClass, i.profile)?.let { Chat(hit.label, i.lastChangedTimestamp, SearchShortcut(hit, it), manifest = i.isDeclaredInManifest, rank = i.rank, app = "${i.packageName}#${i.profile}") }
    }
    return recentPeople(chats, now).map { it.value }
}

/**
 * The A–Z rail: a tap or a drag on a letter scrolls the grid to that letter's header, after
 * Launcher3's `RecyclerViewFastScroller` (Apache-2.0), which jumps by the touch's place on the rail.
 */
@Composable
private fun LetterRail(letters: List<Pair<String, Int>>, grid: LazyGridState, modifier: Modifier) {
    val scope = rememberCoroutineScope()
    var height by remember { mutableIntStateOf(1) }
    var current by remember { mutableStateOf<String?>(null) }
    fun jump(y: Float) {
        val i = (y / height * letters.size).toInt().coerceIn(0, letters.lastIndex)
        val (letter, index) = letters[i]
        if (letter != current) {
            current = letter
            scope.launch { grid.scrollToItem(index) }
        }
    }
    Column(
        modifier
            .fillMaxHeight()
            .width(28.dp)
            .padding(vertical = 8.dp)
            .onSizeChanged { height = it.height.coerceAtLeast(1) }
            // Every vertical drag here is the rail's, never the grid's.
            .scrollsInGrid { true }
            .pointerInput(letters) {
                awaitEachGesture {
                    val down = awaitFirstDown()
                    jump(down.position.y)
                    down.consume()
                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull() ?: break
                        if (!change.pressed) break
                        jump(change.position.y)
                        change.consume()
                    }
                    current = null
                }
            }
            .semantics { contentDescription = "Jump to a letter" },
        verticalArrangement = Arrangement.SpaceEvenly,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        letters.forEach { (letter, _) ->
            Text(letter, style = Type.body.copy(color = if (letter == current) Or else Mute, fontSize = 12.sp, fontWeight = FontWeight.Medium))
        }
    }
}
