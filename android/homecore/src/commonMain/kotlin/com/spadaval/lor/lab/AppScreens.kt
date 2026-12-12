@file:OptIn(ExperimentalTime::class)

package com.spadaval.lor.lab

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import com.spadaval.lor.lor.DayPage
import com.spadaval.lor.lor.LorPanel
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.T3Link
import com.spadaval.lor.data.OsGrant
import com.spadaval.lor.data.Sensor
import com.spadaval.lor.data.syncSummary
import com.spadaval.lor.home.BrokenUi
import com.spadaval.lor.home.ContactsUi
import com.spadaval.lor.home.HiddenUi
import com.spadaval.lor.home.HomeLook
import com.spadaval.lor.home.HomePage
import com.spadaval.lor.home.HomeSettings
import com.spadaval.lor.home.HomeSettingsActions
import com.spadaval.lor.home.HomeSettingsUi
import com.spadaval.lor.home.IconPackUi
import com.spadaval.lor.home.SettingsEdit
import com.spadaval.lor.home.SettingsFileUi
import com.spadaval.lor.home.TabKind
import com.spadaval.lor.home.TabUi
import com.spadaval.lor.home.defaultTabs
import com.spadaval.lor.home.tabLetter
import com.spadaval.lor.ui.AboutPage
import com.spadaval.lor.ui.BackupPage
import com.spadaval.lor.ui.CaptureActions
import com.spadaval.lor.ui.CapturePage
import com.spadaval.lor.ui.ConnectionActions
import com.spadaval.lor.ui.ConnectionDraft
import com.spadaval.lor.ui.ConnectionUi
import com.spadaval.lor.ui.LiveUpdatesUi
import com.spadaval.lor.ui.LorServerPage
import com.spadaval.lor.ui.LorTheme
import com.spadaval.lor.ui.Raised
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.SensorAccess
import com.spadaval.lor.ui.SensorsActions
import com.spadaval.lor.ui.SensorsTab
import com.spadaval.lor.ui.SensorsUi
import com.spadaval.lor.ui.SettingsIndex
import com.spadaval.lor.ui.SettingsIndexActions
import com.spadaval.lor.ui.SettingsIndexUi
import com.spadaval.lor.ui.SettingsRoute
import com.spadaval.lor.ui.SettingsShell
import com.spadaval.lor.ui.SettingsStatus
import com.spadaval.lor.ui.SyncUi
import com.spadaval.lor.ui.T3Page
import com.spadaval.lor.ui.T3PairActions
import com.spadaval.lor.ui.T3PairUi
import com.spadaval.lor.ui.TimerActions
import com.spadaval.lor.ui.TimerChoicesRead
import com.spadaval.lor.ui.TimerRun
import com.spadaval.lor.ui.TimerSheet
import com.spadaval.lor.ui.Timers
import com.spadaval.lor.ui.Type
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

/*
 * The app's own screens in the lab: Settings (`where.open` SETTINGS, on the page `where.target`
 * names) and the Timer tile's sheet (TIMER_SHEET), drawn by the same functions the app calls, from
 * the fixture's parts. Taps change only what the screen itself keeps (the page, typed text, a
 * switch, the timer); nothing is sent anywhere.
 *
 * What a part has no words for, the app's are written here: a broken file's lines. Settings reads
 * the few keys of `layout.json` it shows (hidden, drawer, look) here too.
 */

/** The surface [scene] opens on, or false when it is one this file doesn't draw. */
@Composable
fun AppScreen(scene: LabScene): Boolean {
    when (scene.fixture.where.open) {
        Opened.SETTINGS -> LabSettings(scene)
        Opened.TIMER_SHEET -> LabTimerSheet(scene.fixture)
        Opened.DAY_PAGE -> LabDayPage(scene.fixture)
        else -> return false
    }
    return true
}

private fun ms(iso: String?): Long = iso?.let { Instant.parse(it).toEpochMilliseconds() } ?: 0

/**
 * The tile's sheet from the fixture's timer part. With `where.target` "pick" the picker is open;
 * "pick-fails" opens it with LoR refusing every start, so the draft it keeps can be seen.
 */
