package com.spadaval.lor.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.T3Link
import com.spadaval.lor.data.SensorState
import com.spadaval.lor.home.HomeLook
import com.spadaval.lor.home.LorReach
import com.spadaval.lor.home.BackHandler
import com.spadaval.lor.lab.labAnchor

/*
 * The LoR app is Settings and nothing else (lor-q5rj): an index of its pages, each row saying how
 * its thing stands now, and one page at a time under a title bar with Back. The timer is a Home
 * widget, a card on My Day and the tile's sheet (TimerView.kt); the sensors are the Sensors &
 * Permissions page. This file is the frame, the index and the words of its status lines; each
 * page's drawing is beside it (ConnectionPages.kt, SensorsTab.kt, home/HomeSettings.kt).
 */

/** The widest the app's content is drawn: a phone's column, centred on a wider screen (the Fold's inner one). */
val AppWidth = 600.dp

/** [content] no wider than [AppWidth], centred in the room it is given. */
@Composable
fun AppColumn(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Box(Modifier.widthIn(max = AppWidth).fillMaxWidth()) { content() }
    }
}

/** A page of Settings: how an intent and a fixture name it ([id], empty for the index) and its [title]. */
enum class SettingsRoute(val id: String, val title: String) {
    INDEX("", "Settings"),
    LOR("lor", "LoR server"),
    T3("t3", "T3 Code"),
    BACKUP("backup", "WhatsApp backup"),
    SENSORS("sensors", "Sensors & Permissions"),
    HOME_LAYOUT("home-layout", "Home layout"),
    MY_DAY("my-day", "My Day"),
    DRAWER("drawer", "Drawer categories"),
    ICONS("icons", "Icon pack"),
    CAPTURE("capture", "Quick Capture & tiles"),
    ABOUT("about", "About");

    companion object {
        /** The page [id] names; the index for null or a name no page has. */
        fun of(id: String?): SettingsRoute = entries.firstOrNull { it.id == id } ?: INDEX
    }
}

/**
 * The frame of every page: the page's title, with Back when [back] isn't null (every page but the
 * index), over [content]. Both keep to [AppColumn], so on the Fold's inner screen no field or row
 * runs the width of the screen. The content is padded off the navigation bar and the keyboard.
 */
@Composable
fun SettingsShell(route: SettingsRoute, back: (() -> Unit)?, content: @Composable () -> Unit) {
    // The content colour is set here: the launcher's pages draw Material text, which is black without one.
    // The system's Back is the title bar's.
    BackHandler(enabled = back != null) { back?.invoke() }
    CompositionLocalProvider(LocalContentColor provides Txt) { SettingsFrame(route, back, content) }
}

@Composable
private fun SettingsFrame(route: SettingsRoute, back: (() -> Unit)?, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().background(Bg).statusBarsPadding()) {
        AppColumn {
            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                if (back != null) {
                    Box(
                        Modifier.size(TouchTarget).clip(Round.small)
                            .clickable(role = Role.Button, onClickLabel = "Back", onClick = back)
                            .semantics { contentDescription = "Back" }
                            .labAnchor("settings-back"),
                        contentAlignment = Alignment.Center,
                    ) { Chevron(left = true, Txt) }
                }
                Text(
                    route.title.uppercase(),
                    style = Type.headline,
                    maxLines = 1,
                    modifier = Modifier.padding(start = if (back != null) 4.dp else 12.dp).labAnchor("settings-title"),
                )
            }
        }
        AppColumn(Modifier.weight(1f).navigationBarsPadding().imePadding()) { content() }
    }
}

/** A chevron, drawn: the fonts carry no arrow. */
@Composable
private fun Chevron(left: Boolean, color: Color) {
    Canvas(Modifier.size(width = 9.dp, height = 16.dp)) {
        val tip = if (left) 0f else size.width
        val base = if (left) size.width else 0f
        val w = 2.dp.toPx()
        drawLine(color, Offset(base, 0f), Offset(tip, size.height / 2), w, StrokeCap.Round)
        drawLine(color, Offset(tip, size.height / 2), Offset(base, size.height), w, StrokeCap.Round)
    }
}

/**
 * The index: each page's status line, written by [SettingsStatus]; the routes whose line asks for
 * something ([attention], marked with a dot); the layout lock (null while `layout.json` is unread
 * or broken); whether LoR is the home app; and the app's version.
 */
data class SettingsIndexUi(
    val lor: String = "",
    val t3: String = "",
    val backup: String = "",
    val sensors: String = "",
    val homeLayout: String = "",
    val myDay: String = "",
    val drawer: String = "",
    val icons: String = "",
    val locked: Boolean? = null,
    val isHome: Boolean = true,
    val version: String = "",
    val attention: Set<SettingsRoute> = emptySet(),
)

