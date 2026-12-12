package com.spadaval.lor.home

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.spadaval.lor.LorApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The launcher's half of Settings: what its pages and the index's rows draw from `layout.json`,
 * Android's permissions and the installed icon packs, and their edits of the file, handed to
 * [content] (the Settings app). The Undo bar for those edits lies over whatever page is shown.
 */
@Composable
internal fun LauncherSettings(content: @Composable (HomeSettingsUi, HomeSettingsActions) -> Unit) {
    val context = LocalContext.current
    val store = (context.applicationContext as LorApp).home
    val scope = rememberCoroutineScope()
    val undo = remember { UndoBarState() }
    val apps by store.apps.collectAsStateWithLifecycle()
    val layout by store.layout.collectAsStateWithLifecycle()
    val packIndex by store.packs.index.collectAsStateWithLifecycle()
    val appsLoad by store.appsLoad.collectAsStateWithLifecycle()
    LifecycleResumeEffect(store) {
        store.resume()
        onPauseOrDispose {}
    }
    ProvideIcons(store.icons, layout.shown?.look, packIndex, drawSize = 40.dp) {
        Box(Modifier.fillMaxSize()) {
            HomeSettingsScreen(apps, layout, appsLoad == AppsLoad.LOADED,
                edit = { done, change ->
                    scope.launch {
                        store.edit(change = change)
                            .onSuccess { if (it.undoable) undo.show(done ?: "Home changed.") }
                            .onFailure { undo.say("Can't: ${it.message}.", failed = true) }
                    }
                },
                restore = {
                    scope.launch {
                        store.restore()
                            .onSuccess { undo.say("Restored layout.json.", failed = false) }
                            .onFailure { undo.say("Can't: ${it.message}.", failed = true) }
                    }
                },
                open = { intent ->
                    runCatching { context.startActivity(intent) }
                        .onFailure { undo.say("That screen can't be opened.", failed = true) }
                },
                content = content,
            )
            UndoBar(undo, { scope.launch {
                store.undo().onFailure { undo.say("Can't: ${it.message}.", failed = true) }
            } }, Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp))
        }
    }
}

/** What the launcher's pages draw from: the file, its broken state, the screen's class, the packs and Android's two permissions. */
@Composable
private fun HomeSettingsScreen(
    apps: List<HomeApp>,
    layout: LayoutState,
    appsLoaded: Boolean,
    edit: (String?, (LayoutFile) -> LayoutFile) -> Unit,
    restore: () -> Unit,
    open: (Intent) -> Unit,
    content: @Composable (HomeSettingsUi, HomeSettingsActions) -> Unit,
) {
    val context = LocalContext.current
    val file = (layout as? LayoutState.Ready)?.file
    // A hidden entry: the installed app it names, if any (the first activity, for a package name).
    val hidden = remember(apps, file) {
        file?.hidden.orEmpty().map { ref -> ref to apps.firstOrNull { ref.matches(it.id) } }
    }
    val installed = hidden.mapNotNull { (ref, app) -> app?.let { ref.toString() to it } }.toMap()
    val packs by produceState<List<InstalledPack>?>(null) { value = withContext(Dispatchers.IO) { installedPacks(context.packageManager) } }
    val dots = rememberDotsAccess(open)
    val contacts = rememberContactsAccess(open)
    // The tabs as the drawer draws them: the default categories while the file has none of its own (lor-znz1).
    val tabs = remember(apps, file) { file?.let { f -> f.drawer.tabsFor(apps.filterNot { f.isHidden(it.id) }) }.orEmpty() }
    content(
        HomeSettingsUi(
            file = file?.let { f ->
                SettingsFileUi(
                    hidden = hidden.map { (ref, app) -> HiddenUi(ref.toString(), app?.label ?: ref.toString(), ref.packageName, ref.work, app != null) },
                    tabs = tabs.map { TabUi(it.name, it.icon, it.kind, it.apps.size) },
                    canAddTab = tabs.size < Drawer.MAX_TABS,
                    look = f.look,
                    keyboard = f.drawer.keyboard,
                    locked = f.locked,
                    myDay = f.myDay,
                    autoTabs = f.drawer.sortsItself && tabs.size > Drawer.DEFAULT_TABS.size,
                )
            },
            broken = (layout as? LayoutState.Broken)?.let { brokenUi(it, appsLoaded) },
            wide = LocalConfiguration.current.screenWidthDp >= HomeLook.WIDE_DP,
            packs = packs?.map { IconPackUi(it.packageName, it.label) },
            dots = dots.on,
            contacts = contacts.ui,
        ),
        HomeSettingsActions(
            edit = { done, change -> edit(done, change.toFileChange(apps)) },
            restore = restore,
            dots = dots.open,
            contacts = contacts.tap,
            icon = { h -> installed[h.key]?.let { LauncherIcon(it, 40.dp) } },
        ),
    )
}