@Composable
private fun LabTimerSheet(f: Fixture) {
    var ui by remember(f) { mutableStateOf(LabPanels.timerUi(f)) }
    val fails = f.where.target == "pick-fails"
    val on = remember(f) {
        TimerActions(
            start = { id, title, done ->
                if (fails) done("LoR didn't answer. Is Tailscale on?") else {
                    val name = f.timer.intents.firstOrNull { it.id == id }?.title ?: title.ifBlank { Timers.UNLABELLED }
                    ui = ui.copy(run = TimerRun(name, ui.nowMs))
                    done(null)
                }
            },
            pause = { pause -> ui = ui.copy(run = ui.run?.copy(pausedAtMs = if (pause) ui.nowMs else null)) },
            stop = { ui = ui.copy(run = null) },
            choices = { TimerChoicesRead(LabPanels.choices(f.timer)) },
        )
    }
    LorTheme { TimerSheet(ui, on, close = {}, picking = f.where.target?.startsWith("pick") == true, typed = f.where.typed) }
}

/**
 * One of the LoR app's pages (`where.target`: today, time or goals; goals when unset), drawn by the
 * function the app's DayApp calls. A tap on another page's link moves to it, as the app's tabs would.
 */
@Composable
private fun LabDayPage(f: Fixture) {
    var ui by remember(f) { mutableStateOf(LabPanels.ui(f)) }
    val on = remember(f) { LabPanels.actions(f, { ui }, { ui = it }) }
    var page by remember(f) { mutableStateOf(DayPage.entries.firstOrNull { it.name.equals(f.where.target, ignoreCase = true) } ?: DayPage.GOALS) }
    // The fixture's `my_day`, which Pin and Unpin change in place (lor-iwab).
    var myDay by remember(f) { mutableStateOf(labMyDay(f.layout)) }
    val day = com.spadaval.lor.lor.DayArrangement(myDay) { _, change -> myDay = runCatching { change(myDay) }.getOrDefault(myDay) }
    // `where.typed` names the goal or habit open on Goals, as "goal:<id>" or "habit:<id>".
    LorTheme { key(page) { LorPanel(ui, on, page = page, navigate = { page = it }, day = day, chosen = f.where.typed.ifEmpty { null }) } }
}

/** A sensor row's grant and words as the app's screen would read them from Android. */
private fun access(r: SensorRow) = SensorAccess(
    grant = when {
        r.limited -> OsGrant.PARTIAL
        r.allowed -> OsGrant.FULL
        else -> OsGrant.NONE
    },
    detail = r.status ?: if (r.allowed) "Allowed." else "Needs permission.",
    action = r.action ?: if (r.allowed || r.limited) null else "Allow",
)

