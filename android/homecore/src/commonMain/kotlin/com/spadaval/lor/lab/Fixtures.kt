package com.spadaval.lor.lab

import com.spadaval.lor.lab.Parts.with
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/*
 * The catalogue: every named state, each a few lines over the parts. `android/homecore/STATES.md`
 * lists them; a test keeps the two the same. An item that moves a surface into this module adds
 * that surface's states here, under the names lor-q165 and its own Done when give them.
 */
object Fixtures {
    /** The default: the demo set's day at 15:00, the same made-up day the dashboard shows. */
    val demo = Fixture(
        "demo", "The demo day at 15:00: a full home, LoR's replies, T3 live with one approval and a running turn",
        clock = Parts.demoClock,
        layout = Parts.demoLayout,
        apps = Apps(Load.OK, Parts.demoApps),
        lor = Parts.demoLor,
        t3 = Parts.demoT3,
        timer = Parts.demoTimer,
        phone = Parts.demoPhone,
        settings = Parts.demoSettings,
        search = Parts.demoSearch,
    )

    /** The first start: no layout file, nothing paired, no server set, nothing used yet. */
    val empty = Fixture(
        "empty", "The first start: no layout yet, no server, T3 unpaired, nothing counted",
        clock = Parts.demoClock,
        apps = Apps(Load.OK, Parts.demoApps),
    )

    val loading = demo.copy(
        name = "loading", about = "Every read under way: the app list, LoR's three reads, T3 connecting, the timer unknown",
        apps = Apps(Load.LOADING), lor = Parts.loadingLor, t3 = Parts.connectingT3, timer = Timer(TimerState.UNREACHABLE),
    )

    val stale = demo.copy(
        name = "stale", about = "LoR last read two hours ago and timing out since; T3 retrying on what it saw 40 minutes ago",
        lor = Parts.staleLor, t3 = Parts.staleT3, phone = Parts.demoPhone.copy(sync = Parts.demoPhone.sync.copy(lastAt = "2026-11-16T22:10:00Z")),
    )

    val failed = demo.copy(
        name = "failed", about = "LoR unreachable, T3's pairing revoked, the last sync failed, two permissions gone, the layout file broken",
        layout = Parts.brokenLayout, lor = Parts.failedLor, t3 = Parts.rejectedT3, timer = Timer(TimerState.UNREACHABLE), phone = Parts.failedPhone,
    )

