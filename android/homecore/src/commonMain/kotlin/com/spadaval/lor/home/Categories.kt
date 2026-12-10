package com.spadaval.lor.home

/*
 * The drawer's default category tabs (lor-znz1). A drawer whose file holds only Quick dial and All
 * ([Drawer.DEFAULT_TABS]) draws list tabs made from the installed apps, between the two: each app
 * goes by the category its developer declared (Android's `ApplicationInfo.category`), else by what
 * its package name says ([fallbackBucket]). Nothing is written for it, so a newly installed app is
 * sorted the next time the drawer draws.
 *
 * The first hand edit of a tab (Home settings, or an app's Move to tab…) writes the tabs as drawn
 * and then the edit ([withShownTabs]): from there the file's tabs are Sumeet's and nothing sorts
 * them. A file whose list tabs were all deleted is back to Quick dial and All, and sorts itself again.
 *
 * lor-iyc3 removed an older package table that put most apps under Other or System. This one has
 * no such tab: an app no bucket claims is in All only, and a bucket with fewer than
 * [MIN_BUCKET] apps makes no tab.
 */

/** The category an app's developer declared, as Android's `ApplicationInfo.category` numbers them. */
enum class AppCategory(val android: Int) {
    GAME(0), AUDIO(1), VIDEO(2), IMAGE(3), SOCIAL(4), NEWS(5), MAPS(6), PRODUCTIVITY(7), ACCESSIBILITY(8);

    companion object {
        /** The category numbered [android]; null for `CATEGORY_UNDEFINED` (-1) and numbers added since. */
        fun of(android: Int): AppCategory? = entries.firstOrNull { it.android == android }
    }
}

/** A default tab: its [title] and icon, in the order the drawer draws them. */
enum class Bucket(val title: String, val icon: TabIcon) {
    SOCIAL("Social", TabIcon.CHAT),
    WORK("Work", TabIcon.BRIEF),
    MEDIA("Media", TabIcon.PLAY),
    GAMES("Games", TabIcon.STAR),
    TRAVEL("Travel", TabIcon.COMPASS),
    MONEY("Money", TabIcon.WALLET),
}

/** The fewest apps a bucket needs to make a tab. */
const val MIN_BUCKET = 2

/** The bucket of an app: its declared [category]'s, else what its package name says; null for neither. */
fun bucketOf(packageName: String, category: AppCategory?): Bucket? = when (category) {
    AppCategory.GAME -> Bucket.GAMES
    AppCategory.AUDIO, AppCategory.VIDEO, AppCategory.IMAGE, AppCategory.NEWS -> Bucket.MEDIA
    AppCategory.SOCIAL -> Bucket.SOCIAL
    AppCategory.MAPS -> Bucket.TRAVEL
    AppCategory.PRODUCTIVITY -> Bucket.WORK
    // Accessibility tools are no tab of their own; the name may still place them.
    AppCategory.ACCESSIBILITY, null -> fallbackBucket(packageName)
}

/**
 * The bucket an undeclared app's package name puts it in: a package this table names, else one
 * with a segment that is one of a bucket's words (`com.example.bank` is Money). Null when nothing says.
 */
fun fallbackBucket(packageName: String): Bucket? {
    val name = packageName.lowercase()
    KNOWN.entries.firstOrNull { (prefix, _) -> name == prefix || name.startsWith("$prefix.") }?.let { return it.value }
    val segments = name.split('.')
    return WORDS.entries.firstOrNull { (word, _) -> word in segments }?.value
}

