package com.spadaval.lor.lab

import androidx.compose.foundation.ScrollState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.spadaval.lor.agent.AgentPage
import com.spadaval.lor.agent.InGrid
import com.spadaval.lor.home.BackHandler
import com.spadaval.lor.home.LauncherPages
import com.spadaval.lor.home.SetupActions
import com.spadaval.lor.home.cellInsetsPadding
import com.spadaval.lor.home.listTakes
import com.spadaval.lor.home.scrollsInGrid
import com.spadaval.lor.lor.AssistantPanel
import com.spadaval.lor.lor.LorBlockKind
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import com.spadaval.lor.home.AppOpens
import com.spadaval.lor.home.AppShortcut
import com.spadaval.lor.home.AppsLoad
import com.spadaval.lor.home.Cell
import com.spadaval.lor.home.Folder
import com.spadaval.lor.home.Found
import com.spadaval.lor.home.HomeApp
import com.spadaval.lor.home.HomeScreen
import com.spadaval.lor.home.HomeUi
import com.spadaval.lor.home.Ink
import com.spadaval.lor.home.Kind
import com.spadaval.lor.home.LaunchStats
import com.spadaval.lor.home.LayoutError
import com.spadaval.lor.home.LayoutFile
import com.spadaval.lor.home.LayoutState
import com.spadaval.lor.home.LorRead
import com.spadaval.lor.home.Match
import com.spadaval.lor.home.OpenFolder
import com.spadaval.lor.home.Panel
import com.spadaval.lor.home.PlaceholderPlatform
import com.spadaval.lor.home.SearchContact
import com.spadaval.lor.home.SearchTargets
import com.spadaval.lor.home.ShortcutHit
import com.spadaval.lor.home.Spot
import com.spadaval.lor.home.StackBlock
import com.spadaval.lor.home.AppCategory
import com.spadaval.lor.home.WidgetProvider
import com.spadaval.lor.home.WidgetSize
import com.spadaval.lor.home.addWidget
import com.spadaval.lor.home.tabsFor
import com.spadaval.lor.home.opensKey
import com.spadaval.lor.net.DeviceHome
import com.spadaval.lor.ui.LorTheme
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.TimeZone
import kotlin.time.Instant
import com.spadaval.lor.home.SearchSources as HomeSources
import com.spadaval.lor.home.SettingsPage as HomeSettingsPage

/*
 * Home in the lab (version `current`, lor-xdoi): the phone's own HomeScreen from homecore, drawn
 * from a fixture. The fixture stands in for everything the app reads from Android and LoR: the app
 * list, `layout.json`, the launch counts, search's sources, LoR's `/device/home` reply (never read
 * from LoR), the dots, the clock; [LabPlatform] draws the agent page, the LoR panel, LoR's blocks
 * and the set-up card with lor-rgx4's functions from the same fixture, and answers the rest with
 * placeholders (icons, widgets). Where the screen is (`where`) is applied once home has drawn its
 * first frame.
 */

/** The work profile's user, as `UserHandle.toString()` writes it on a phone. */
private const val WORK = "UserHandle{10}"
private const val MAIN = "UserHandle{0}"

/** A fixture's app as home's model holds it. */
fun App.toHome(): HomeApp = HomeApp(
    label, pkg, cls, work,
    key = "$pkg/$cls#${if (work) WORK else MAIN}",
    profile = if (work) WORK else MAIN,
    firstInstalled = Instant.parse(installed).toEpochMilliseconds(),
    category = category?.let { c -> AppCategory.entries.firstOrNull { it.name.equals(c, ignoreCase = true) } },
)