    val overfull = demo.copy(
        name = "overfull", about = "Everything at its most: 200 apps, five full pages, twelve cards, nine flags, long names everywhere",
        layout = Parts.fullLayout,
        apps = Apps(Load.OK, Parts.manyApps),
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeWithFlags(9))),
        t3 = Parts.cards(12),
        phone = Parts.demoPhone.copy(dots = Parts.manyApps.take(60).associate { it.pkg to 99 }),
        search = Parts.demoSearch.copy(searches = List(20) { "search $it" }),
    )

    // ---- Home's own states (lor-xdoi), by the names lor-q165 links to ----

    /** Home's start stack full: every page of 24, folders on each, over the pale wallpaper's dark ink. */
    val homeFull = demo.copy(
        name = "home-full", about = "A full home: five pages of 24 with folders, on the cover screen over a pale wallpaper (#current/home-full/cover/pale)",
        layout = Parts.fullLayout, apps = Apps(Load.OK, Parts.manyApps),
    )

    val drawerAllScrolled = demo.copy(
        name = "drawer-all-scrolled", about = "The drawer's All tab, scrolled 600 dp down its letters",
        where = Where(open = Opened.DRAWER, target = "All", scroll = 600),
    )

    val searchMixed = demo.copy(
        name = "search-mixed", about = "Search with an app, contacts and a settings page among the results",
        search = Parts.demoSearch.copy(
            settingsPages = Parts.demoSearch.settingsPages + SettingsPage("Storage", "Space and free up"),
            contacts = Parts.demoSearch.contacts + Contact("Stella Park", listOf("+1 917 555 0142")),
        ),
        where = Where(open = Opened.SEARCH, typed = Parts.MIXED_QUERY),
    )

    /** LoR's block in search with "start pi" typed: two things can be started, so they are choices, then Add and Ask Agent (lor-uh4l). */
    val searchLor = demo.copy(
        name = "search-lor", about = "Search with \"start pi\" typed: LoR's two choices to start, then Add and Ask Agent",
        lor = Parts.demoLor.copy(search = Read(Load.OK, Parts.obj(Parts.LOR_FIND_REPLY))),
        where = Where(open = Opened.SEARCH, typed = "start pi"),
    )

    /** The same search with LoR not answering: the phone's own results, and one line saying LoR can't be reached. */
    val searchLorOffline = searchLor.copy(
        name = "search-lor-offline", about = "Search with LoR not answering: the phone's results and one line about LoR",
        lor = Parts.demoLor.copy(search = Read(Load.FAILED, error = "LoR didn't answer. Check your connection and try again.")),
        where = Where(open = Opened.SEARCH, typed = "ph"),
    )

    val appMenu = demo.copy(
        name = "app-menu", about = "WhatsApp's long-press menu on home",
        where = Where(open = Opened.APP_MENU, target = Parts.demoApps.first { it.label == "WhatsApp" }.ref),
    )

    /** Sensors & Permissions on the demo day after `failed`'s sync: two errors, two permissions missing, WhatsApp off. */
    val sensorsFailed = demo.copy(
        name = "sensors-failed", about = "Sensors & Permissions after a failed sync with two permissions missing",
        phone = Parts.failedPhone,
        where = Where(open = Opened.SETTINGS, target = "sensors"),
    )

    /** Settings' Drawer categories page over the demo's file. */
    val homeSettingsTabs = demo.copy(
        name = "home-settings-tabs", about = "Settings' Drawer categories page with four drawer tabs",
        where = Where(open = Opened.SETTINGS, target = "drawer"),
    )

    // ---- The Settings app, Sensors & Permissions and the timer (lor-q5rj) ----

    val settings = demo.copy(
        name = "settings", about = "Settings' index on the demo day: every page's row with how its thing stands now",
        settings = Parts.cloudSettings,
        where = Where(open = Opened.SETTINGS),
    )

    val settingsFirstRun = empty.copy(
        name = "settings-first-run", about = "Settings' index on a fresh install: no address, T3 unpaired, sensors waiting on permissions, Make LoR home",
        phone = Parts.freshPhone,
        where = Where(open = Opened.SETTINGS),
    )

    val settingsLor = demo.copy(
        name = "settings-lor", about = "Settings' LoR server page: the address, this phone's name and Cloudflare Access, connected",
        settings = Parts.cloudSettings,
        where = Where(open = Opened.SETTINGS, target = "lor"),
    )

    val settingsLorInvalid = demo.copy(
        name = "settings-lor-invalid", about = "Settings' LoR server page refusing to save a plain-HTTP address: the reason over Save, the draft kept",
        settings = Parts.demoSettings.copy(serverUrl = "http://lor.example.com", problem = "Use HTTPS for the LoR address"),
        where = Where(open = Opened.SETTINGS, target = "lor"),
    )

    val settingsT3 = demo.copy(
        name = "settings-t3", about = "Settings' T3 Code page, paired and connected",
        where = Where(open = Opened.SETTINGS, target = "t3"),
    )

    val settingsBackup = demo.copy(
        name = "settings-backup", about = "Settings' WhatsApp backup page with the LAN address and token set",
        settings = Parts.cloudSettings.copy(result = null),
        where = Where(open = Opened.SETTINGS, target = "backup"),
    )

    /** Home layout over the demo's file, with two more hidden apps than the demo hides. */
    val settingsHomeLayout = demo.copy(
        name = "settings-home-layout", about = "Settings' Home layout page: the grid, labels and sizes, notification dots and three hidden apps",
        layout = Parts.demoLayout.with("hidden", Parts.hidden("Play Store", "Duolingo", "Kindle")),
        where = Where(open = Opened.SETTINGS, target = "home-layout"),
    )

    val settingsIcons = demo.copy(
        name = "settings-icons", about = "Settings' Icon pack page with two packs installed",
        where = Where(open = Opened.SETTINGS, target = "icons"),
    )

    val sensorsFresh = empty.copy(
        name = "sensors-fresh", about = "Sensors & Permissions on a fresh install: the default sensors need permission, none shows on, nothing is red",
        phone = Parts.freshPhone,
        where = Where(open = Opened.SETTINGS, target = "sensors"),
    )

    val sensorsMixed = demo.copy(
        name = "sensors-mixed", about = "Sensors & Permissions with every state: Active, Limited, Needs permission with App info, and Off",
        phone = Parts.mixedPhone,
        where = Where(open = Opened.SETTINGS, target = "sensors"),
    )

    /** The Timer widget on Home's first page, a timer running. */
    val timerWidget = demo.copy(
        name = "timer-widget", about = "Home with the Timer widget under the header, a timer running for 48 minutes",
        layout = Parts.timerLayout,
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeRunning())),
    )

    val timerWidgetIdle = demo.copy(
        name = "timer-widget-idle", about = "Home with the Timer widget and no timer running: Start",
        layout = Parts.timerLayout,
    )

    val myDayTimer = demo.copy(
        name = "my-day-timer", about = "My Day with its timer card paused at 14:40",
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeRunning(pausedAt = "2026-11-17T19:40:00.000Z"))),
        where = Where(cell = listOf(3, 0)),
    )

    /** lor-4s3y: the running task's project kept close on My Day; on the inner screen its open work sits beside it. */
    val myDayProject = demo.copy(
        name = "my-day-project", about = "My Day with a timer on a task: its time and notes, with open work and threads under Show project details",
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeOnProject())),
        where = Where(cell = listOf(3, 0)),
    )

    val myDayNothingFree = demo.copy(
        name = "my-day-nothing-free", about = "My Day with no free stretch left today: no suggestion, and why",
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeNothingFree())),
        where = Where(cell = listOf(3, 0)),
    )

    private val runningTimer = Parts.demoTimer.copy(state = TimerState.RUNNING, intent = "Offline maps spec", start = "2026-11-17T19:12:00.000Z")

    val timerSheet = demo.copy(
        name = "timer-sheet", about = "The Timer tile's sheet over the wallpaper, a timer running: Pause, Switch, Stop",
        timer = runningTimer,
        where = Where(open = Opened.TIMER_SHEET),
    )

    val timerSheetOffline = demo.copy(
        name = "timer-sheet-offline", about = "The Timer tile's sheet with LoR not answering: why, and Retry, never a wait that doesn't end",
        timer = Timer(TimerState.UNREACHABLE, error = "LoR didn't answer. Is Tailscale on?"),
        where = Where(open = Opened.TIMER_SHEET),
    )

    val timerPicker = demo.copy(
        name = "timer-picker", about = "The timer's picker: search, a title, then Unlabelled, the recent intents and everything else in one list",
        where = Where(open = Opened.TIMER_SHEET, target = "pick"),
    )

    val timerPickerFailed = demo.copy(
        name = "timer-picker-failed", about = "The timer's picker with \"sp\" typed and LoR refusing every start: a tapped row leaves the picker open, what was typed kept, and says why",
        where = Where(open = Opened.TIMER_SHEET, target = "pick-fails", typed = "sp"),
    )

    val timerPickerSearch = demo.copy(
        name = "timer-picker-search", about = "The timer's picker with \"sp\" typed: the intents that start with it first",
        where = Where(open = Opened.TIMER_SHEET, target = "pick", typed = "sp"),
    )

    val appGoals = demo.copy(
        name = "app-goals", about = "The LoR app's Goals page on the demo day: a goal opens to its four weeks, projects, sessions and next action; a habit to its 28 days, sensed days apart, and today's and yesterday's corrections",
        where = Where(open = Opened.DAY_PAGE, target = "goals"),
    )

    // ---- My Day arranged, goals and habits pinned, Goals' list beside its detail (lor-iwab) ----

    val myDayArranged = demo.copy(
        name = "my-day-arranged", about = "My Day arranged: Goals before Next, People hidden, a fourth goal and a fifth habit pinned ahead of the first three",
        layout = Parts.arrangedLayout,
        where = Where(cell = listOf(3, 0)),
    )

    val homePins = demo.copy(
        name = "home-pins", about = "Home with a goal (Start), a habit (Did it) and a goal LoR no longer lists (Remove) under Today",
        layout = Parts.pinsLayout,
    )

    val homePinsOffline = demo.copy(
        name = "home-pins-offline", about = "Home's goal and habit blocks with LoR never reached: each says so, with Retry",
        layout = Parts.pinsLayout, lor = Parts.failedLor,
    )

    val appGoalsChosen = demo.copy(
        name = "app-goals-chosen", about = "The LoR app's Goals with a goal chosen: beside the list on the inner screen, open in place on the cover, with Unpin from My Day",
        layout = Parts.arrangedLayout,
        where = Where(open = Opened.DAY_PAGE, target = "goals", typed = "goal:${Parts.PINNED_GOAL}"),
    )

    val appGoalsEmpty = demo.copy(
        name = "app-goals-empty", about = "The LoR app's Goals with no active goal or habit, and pins LoR no longer lists: what to do about them",
        layout = Parts.stalePinLayout,
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeNoGoals())),
        where = Where(open = Opened.DAY_PAGE, target = "goals"),
    )

    val settingsMyDay = demo.copy(
        name = "settings-my-day", about = "Settings' My Day page: the sections in order with Up, Down and Hide, People hidden, and two pins",
        layout = Parts.arrangedLayout,
        where = Where(open = Opened.SETTINGS, target = "my-day"),
    )

    // ---- The overview, the widget picker and the default drawer tabs (lor-znz1) ----

    val homeOverview = demo.copy(
        name = "home-overview", about = "The Home overview a long press on empty Home opens: the page zoomed out over Widgets, Wallpaper and Settings",
        where = Where(open = Opened.HOME_MENU),
    )

    val widgetPicker = demo.copy(
        name = "widget-picker", about = "The widget picker over the overview: LoR's Timer, goals and habits first, then two made-up apps' widgets",
        where = Where(open = Opened.HOME_MENU, target = "widgets"),
    )

    val drawerCategories = demo.copy(
        name = "drawer-categories", about = "The drawer of a file with no tabs of its own: Social, Work, Media and Travel sorted from the apps, open on Work",
        layout = Parts.bareDrawerLayout, apps = Apps(Load.OK, Parts.categorizedApps),
        where = Where(open = Opened.DRAWER, target = "Work"),
    )

    // ---- The agent page, the LoR panel, the set-up card (lor-rgx4) ----

    /** The Agent page's cell in the demo layout, the left-most page. */
    private val agentCell = Where(cell = listOf(0, 0))

    /** My Day's cell in the demo layout, between Agent and Home. */
    private val myDayCell = Where(cell = listOf(3, 0))

    val firstRun = empty.copy(
        name = "first-run", about = "A first-run home with the set-up card: not yet the home app, T3 unpaired, LoR not reached at the address",
        settings = Settings(serverUrl = "http://10.0.2.2:3857"),
        // The reason as the card says it after the address: LorClient.describe's words.
        lor = Read(Load.FAILED, error = "LoR didn't answer. Is Tailscale on?").let { Lor(it, it, it) },
        phone = Parts.demoPhone.copy(permissions = mapOf("home" to false)),
    )

    val agentWaiting = demo.copy(
        name = "agent-waiting", about = "The Agent page with one approval, one question, a failed turn, a running turn and the agent's queue",
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeWithFlags(2))),
        t3 = Parts.waitingT3,
        where = agentCell,
    )

    val agentT3Stale = demo.copy(
        name = "agent-t3-stale", about = "The Agent page with T3 disconnected: one banner over what it saw 40 minutes ago",
        t3 = Parts.staleT3,
        where = agentCell,
    )

    val threadLong = demo.copy(
        name = "thread-long", about = "The Agent page with the approval's thread open beside it and a long transcript (inner screen)",
        t3 = Parts.longT3,
        where = Where(cell = listOf(0, 0), open = Opened.THREAD, target = "t-approve"),
    )

    // ---- Disjoint Agent and My Day, their gates, and Quick Capture (lor-r36x) ----

    private val busyAssistant = Parts.ok(Parts.obj("""{
        "unread":1,
        "messages":[{"id":"m1","direction":"out","t":"2026-11-17T19:40:00Z","text":"Your book is ready.","read":false}],
        "work":[{"id":"w1","title":"Decide on a deployment","state":"needs_you","priority":"normal",
                 "why":"Pick a window","updated_at":"2026-11-17T19:30:00Z","version":1}]
    }"""))

    val myDay = demo.copy(
        lor = Parts.demoLor.copy(assistant = busyAssistant),
        name = "my-day", about = "My Day on the demo day: Today, three flags, the tasks due and people, and nothing of T3",
        where = myDayCell,
    )

    val appToday = myDay.copy(
        name = "app-today", about = "Today with an unread message and a pending work decision in Assistant",
        where = Where(open = Opened.DAY_PAGE, target = "today"),
    )

    val myDayStale = demo.copy(
        name = "my-day-stale", about = "My Day with LoR not answering: one banner over what it read two hours ago",
        lor = Parts.staleLor,
        where = myDayCell,
    )

    val myDayUnconfigured = demo.copy(
        name = "my-day-unconfigured", about = "My Day with no usable LoR address: one card, Open Settings",
        lor = Parts.downLor(com.spadaval.lor.agent.ServiceState.Unconfigured),
        where = myDayCell,
    )

    val myDaySignedOut = demo.copy(
        name = "my-day-signed-out", about = "My Day with LoR refusing this phone: one card, Open Settings",
        lor = Parts.downLor(com.spadaval.lor.agent.ServiceState.AuthRequired),
        where = myDayCell,
    )

    val myDayOffline = demo.copy(
        name = "my-day-offline", about = "My Day with LoR never reached: one card, Retry",
        lor = Parts.failedLor,
        where = myDayCell,
    )

    val agentUnpaired = demo.copy(
        name = "agent-unpaired", about = "The Agent page with T3 never paired: one card, Pair with T3",
        t3 = Parts.unpairedT3,
        where = agentCell,
    )

    val agentSignedOut = demo.copy(
        name = "agent-signed-out", about = "The Agent page with T3's pairing revoked: one card, Pair with T3",
        t3 = Parts.rejectedT3,
        where = agentCell,
    )

    val agentOffline = demo.copy(
        name = "agent-offline", about = "The Agent page with T3 never reached: one card, Retry",
        t3 = T3(T3Status.RETRYING, error = "connection refused"),
        where = agentCell,
    )

    val quickCapture = demo.copy(
        name = "quick-capture", about = "The Quick Capture sheet on Ask Agent, with T3's projects to pick from",
        where = Where(open = Opened.QUICK_SEND),
    )

    val quickCaptureTask = demo.copy(
        name = "quick-capture-task", about = "The Quick Capture sheet on Task, with a task typed",
        where = Where(open = Opened.QUICK_SEND, target = "task", typed = "Renew the car registration"),
    )

    val quickCaptureUnpaired = demo.copy(
        name = "quick-capture-unpaired", about = "The Quick Capture sheet on Ask Agent with T3 unpaired: one line, Send off",
        t3 = Parts.unpairedT3,
        where = Where(open = Opened.QUICK_SEND, typed = "Draft the release notes"),
    )

    // ---- The design brief's required states (docs/design/lab/brief.md, "States every concept draws") ----

    val quiet = demo.copy(
        name = "quiet", about = "Nothing wants you: no flags, no T3 cards, no tasks due, at 15:00 on the demo day",
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeNothingFlagged()), tasks = Parts.ok(Parts.tasksNothingDue())),
        t3 = Parts.quietT3,
    )

    /** 09:00 on the demo day: no time recorded, no sync yet today, nothing flagged; the day's events are still ahead. */
    val emptyDay = demo.copy(
        name = "empty-day", about = "An empty day at 09:00: nothing recorded or synced yet, nothing flagged, the day's events ahead",
        clock = Clock("2026-11-17T14:00:00.000Z", "America/New_York"),
        lor = Parts.demoLor.copy(home = Parts.ok(Parts.homeNothingFlagged(now = "2026-11-17T14:00:00.000Z"), at = "2026-11-17T14:00:00.000Z")),
        t3 = Parts.quietT3,
        phone = Parts.demoPhone.copy(sync = SyncStatus("2026-11-17T03:10:00Z")),
    )

    /** The demo day with the last sync failed and two permissions gone, seen from home rather than Settings. */
    val syncFailed = demo.copy(
        name = "sync-failed", about = "The demo day with the phone's last sync failed, as home and the agent page see it",
        phone = Parts.failedPhone,
    )

    val largeText = demo.copy(
        name = "large-text", about = "The demo day with Android's font size at 1.3",
        phone = Parts.demoPhone.copy(fontScale = 1.3f),
    )

    /** The State dropdown, in order; the first is what a link without a state opens. */
    val all: List<Fixture> = listOf(demo, empty, loading, stale, failed, overfull, homeFull, drawerAllScrolled, searchMixed, searchLor, searchLorOffline, appMenu, sensorsFailed, homeSettingsTabs, homeOverview, widgetPicker, drawerCategories, firstRun, agentWaiting, agentT3Stale, threadLong, quiet, emptyDay, syncFailed, largeText, myDay, appToday, myDayStale, myDayUnconfigured, myDaySignedOut, myDayOffline, agentUnpaired, agentSignedOut, agentOffline, quickCapture, quickCaptureTask, quickCaptureUnpaired, settings, settingsFirstRun, settingsLor, settingsLorInvalid, settingsT3, settingsBackup, settingsHomeLayout, settingsIcons, sensorsFresh, sensorsMixed, timerWidget, timerWidgetIdle, myDayTimer, myDayProject, myDayNothingFree, timerSheet, timerSheetOffline, timerPicker, timerPickerSearch, timerPickerFailed, appGoals, myDayArranged, homePins, homePinsOffline, appGoalsChosen, appGoalsEmpty, settingsMyDay)

    fun named(name: String): Fixture? = all.firstOrNull { it.name == name }

    // ---- JSON ----

    /** Strict: a key no part has is an error, so a typo in a one-off says so instead of vanishing. */
    val json = Json { encodeDefaults = true; prettyPrint = true }

    fun toJson(f: Fixture): String = json.encodeToString(Fixture.serializer(), f)

    /**
     * A one-off state from JSON. With `base`, it starts from that named state and the other keys
     * replace that state's, objects key by key (a map's keys are added to the base's) and anything
     * else whole: `{"base":"demo","t3":{"status":"NOT_PAIRED"}}` is the demo day with T3 unpaired.
     * Without `base`, the object is the whole fixture and what it leaves out takes the defaults, so
     * a fixture's full JSON (`toJson`, the lab's Copy JSON) reads back as itself. Without a `name`,
     * it is called `one-off`.
     */
    fun fromJson(text: String): Result<Fixture> = runCatching {
        val given = try {
            json.parseToJsonElement(text).jsonObject
        } catch (e: SerializationException) {
            throw IllegalArgumentException("not JSON: ${e.message?.lineSequence()?.first()}")
        } catch (e: IllegalArgumentException) {
            throw IllegalArgumentException("not a JSON object")
        }
        val baseName = given["base"]?.let { it.jsonPrimitive.contentOrNull ?: throw IllegalArgumentException("base: must be a state's name") }
        val over = JsonObject(given - "base").let { if ("name" in it) it else it.with("name", JsonPrimitive("one-off")) }
        val whole = if (baseName == null) over else {
            val base = named(baseName) ?: throw IllegalArgumentException("no state \"$baseName\" to start from")
            merge(json.encodeToJsonElement(Fixture.serializer(), base).jsonObject, over)
        }
        try {
            json.decodeFromJsonElement(Fixture.serializer(), whole)
        } catch (e: SerializationException) {
            throw IllegalArgumentException(e.message?.lineSequence()?.first() ?: "doesn't fit a fixture")
        }
    }

    private fun merge(a: JsonObject, b: JsonObject): JsonObject = JsonObject(
        a + b.mapValues { (k, v) ->
            val old: JsonElement? = a[k]
            if (old is JsonObject && v is JsonObject) merge(old, v) else v
        },
    )
}