/** The index's taps: a page to [open], the layout [lock], the system's question that makes LoR home, and its page of home apps. */
class SettingsIndexActions(
    val open: (SettingsRoute) -> Unit = {},
    val lock: (Boolean) -> Unit = {},
    val makeHome: () -> Unit = {},
    val homeApps: () -> Unit = {},
)

@Composable
fun SettingsIndex(ui: SettingsIndexUi, on: SettingsIndexActions) {
    @Composable
    fun Page(route: SettingsRoute, status: String, title: String = route.title) = IndexRow(title, status, route in ui.attention, "settings-row:${route.id}") { on.open(route) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
        SectionCard("Connections") {
            Page(SettingsRoute.LOR, ui.lor)
            Page(SettingsRoute.T3, ui.t3)
            Page(SettingsRoute.BACKUP, ui.backup)
        }
        SectionCard("Sensors & Permissions") {
            Page(SettingsRoute.SENSORS, ui.sensors, "Sensors and their permissions")
        }
        SectionCard("Launcher") {
            Page(SettingsRoute.HOME_LAYOUT, ui.homeLayout)
            Page(SettingsRoute.MY_DAY, ui.myDay)
            Page(SettingsRoute.DRAWER, ui.drawer)
            Page(SettingsRoute.ICONS, ui.icons)
            ui.locked?.let { locked ->
                SwitchRow("Lock home", if (locked) "Icons, folders and widgets stay where they are" else "Icons, folders and widgets can be moved", locked, "settings-lock") { on.lock(!locked) }
            }
            // The one place Settings offers the home role (the set-up card on Home is the other).
            if (ui.isHome) {
                IndexRow("Home app", "LoR is your home app", false, "settings-home-app", onClick = on.homeApps)
            } else {
                Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 18.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(end = 10.dp)) {
                        Text("Home app", style = BodyText)
                        Text("Another app is home", style = SmallText)
                    }
                    Box(Modifier.labAnchor("settings-make-home")) { Pill("Make LoR home", primary = true, onClick = on.makeHome) }
                }
            }
            Page(SettingsRoute.CAPTURE, "The Ask and Timer tiles, the assistant gesture")
        }
        SectionCard("About") {
            Page(SettingsRoute.ABOUT, "Life on Rails ${ui.version}".trim())
        }
    }
}

/** A row that opens a page: its title, how its thing stands now, a dot when that asks for something, and a chevron. */
@Composable
private fun IndexRow(title: String, status: String, attention: Boolean, anchor: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .labAnchor(anchor)
            .padding(horizontal = 18.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = BodyText)
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (attention) Box(Modifier.padding(end = 7.dp).size(6.dp).background(Or, CircleShape))
                Text(status, style = SmallText)
            }
        }
        Chevron(left = false, Dim)
    }
}

/** A setting that is on or off: the whole row toggles it, read as one switch. */
@Composable
fun SwitchRow(title: String, subtitle: String, on: Boolean, anchor: String? = null, toggle: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp)
            .toggleable(on, role = Role.Switch, onValueChange = { toggle() })
            .then(anchor?.let { Modifier.labAnchor(it) } ?: Modifier)
            .padding(horizontal = 18.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 16.dp)) {
            Text(title, style = BodyText)
            Text(subtitle, style = SmallText)
        }
        LorSwitch(on, null)
    }
}

/** DESIGN.md's switch: the off state reads (Dust edge and thumb on Well), on is amber. */
@Composable
fun LorSwitch(on: Boolean, onChange: ((Boolean) -> Unit)?, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Switch(on, onChange, modifier, enabled = enabled, colors = SwitchDefaults.colors(uncheckedThumbColor = Mute, uncheckedBorderColor = Mute, uncheckedTrackColor = Well))
}

/** A page's own card: a [panel] on [StateFill] with 10 dp at its sides, its [title] in condensed caps when it has one. */
@Composable
fun PageCard(title: String? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(modifier.padding(horizontal = 10.dp, vertical = 6.dp).fillMaxWidth().panel(StateFill).padding(16.dp)) {
        if (title != null) Text(title.uppercase(), style = Type.title.copy(color = Txt, fontWeight = FontWeight.SemiBold), modifier = Modifier.padding(bottom = 10.dp))
        content()
    }
}