/**
 * The change to `layout.json` that a Settings edit asks for. An edit of a tab starts from the
 * tabs shown: the default categories are written first when the file has none of its own, made
 * from [apps] (lor-znz1).
 */
internal fun SettingsEdit.toFileChange(apps: List<HomeApp>): (LayoutFile) -> LayoutFile = when (this) {
    is SettingsEdit.Unhide -> { f -> f.unhide(pkg, work) }
    is SettingsEdit.NewTab -> { f -> f.withShownTabs(apps).newTab(name) }
    is SettingsEdit.RenameTab -> { f -> f.withShownTabs(apps).renameTab(name, to) }
    is SettingsEdit.SetTabIcon -> { f -> f.withShownTabs(apps).setTabIcon(name, icon) }
    is SettingsEdit.MoveTab -> { f -> f.withShownTabs(apps).moveTab(name, by) }
    is SettingsEdit.DeleteTab -> { f -> f.withShownTabs(apps).deleteTab(name) }
    is SettingsEdit.Keyboard -> { f -> f.copy(drawer = f.drawer.copy(keyboard = on)) }
    is SettingsEdit.Lock -> { f -> f.setLocked(on) }
    is SettingsEdit.Look -> { f -> f.copy(look = change(f.look)) }
    is SettingsEdit.Day -> { f -> f.copy(myDay = change(f.myDay)) }
}

private class DotsAccess(val on: Boolean, val open: () -> Unit)

/** Notification dots: whether LoR has notification access, read again on each resume, and the system's page for it. */
@Composable
private fun rememberDotsAccess(open: (Intent) -> Unit): DotsAccess {
    val context = LocalContext.current
    var on by remember { mutableStateOf(Dots.granted(context)) }
    LifecycleResumeEffect(Unit) {
        on = Dots.granted(context)
        onPauseOrDispose {}
    }
    return DotsAccess(on) {
        open(
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, Dots.component(context).flattenToString()),
        )
    }
}

private class ContactsAccess(val ui: ContactsUi, val tap: () -> Unit)

/**
 * Contacts in search (launcher polish 5.6): Allow asks Android; once Android has stopped asking
 * (denied for good), it opens LoR's App info instead. Search itself never asks.
 */
@Composable
private fun rememberContactsAccess(open: (Intent) -> Unit): ContactsAccess {
    val context = LocalContext.current
    val activity = context as ComponentActivity
    fun granted() = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED
    var on by remember { mutableStateOf(granted()) }
    // After a denial: whether Android would still ask (null before any answer this time).
    var asksAgain by remember { mutableStateOf<Boolean?>(null) }
    LifecycleResumeEffect(Unit) {
        on = granted()
        onPauseOrDispose {}
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        on = ok
        asksAgain = if (ok) null else ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.READ_CONTACTS)
    }
    return ContactsAccess(ContactsUi(on, asksAgain)) {
        if (asksAgain == false) {
            open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
        } else {
            ask.launch(Manifest.permission.READ_CONTACTS)
        }
    }
}