/** The fixture's `layout.json` as home's store would read it: a file that doesn't parse shows its last good one, which the lab has none of. */
fun Fixture.layoutState(): LayoutState {
    val text = layout?.toString() ?: return LayoutState.Ready(LayoutFile.firstRun(apps.list.map { it.pkg }.toSet(), emptyList()))
    return try {
        LayoutState.Ready(LayoutFile.parse(text))
    } catch (e: LayoutError) {
        // The phone shows the last good file under the banner; the lab's broken fixture keeps the demo layout as that.
        val good = runCatching { LayoutFile.parse(Parts.demoLayout.toString()) }.getOrNull()
        LayoutState.Broken(e.message ?: "the file can't be read", good)
    }
}

/** What the app's store builds for search from the phone, from the fixture's lists. */
fun Fixture.searchSources(apps: List<HomeApp>): HomeSources {
    val shortcuts = search.shortcuts.mapIndexed { i, s ->
        val owner = apps.firstOrNull { it.packageName == s.pkg }
        val hit = ShortcutHit(
            AppShortcut("lab-$i", s.pkg, owner?.id?.className, owner?.profile ?: MAIN, s.label, null, isCached = s.conversation, rank = i, lastChangedTimestamp = Instant.parse(clock.now).toEpochMilliseconds() - i * 60_000L),
            s.conversation,
        )
        Found<Any>(Kind.SHORTCUTS, "s:${s.pkg}/lab-$i#${owner?.profile ?: MAIN}", listOf(Match.prepare(s.label)), hit)
    }
    val settings = search.settingsPages.mapNotNull { p -> HomeSettingsPage.ALL.firstOrNull { it.title == p.title } }
        .map { HomeSettingsPage.found<Any>(it, it) }
    val contacts = search.contacts.mapIndexed { i, c ->
        val contact = SearchContact(i.toLong(), "lab-$i", c.name, c.numbers)
        Found<Any>(Kind.CONTACTS, "c:$i", listOf(Match.prepare(c.name)), contact, c.numbers.map { n -> n.filter(Char::isDigit) })
    }
    return HomeSources(SearchTargets("Chrome", "Play Store"), shortcuts, settings, contacts)
}

/** The launch counts search ranks by, keyed as home keys apps. */
fun Fixture.launchStats(apps: List<HomeApp>): LaunchStats {
    val now = Instant.parse(clock.now).toEpochMilliseconds()
    val byRef = apps.associateBy { (if (it.id.work) "work:" else "") + "${it.packageName}/${it.id.className}" }
    val entries = search.launches.mapNotNull { (ref, n) -> byRef[ref]?.let { it.key to LaunchStats.Entry(n, n.toDouble(), now - 3_600_000L) } }.toMap()
    return LaunchStats(entries, search.searches)
}

/** Quick dial's counts, made so its ranking for the fixture's hour is [SearchSources.quickDial]'s order. */
fun Fixture.appOpens(apps: List<HomeApp>, zone: TimeZone): AppOpens {
    val now = Instant.parse(clock.now).toEpochMilliseconds()
    val slot = com.spadaval.lor.home.HourSlot.of(Instant.parse(clock.now), zone).index
    val byRef = apps.associateBy { (if (it.id.work) "work:" else "") + "${it.packageName}/${it.id.className}" }
    val ranked = search.quickDial.mapNotNull { byRef[it] }
    val counts = ranked.mapIndexed { i, app -> opensKey(app.id) to DoubleArray(com.spadaval.lor.home.HourSlot.COUNT) { s -> if (s == slot) 40.0 - i * 4 else 0.0 } }.toMap()
    return AppOpens(counts, now, ranked.associate { opensKey(it.id) to now - 86_400_000L })
}

/** LoR's `/device/home` read as the app's reader would hold it. */
fun Fixture.lorRead(): LorRead {
    val r = lor.home
    val home = r.reply?.let { runCatching { DeviceHome.parse(it.toString()) }.getOrNull() }
    val at = r.readAt?.let(Instant::parse)
    return LorRead(home, current = r.load == Load.OK, failed = r.load == Load.FAILED || r.load == Load.STALE, at = at)
}