/** What went wrong, in the error container's own tone (Breach Plate), so it isn't one more grey line. */
@Composable
fun Problem(text: String, modifier: Modifier = Modifier, anchor: String? = null) {
    Text(
        text,
        style = SmallText.copy(color = Txt),
        modifier = modifier.fillMaxWidth().background(BadPlate, Round.small)
            .then(anchor?.let { Modifier.labAnchor(it) } ?: Modifier)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    )
}

/** The index's status lines, in plain words. */
object SettingsStatus {
    private const val DOT = " · "

    /** An address's host, as a row can say it. */
    fun host(address: String): String = address.trim().substringAfter("://").substringBefore('/').ifEmpty { address.trim() }

    /** LoR: where it is, whether Cloudflare Access is set, and whether the last check reached it (null before any). */
    fun lor(server: String, cloudflare: Boolean, reach: LorReach?): String {
        if (server.isBlank()) return "No address set"
        return listOfNotNull(
            host(server),
            "Cloudflare Access".takeIf { cloudflare },
            when (reach) {
                null -> null
                LorReach.Checking -> "checking…"
                LorReach.Reached -> "connected"
                is LorReach.Failed -> "can't connect"
            },
        ).joinToString(DOT)
    }

    fun t3(link: T3Link, server: String): String {
        val where = host(server).ifEmpty { "T3" }
        return when (link) {
            T3Link.NOT_PAIRED -> "Not paired"
            T3Link.CONNECTING -> "Paired with $where${DOT}connecting…"
            T3Link.LIVE -> "Paired with $where${DOT}connected"
            T3Link.RETRYING -> "Paired with $where${DOT}not answering"
            T3Link.REJECTED -> "Pairing refused. Pair again"
        }
    }

    /** The LAN backup: off with nothing set, what is missing with half of it, else where it uploads to. */
    fun backup(address: String, token: Boolean): String = when {
        address.isBlank() && !token -> "Off"
        address.isBlank() -> "Token set, no address"
        !token -> "${host(address)}${DOT}no token"
        else -> "Uploads to ${host(address)}"
    }

    /** The sensors by state: "4 active · 1 limited · 1 needs permission · 1 off", leaving out what none are. */
    fun sensors(states: Collection<SensorState>): String {
        if (states.isEmpty()) return "Checking…"
        return listOf(SensorState.ACTIVE, SensorState.LIMITED, SensorState.NEEDS_PERMISSION, SensorState.OFF)
            .mapNotNull { s -> states.count { it == s }.takeIf { it > 0 }?.let { "$it ${s.label.lowercase()}" } }
            .joinToString(DOT)
    }

    /** The pages whose row gets a dot: LoR with no address or not reached, T3 unpaired or refused, a sensor waiting on a permission. */
    fun attention(server: String, reach: LorReach?, link: T3Link, sensors: Collection<SensorState>): Set<SettingsRoute> = setOfNotNull(
        SettingsRoute.LOR.takeIf { server.isBlank() || reach is LorReach.Failed },
        SettingsRoute.T3.takeIf { link == T3Link.NOT_PAIRED || link == T3Link.REJECTED },
        SettingsRoute.SENSORS.takeIf { SensorState.NEEDS_PERMISSION in sensors },
    )

    /** Home's grid on this screen ([wide] or not), its labels and its icons; null while the file is unread. */
    fun homeLayout(look: HomeLook?, wide: Boolean): String {
        look ?: return "layout.json can't be read"
        val columns = if (wide) look.grid.wide.home else look.grid.narrow.home
        return "$columns columns$DOT${if (look.labels) "labels" else "no labels"}$DOT${look.iconSize} dp icons"
    }

    /** My Day's arrangement (lor-iwab): "Default order", or what differs: moved, hidden, pinned. Null while the file is unread. */
    fun myDay(day: com.spadaval.lor.home.MyDay?): String {
        day ?: return "layout.json can't be read"
        val moved = day.sections != com.spadaval.lor.home.MyDay().sections
        val pins = day.goals.size + day.habits.size
        return listOfNotNull(
            if (moved) "Your order" else "Default order",
            day.hidden.size.takeIf { it > 0 }?.let { "$it hidden" },
            pins.takeIf { it > 0 }?.let { "$it pinned" },
        ).joinToString(DOT)
    }

    fun drawer(tabs: Int, sortsItself: Boolean): String = when {
        tabs == 0 -> "layout.json can't be read"
        sortsItself -> "$tabs tabs, sorted from your apps"
        else -> "$tabs tabs"
    }

    /** The pack in use by its label (null for the apps' own icons), and whether themed icons are on. */
    fun icons(pack: String?, themed: Boolean): String = (pack ?: "Apps' own icons") + if (themed) "${DOT}themed" else ""
}