/** Settings: the shell on the fixture's page, which taps change. */
@Composable
private fun LabSettings(scene: LabScene) {
    val f = scene.fixture
    val s = f.settings
    val p = f.phone
    var route by remember(f) { mutableStateOf(SettingsRoute.of(f.where.target)) }
    val read = remember(f) { readSettings(f) }
    var locked by remember(f) { mutableStateOf(read.file?.locked) }
    // My Day's page moves and hides sections in place (lor-iwab); the lab's other pages show the fixture as it is.
    var myDay by remember(f) { mutableStateOf(read.file?.myDay) }
    val wide = scene.widthDp >= HomeLook.WIDE_DP

    val rows = p.sensors.mapNotNull { row -> Sensor.entries.firstOrNull { it.key == row.key }?.let { it to row } }.toMap()
    val on = remember(f) { mutableStateMapOf<Sensor, Boolean>().apply { putAll(rows.mapValues { it.value.on }) } }
    val collected = p.sync.collected.mapNotNull { (k, n) -> Sensor.entries.firstOrNull { it.key == k }?.let { it to n } }.toMap()
    val at = ms(p.sync.lastAt)
    val sensors = SensorsUi(
        SyncUi(
            lastSyncAt = at,
            summary = if (p.sync.lastAt == null) "Never synced." else syncSummary(collected, p.sync.uploaded, p.sync.pending),
            uploadedTotal = p.sync.uploaded.toLong(),
            lastUploadAt = if (p.sync.uploaded > 0) at else 0,
            pending = p.sync.pending,
            errors = p.sync.errors.joinToString("\n"),
        ),
        on = on.toMap(),
        access = rows.mapValues { access(it.value) },
        now = ms(f.clock.now),
        liveUpdates = LiveUpdatesUi(p.permissions["notifications"] ?: true, p.permissions["live-updates"] ?: true),
    )

    // The fixture holds no secret, only that one is set: stand-ins fill the fields.
    var draft by remember(f) {
        mutableStateOf(ConnectionDraft(s.serverUrl, if (s.cloudflare) "lab-phone.access" else "", if (s.cloudflare) "lab-secret" else "", s.backupUrl, if (s.backupToken) "lab-backup-token-of-32-characters" else "", s.deviceName))
    }
    val link = LabPanels.link(f.t3.status)
    val reach = LabPanels.setup(f).lor.takeIf { s.serverUrl.isNotBlank() }
    val connection = ConnectionUi(draft, s.problem, s.result)
    val change = ConnectionActions(change = { draft = it })
    val home = HomeSettingsUi(
        file = read.file?.let { r -> myDay?.let { r.copy(myDay = it) } ?: r },
        broken = read.broken,
        wide = wide,
        packs = s.iconPacks.map { IconPackUi(packOf(it), it) },
        dots = p.permissions["notifications"] ?: true,
        contacts = ContactsUi(on = p.permissions["contacts"] ?: true),
    )
    val homeOn = HomeSettingsActions(
        edit = { _, e -> if (e is SettingsEdit.Day) myDay = myDay?.let { d -> runCatching { e.change(d) }.getOrDefault(d) } },
        icon = { Placeholder(it.label) },
    )
    LorTheme {
        SettingsShell(route, back = if (route == SettingsRoute.INDEX) null else { { route = SettingsRoute.INDEX } }) {
            when (route) {
                SettingsRoute.INDEX -> SettingsIndex(
                    SettingsIndexUi(
                        lor = SettingsStatus.lor(s.serverUrl, s.cloudflare, reach),
                        t3 = SettingsStatus.t3(link, f.t3.server),
                        backup = SettingsStatus.backup(s.backupUrl, s.backupToken),
                        sensors = SettingsStatus.sensors(sensors.states),
                        homeLayout = SettingsStatus.homeLayout(read.file?.look, wide),
                        myDay = SettingsStatus.myDay(myDay),
                        drawer = SettingsStatus.drawer(read.file?.tabs?.size ?: 0, read.file?.autoTabs == true),
                        icons = SettingsStatus.icons(s.iconPack, read.file?.look?.themedIcons == true),
                        locked = locked,
                        isHome = p.permissions["home"] ?: true,
                        version = "(lab)",
                        attention = SettingsStatus.attention(s.serverUrl, reach, link, sensors.states),
                    ),
                    SettingsIndexActions(open = { route = it }, lock = { locked = it }),
                )
                SettingsRoute.LOR -> LorServerPage(connection, change)
                SettingsRoute.BACKUP -> BackupPage(connection, change)
                SettingsRoute.T3 -> {
                    var address by remember { mutableStateOf(f.t3.server) }
                    var token by remember { mutableStateOf("") }
                    var paired by remember { mutableStateOf(link != T3Link.NOT_PAIRED) }
                    T3Page(
                        T3PairUi(address, token, paired, status = if (paired) SettingsStatus.t3(link, address) else "Not paired"),
                        T3PairActions({ address = it }, { token = it }, pair = { paired = true; token = "" }, forget = { paired = false }),
                    )
                }
                SettingsRoute.SENSORS -> SensorsTab(sensors, SensorsActions(turn = { sensor, v -> on[sensor] = v }))
                SettingsRoute.HOME_LAYOUT -> HomeSettings(home, homeOn, HomePage.LAYOUT)
                SettingsRoute.DRAWER -> HomeSettings(home, homeOn, HomePage.DRAWER)
                SettingsRoute.ICONS -> HomeSettings(home, homeOn, HomePage.ICONS)
                SettingsRoute.MY_DAY -> HomeSettings(home, homeOn, HomePage.MY_DAY)
                SettingsRoute.CAPTURE -> CapturePage(canAddTile = true, CaptureActions())
                SettingsRoute.ABOUT -> AboutPage("(lab)")
            }
        }
    }
}

/** A lab icon pack's package name, made from its label. */
private fun packOf(label: String) = "lab.pack." + label.lowercase().filter { it.isLetterOrDigit() }

/** A hidden app's icon in the lab: its first letter on a Raised tile. */
@Composable
private fun Placeholder(label: String) {
    Box(Modifier.size(40.dp).background(Raised, Round.small), contentAlignment = Alignment.Center) {
        Text(tabLetter(label), style = Type.title)
    }
}

internal class SettingsRead(val file: SettingsFileUi?, val broken: BrokenUi?)

/**
 * The parts of the fixture's `layout.json` Settings shows. No file is a first run's, which
 * the app starts with the default tabs. A version other than 2 is the broken file, shown over the
 * last good one, with the parser's words for it.
 */