/**
 * The platform the lab's home draws on: the fixture's clock, LoR reply, dots and quick dial, and
 * placeholders for the rest. An edit changes the lab's own copy of the layout, with Undo, as the
 * phone's store changes the file; a press that would leave home (open an app, a settings page)
 * says in home's bar what the phone would have done.
 */
class LabPlatform(fixture: Fixture, apps: List<HomeApp>, private val ink: MutableStateFlow<Ink>, private val ui: HomeUi, start: LayoutState) : PlaceholderPlatform(
    zone = TimeZone.of(fixture.clock.zone),
    clock = { Instant.parse(fixture.clock.now) },
    lorRead = fixture.lorRead(),
    dots = MutableStateFlow(apps.filter { fixture.phone.dots.getOrElse(it.packageName) { 0 } > 0 }.map { "${it.packageName}#${it.profile}" }.toSet()),
    wallpaperInk = ink,
    opens = MutableStateFlow(fixture.appOpens(apps, TimeZone.of(fixture.clock.zone))),
) {
    private val lorSearch = fixture.lor.search

    /** The fixture's search reply answers whatever is typed (lor-uh4l); without one, LoR doesn't answer, saying its error. */
    override suspend fun findLor(query: String): com.spadaval.lor.lor.LorFind =
        lorSearch.reply?.takeIf { lorSearch.load == Load.OK }?.let(com.spadaval.lor.lor.LorFind::read)
            ?: throw IllegalStateException(lorSearch.error ?: "no answer")

    /** The layout home draws: the fixture's, then as edits leave it. */
    var layout by mutableStateOf(start)
        private set

    private val undos = ArrayDeque<LayoutFile>()

    override fun say(what: String) {
        super.say(what)
        ui.undo.say("Lab: $what", failed = false)
    }

    /** The lab has no shade: its bar says the pull opened one, so a gesture script can tell (lor-3lm3). */
    override fun openNotificationShade() = say("notification shade")

    override fun edit(done: String?, after: () -> Unit, change: (LayoutFile) -> LayoutFile) {
        val now = (layout as? LayoutState.Ready)?.file ?: return say("the broken file takes no edits")
        try {
            val next = change(now)
            // As the store does: what is written is what parses back.
            val written = LayoutFile.parse(next.toJson())
            if (written != now) {
                undos.addLast(now)
                layout = LayoutState.Ready(written)
                ui.undo.show(done ?: "Home changed.")
            }
        } catch (e: LayoutError) {
            ui.undo.say("Can't: ${e.message ?: "the layout couldn't be changed"}.", failed = false)
        }
        after()
    }

    override fun undo() {
        val before = undos.removeLastOrNull() ?: return
        layout = LayoutState.Ready(before)
    }

    override fun refused(reason: String) = ui.undo.say("Can't: $reason.", failed = false)

    /**
     * The lab has no widget host, so a picked widget is taken as bound and set up at once: its
     * block is written as the phone writes it after set-up, with an id no block has yet.
     */
    override fun addWidget(at: Cell, provider: WidgetProvider) {
        val label = provider.provider.substringAfterLast('.').ifEmpty { provider.provider }
        edit("$label is on home.") { f ->
            val ids = f.layouts.flatMap { l -> l.panels.filterIsInstance<Panel.Stack>().flatMap { it.blocks.filterIsInstance<StackBlock.Widget>() } }.map { it.id }
            f.addWidget(at, (ids.maxOrNull() ?: 0) + 1, provider.provider, WidgetSize.newHeight(110f))
        }
    }

    // ---- The panels and blocks lor-rgx4 moved: drawn from the fixture as LabPanels makes them ----

    private var panelUi by mutableStateOf(LabPanels.ui(fixture))
    /** The kind the Quick Capture sheet is open on over home, from a page's capture button; null while it is closed. */
    var capturing by mutableStateOf<com.spadaval.lor.quicksend.CaptureMode?>(null)
    var inboxOpen by mutableStateOf(false)
    private val panelOn = LabPanels.actions(
        fixture, { panelUi }, { panelUi = it }, capture = { capturing = it },
        settings = { say("LoR settings") }, inbox = { inboxOpen = true },
    )

    @Composable
    fun Inbox() {
        BackHandler { inboxOpen = false }
        AssistantPanel(panelUi, panelOn, initialInbox = true)
    }

    private val setupDone = fixture.settings.setupDone
    private val setup = LabPanels.setup(fixture)

    /** As the app's grid hands it to the panels: the cell's insets, and its scrolls arbitrated with the grid's. */
    private val inGrid = InGrid(
        insets = Modifier.cellInsetsPadding(),
        scrolls = { scroll: ScrollState, reversed: Boolean ->
            if (reversed) Modifier.scrollsInGrid { way -> listTakes(way, scroll.canScrollForward, scroll.canScrollBackward, reversed = true) }
            else Modifier.scrollsInGrid(scroll)
        },
    )

    @Composable
    override fun AgentPanel() = AgentPage(panelUi, panelOn, inGrid)

    @Composable
    override fun LorPanel() {
        // My Day's arrangement is the layout file's (lor-iwab), changed through the lab's edit with Undo.
        val file = (layout as? LayoutState.Ready)?.file
        val day = com.spadaval.lor.lor.DayArrangement(
            file?.myDay ?: com.spadaval.lor.home.MyDay(),
            if (file == null) null else { say, change -> edit(say, {}) { f -> f.copy(myDay = change(f.myDay)) } },
        )
        com.spadaval.lor.lor.LorPanel(panelUi, panelOn, inGrid, day = day, arrange = { say("My Day settings") })
    }

    @Composable
    override fun LorBlock(block: StackBlock, grid: LauncherPages, remove: (() -> Unit)?) {
        if (block is StackBlock.Pinned) {
            val kind = if (block is StackBlock.Goal) LorBlockKind.GOAL else LorBlockKind.HABIT
            return com.spadaval.lor.lor.LorBlock(kind, panelUi, panelOn, null, block.id, remove)
        }
        fun goTo(t3: Boolean): () -> Unit = { if (t3) grid.openAgent() else grid.openLor() }
        val (kind, more) = when (block) {
            StackBlock.Today -> LorBlockKind.TODAY to null
            StackBlock.NeedsYou -> LorBlockKind.NEEDS_YOU to goTo(t3 = true)
            StackBlock.Running -> LorBlockKind.RUNNING to goTo(t3 = true)
            StackBlock.T3Queue -> LorBlockKind.T3_QUEUE to goTo(t3 = true)
            StackBlock.Timer -> LorBlockKind.TIMER to null
            else -> return
        }
        com.spadaval.lor.lor.LorBlock(kind, panelUi, panelOn, more)
    }

    @Composable
    override fun SetupCard(modifier: Modifier) {
        if (!setupDone) com.spadaval.lor.home.SetupCard(setup, SetupActions(openSettings = { say("LoR settings") }), modifier)
    }
}

/** The pale wallpaper is light, so home's text takes dark ink over it, as the phone reads its hints. */
private fun inkOver(w: Wallpaper): Ink = if (w == Wallpaper.Pale) Ink.DARK else Ink.LIGHT

/** Home, drawn from [scene]'s fixture. */
@Composable
fun LabHome(scene: LabScene) {
    val f = scene.fixture
    val apps = remember(f) { f.apps.list.map { it.toHome() }.sortedBy { it.label.lowercase() } }
    val load = when {
        f.apps.load == Load.LOADING -> AppsLoad.LOADING
        apps.isEmpty() -> AppsLoad.EMPTY
        else -> AppsLoad.LOADED
    }
    val stats = remember(f, apps) { f.launchStats(apps) }
    val search = remember(f, apps) { f.searchSources(apps) }
    val ui = remember(f) { HomeUi(fixtureRequests = true) }
    // A new wallpaper changes only the ink: the layout, its edits and Undo stay, as the phone keeps them.
    val ink = remember(f) { MutableStateFlow(inkOver(scene.wallpaper)) }
    SideEffect { ink.value = inkOver(scene.wallpaper) }
    val platform = remember(f, apps) { LabPlatform(f, apps, ink, ui, f.layoutState()) }
    val layout = platform.layout
    LaunchedEffect(ui) {
        // After the first frame, as on the phone, where the first layout puts home on its start.
        withFrameNanos {}
        withFrameNanos {}
        ui.applyWhere(f.where, (layout as? LayoutState.Ready)?.file ?: (layout as? LayoutState.Broken)?.lastGood, apps)
    }
    LorTheme {
        if (platform.inboxOpen) platform.Inbox()
        else HomeScreen(apps, load, layout, 0, stats, search, ui, platform)
        // A page's capture button opens the sheet over home, as the phone's does in its own task.
        platform.capturing?.let { mode ->
            com.spadaval.lor.quicksend.QuickSendSheet(
                LabPanels.sheet(f, mode),
                com.spadaval.lor.quicksend.SheetActions(close = { platform.capturing = null }, send = { _, _, _, _, done -> done(null) }, save = { _, _, done -> done(null) }),
            )
        }
    }
}

/** The [HomeApp.key] of the app a fixture's ref names (`pkg/cls`, `work:` in front for the work profile). */
fun keyOfRef(ref: String): String {
    val work = ref.startsWith("work:")
    return "${ref.removePrefix("work:")}#${if (work) WORK else MAIN}"
}

/**
 * Puts home where [where] says: on a saved page, with the drawer, search, a folder or the overview
 * open. [apps] are the installed ones, which name the drawer's default tabs.
 */
fun HomeUi.applyWhere(where: Where, file: LayoutFile?, apps: List<HomeApp> = emptyList()) {
    where.cell?.let { (c, r) ->
        when (val panel = file?.current?.panelAt(Cell(c, r))) {
            // The file's `t3` or `lor` panel names the page left of Home that draws it.
            is Panel.T3 -> grid.panels.firstOrNull { it is Panel.T3 }?.let { grid.goTo(it.at, animate = false) }
            is Panel.Lor -> grid.panels.firstOrNull { it is Panel.Lor }?.let { grid.goTo(it.at, animate = false) }
            is Panel.Drawer -> openDrawer(false)
            is Panel.Stack -> grid.goTo(panel.at, false)
            null -> {}
        }
    }
    when (where.open) {
        Opened.DRAWER -> {
            openDrawer(animate = false)
            file?.let { f -> f.drawer.tabsFor(apps.filterNot { f.isHidden(it.id) }) }?.indexOfFirst { it.name == where.target }?.takeIf { it >= 0 }?.let { tab = it }
            scrollRequest = where.scroll
        }
        Opened.SEARCH -> {
            openDrawer(animate = false)
            searchOpen = true
            query = where.typed
        }
        Opened.FOLDER -> {
            val name = where.target ?: return
            val layout = file?.current ?: return
            for (at in layout.appsBlocks) {
                val items = layout.items(at) ?: continue
                val i = items.indexOfFirst { it is Folder && it.name == name }
                if (i >= 0) {
                    folder = OpenFolder(Spot.Apps(at, i), name, (items[i] as Folder).apps)
                    return
                }
            }
        }
        Opened.APP_MENU -> {
            // On the drawer's search when something is typed, else on home's cell.
            if (where.typed.isNotEmpty()) {
                openDrawer(animate = false)
                searchOpen = true
                query = where.typed
            }
            menuRequest = where.target?.let(::keyOfRef)
        }
        // The overview a long press on empty Home opens (lor-znz1), which replaced the home menu;
        // with the target "widgets", its widget picker over it.
        Opened.HOME_MENU -> {
            overview = true
            if (where.target == "widgets") widgetPicker = grid.cell
        }
        else -> {}
    }
}