/** Packages (and everything under them) whose names say nothing a word would catch. */
private val KNOWN: Map<String, Bucket> = listOf(
    Bucket.SOCIAL to listOf(
        "com.whatsapp", "org.telegram.messenger", "org.thoughtcrime.securesms", "com.discord", "com.instagram", "com.facebook",
        "com.twitter.android", "com.reddit", "com.snapchat.android", "com.linkedin.android", "com.google.android.apps.messaging",
        "com.samsung.android.messaging", "com.google.android.dialer", "com.samsung.android.dialer", "com.google.android.contacts",
        "com.samsung.android.app.contacts", "org.joinmastodon.android", "xyz.blueskyweb.app",
    ),
    Bucket.WORK to listOf(
        "com.google.android.gm", "com.google.android.calendar", "com.samsung.android.calendar", "com.google.android.apps.docs",
        "com.google.android.keep", "com.google.android.apps.tasks", "com.microsoft.office", "com.microsoft.teams", "com.slack",
        "com.Slack", "us.zoom.videomeetings", "com.github.android", "com.notion.id", "md.obsidian", "com.todoist", "com.spadaval.lor",
        "com.anthropic.claude", "com.openai.chatgpt", "com.termux",
    ),
    Bucket.MEDIA to listOf(
        "com.google.android.youtube", "com.spotify.music", "com.netflix.mediaclient", "com.google.android.apps.photos",
        "com.sec.android.gallery3d", "com.google.android.apps.youtube.music", "com.amazon.avod.thirdpartyclient", "com.disney.disneyplus",
        "org.videolan.vlc", "com.audible.application", "com.amazon.kindle", "com.google.android.apps.podcasts", "au.com.shiftyjelly.pocketcasts",
        "com.sec.android.app.camera", "com.google.android.GoogleCamera",
    ),
    Bucket.TRAVEL to listOf(
        "com.google.android.apps.maps", "com.waze", "com.ubercab", "me.lyft.android", "com.airbnb.android", "com.booking",
        "com.tripadvisor.tripadvisor", "com.teslamotors.tesla", "com.google.android.apps.travel.onthego",
    ),
    Bucket.MONEY to listOf(
        "com.google.android.apps.walletnfcrel", "com.samsung.android.spay", "com.paypal.android.p2pmobile", "com.venmo", "com.squareup.cash",
        "com.robinhood.android", "com.coinbase.android", "com.amazon.mShop.android.shopping", "com.mint",
    ),
).flatMap { (bucket, packages) -> packages.map { it.lowercase() to bucket } }.toMap()

/** A package segment that names a bucket. */
private val WORDS: Map<String, Bucket> = listOf(
    Bucket.SOCIAL to listOf("messenger", "messaging", "chat", "social", "dialer", "contacts", "sms"),
    Bucket.WORK to listOf("mail", "email", "calendar", "docs", "office", "notes", "tasks", "todo", "meetings"),
    Bucket.MEDIA to listOf("music", "video", "player", "podcasts", "podcast", "photos", "gallery", "camera", "tv", "radio", "news", "reader"),
    Bucket.GAMES to listOf("game", "games"),
    Bucket.TRAVEL to listOf("maps", "navigation", "transit", "travel", "airlines", "rail", "parking", "ev"),
    Bucket.MONEY to listOf("bank", "banking", "wallet", "pay", "payments", "finance", "invest", "budget", "shopping"),
).flatMap { (bucket, words) -> words.map { it to bucket } }.toMap()

/**
 * The tabs a drawer with no tabs of its own draws for [apps]: Quick dial, a list tab for each
 * [Bucket] that at least [MIN_BUCKET] of them fall in, in the buckets' order, then All. A tab
 * lists a package once for each profile it is installed in, so every activity of it shows there.
 */
fun defaultTabs(apps: List<HomeApp>): List<DrawerTab> {
    val refs = LinkedHashMap<Bucket, LinkedHashSet<AppRef>>()
    apps.forEach { app -> bucketOf(app.packageName, app.category)?.let { refs.getOrPut(it) { LinkedHashSet() } += AppRef(app.packageName, work = app.id.work) } }
    val lists = Bucket.entries.mapNotNull { b -> refs[b]?.takeIf { it.size >= MIN_BUCKET }?.let { DrawerTab(b.title, b.icon.id, apps = it.toList()) } }
    return listOf(Drawer.DEFAULT_TABS.first()) + lists + Drawer.DEFAULT_TABS.last()
}

/** Whether the drawer's tabs are the bare defaults, which [tabsFor] fills from the installed apps. */
val Drawer.sortsItself: Boolean get() = tabs == Drawer.DEFAULT_TABS

/**
 * The tabs the drawer draws: the file's own, in the file's order (Quick dial first, list tabs in
 * the middle, All last), or the [defaultTabs] for [apps] while the file has none of its own.
 */
fun Drawer.tabsFor(apps: List<HomeApp>): List<DrawerTab> = if (sortsItself) defaultTabs(apps) else tabs

/**
 * This file with the tabs the drawer draws written into it, for a hand edit of a tab to start
 * from: the same file once it has tabs of its own.
 */
fun LayoutFile.withShownTabs(apps: List<HomeApp>): LayoutFile =
    if (drawer.sortsItself) copy(drawer = drawer.copy(tabs = defaultTabs(apps.filterNot { isHidden(it.id) }))) else this