internal fun readSettings(f: Fixture): SettingsRead {
    val layout = f.layout ?: return SettingsRead(SettingsFileUi(tabs = DEFAULT_TABS), null)
    val version = layout["version"]?.jsonPrimitive?.intOrNull
    if (version != 2) {
        return SettingsRead(
            null,
            BrokenUi(
                line = "layout.json has an error. Showing the last good layout.",
                message = "version: must be 2 (or 1, which is converted), got ${version ?: "nothing"}",
                action = "Use the last good layout",
            ),
        )
    }
    val hidden = (layout["hidden"] as? JsonArray).orEmpty().map { it.jsonPrimitive.content }.map { ref ->
        val work = ref.startsWith("work:")
        val name = ref.removePrefix("work:")
        val app = f.apps.list.firstOrNull { it.work == work && (it.ref.removePrefix("work:") == name || it.pkg == name) }
        HiddenUi(ref, app?.label ?: ref, name.substringBefore('/'), work, app != null)
    }
    val drawer = layout["drawer"] as? JsonObject
    val own = (drawer?.get("tabs") as? JsonArray)?.map { it as JsonObject }?.map { t ->
        val kind = when (t.text("kind")) { "quick" -> TabKind.QUICK; "all" -> TabKind.ALL; else -> TabKind.LIST }
        TabUi(t.text("name") ?: "", t.text("icon") ?: "", kind, (t["apps"] as? JsonArray)?.size ?: 0)
    }
    // No tabs of its own: the default categories, as the drawer draws them (lor-znz1).
    val sorted = if (own == null) defaultTabs(f.apps.list.map { it.toHome() }).map { TabUi(it.name, it.icon, it.kind, it.apps.size) } else null
    val tabs = own ?: sorted!!
    val iconPack = f.settings.iconPack?.let(::packOf)
    return SettingsRead(
        SettingsFileUi(hidden, tabs, tabs.size < MAX_TABS, readLook(layout["look"] as? JsonObject).let { if (iconPack != null) it.copy(iconPack = iconPack) else it }, drawer?.bool("keyboard") ?: false, locked = layout.bool("locked") ?: false, autoTabs = sorted != null && sorted.size > DEFAULT_TABS.size, myDay = labMyDay(layout)),
        null,
    )
}

/** `my_day` (lor-iwab), parsed as the phone parses it; the default when there is none. */
internal fun labMyDay(layout: JsonObject?): com.spadaval.lor.home.MyDay =
    (layout?.get("my_day") as? JsonObject)?.let { com.spadaval.lor.home.MyDay.parse(com.spadaval.lor.json.JSONObject(it.toString())) } ?: com.spadaval.lor.home.MyDay()

/** `look`, leniently: what is there and reads, else the default. */
private fun readLook(look: JsonObject?): HomeLook {
    look ?: return HomeLook()
    val d = HomeLook()
    val grid = look["grid"] as? JsonObject
    fun cols(name: String, def: HomeLook.Columns) = (grid?.get(name) as? JsonObject)?.let { c -> HomeLook.Columns(c.int("home") ?: def.home, c.int("drawer") ?: def.drawer) } ?: def
    return HomeLook(
        grid = HomeLook.Grid(cols("narrow", HomeLook.NARROW), cols("wide", HomeLook.WIDE)),
        labels = look.bool("labels") ?: d.labels,
        labelSize = look.int("labelSize") ?: d.labelSize,
        iconSize = look.int("iconSize") ?: d.iconSize,
        iconPack = look.text("iconPack"),
        themedIcons = look.bool("themedIcons") ?: d.themedIcons,
        iconShape = HomeLook.IconShape.entries.firstOrNull { it.id == look.text("iconShape") } ?: d.iconShape,
        header = HomeLook.Header.entries.firstOrNull { it.id == look.text("header") } ?: d.header,
    )
}

private fun JsonObject.text(key: String) = (get(key) as? JsonPrimitive)?.takeIf { it.isString }?.content
private fun JsonObject.int(key: String) = (get(key) as? JsonPrimitive)?.intOrNull
private fun JsonObject.bool(key: String) = (get(key) as? JsonPrimitive)?.booleanOrNull

/** The app's `Drawer.DEFAULT_TABS` and `Drawer.MAX_TABS`. */
private val DEFAULT_TABS = listOf(TabUi("Quick dial", "bolt", TabKind.QUICK), TabUi("All", "all", TabKind.ALL))
private const val MAX_TABS = 8
