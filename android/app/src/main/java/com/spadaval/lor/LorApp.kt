package com.spadaval.lor

import android.app.Activity
import android.app.Application
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import com.spadaval.lor.agent.CardCalls
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.home.HomeStore
import com.spadaval.lor.lab.LabStates
import com.spadaval.lor.live.AssistantNotifier
import com.spadaval.lor.live.LiveUpdates
import com.spadaval.lor.lor.AssistantWrites
import com.spadaval.lor.lor.LorWrites
import com.spadaval.lor.net.timerReply
import com.spadaval.lor.net.LorClient
import com.spadaval.lor.net.LorReads
import com.spadaval.lor.sync.SyncWorker
import com.spadaval.lor.t3.T3Connection
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.withContext

class LorApp : Application() {
    /**
     * Home's app list and layout file, made when home or Settings first asks. Ask on the main
     * thread: the store registers a `LauncherApps.Callback`, which binds to the calling thread's looper.
     */
    val home: HomeStore by lazy { HomeStore(this) }

    /**
     * Work that must outlive the screen that started it, on the main thread: a card's call from the
     * agent page (F4), which leaving the page or a recreated home must not cancel.
     */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    /** The agent page's card calls, held for the process so a page built again sees one under way (lor-0fbs). */
    val cardCalls: CardCalls by lazy { CardCalls(scope) { T3Connection.describe(it) } }

    /**
     * LoR's `/device/home` for every screen that shows it (the agent page, the clock block, LoR's
     * blocks), read once a minute while one holds it (lor-leh4), and `/device/tasks` and
     * `/device/people` while a `lor` panel holds it (lor-lz97). The server and device name are read
     * at each read, so a change in settings takes at the next.
     */
    val reads: LorReads by lazy {
        val prefs = Prefs(this)
        LorReads(
            scope,
            fetchHome = { withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).home(prefs.deviceName) } },
            fetchTasks = { withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).tasks() } },
            fetchPeople = { withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).people() } },
            describe = { LorClient.describe(it) },
            clock = SystemClock::elapsedRealtime,
            log = { Log.i("LorReads", it) },
            fetchAssistant = { withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).assistant() } },
            onAssistantRead = { AssistantNotifier.update(this, it) },
        )
    }

    /** Assistant queue & inbox writes (`POST /device/assistant`), kept for the process. */
    val assistantWrites: AssistantWrites by lazy {
        val prefs = Prefs(this)
        AssistantWrites(
            scope,
            reads,
            send = { action -> withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).assistantAction(action) } },
            describe = { LorClient.describe(it) },
            log = { Log.i("AssistantWrites", it) },
            deviceEndpoint = { prefs.serverSettings.deviceUrl("/device/assistant").toExternalForm() },
            submission = { request, endpoint ->
                // Read a fresh settings snapshot per explicit tap; never retain credentials in a draft.
                val settings = prefs.serverSettings
                withContext(Dispatchers.IO) { LorClient(settings).assistantSubmission(request, endpoint) }
            },
            onMarkedRead = { latestId -> AssistantNotifier.markRead(this, latestId) },
        )
    }

    /** The panels' writes to LoR (lor-rz50): held over [reads]' replies until a read has them. */
    val writes: LorWrites by lazy {
        val prefs = Prefs(this)
        LorWrites(
            scope,
            reads,
            send = { id, action -> withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).task(id, action, prefs.deviceName) } },
            sendHabit = { id, date, remove -> withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).habit(id, date, remove) } },
            sendTimer = { action, intentId, title -> withContext(Dispatchers.IO) { timerReply(LorClient(prefs.serverSettings).timer(action, prefs.deviceName, intentId, title)) } },
            describe = { LorClient.describe(it) },
            log = { Log.i("LorWrites", it) },
        )
    }

    val notes by lazy {
        val prefs = Prefs(this)
        com.spadaval.lor.quicksend.Notes(com.spadaval.lor.quicksend.NoteFile(this), { prefs.serverSettings }, { prefs.deviceName }, scope)
    }

    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.NOTE_REHEARSAL) return
        // The debug build's fixture screen runs in its own process and reads nothing (lor-oech).
        if (Application.getProcessName().endsWith(LabStates.PROCESS)) return
        if (!LabStates.ENABLED) return startServices()
        // Debug: a cold `lab_state` launch starts this process only to hand the fixture to `:lab`,
        // so the services wait for the first activity, which says whether it is that hand-off.
        // A process no activity started (a tile, the notification listener, WorkManager) starts
        // them after a second.
        val gate = ServiceGate(::startServices)
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityPreCreated(activity: Activity, savedInstanceState: Bundle?) =
                gate.activity(handsOff = LabStates.handsOff(activity.intent))
            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
            override fun onActivityStarted(activity: Activity) {}
            override fun onActivityResumed(activity: Activity) {}
            override fun onActivityPaused(activity: Activity) {}
            override fun onActivityStopped(activity: Activity) {}
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
            override fun onActivityDestroyed(activity: Activity) {}
        })
        Handler(Looper.getMainLooper()).postDelayed(gate::timeout, ServiceGate.NO_ACTIVITY_MS)
    }

    /** Sync's schedule and the T3 connection that Live Updates holds for the process. */
    private fun startServices() {
        SyncWorker.schedule(this)
        LiveUpdates.start(this)
        val handler = Handler(Looper.getMainLooper())
        val recovered = Runnable {
            SyncWorker.onNetworkRecovery(this)
            reads.refresh()
            T3Connection.get(this).onNetworkRecovery()
        }
        val recovery = NetworkRecovery<Network>(
            cancel = { handler.removeCallbacks(recovered) },
            schedule = { handler.postDelayed(recovered, 750L) },
        )
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = recovery.available(network)
                override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) =
                    recovery.capabilities(network, caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
                override fun onLost(network: Network) = recovery.lost(network)
            }, handler,
        )
    }
}

/**
 * Starts the app's services once, unless the process came up only to hand a fixture to the
 * debug build's `:lab` screen (lor-oech): the first activity decides, a fixture hand-off holds
 * them until a real activity opens, and with no activity at all [timeout] starts them.
 */
class ServiceGate(private val start: () -> Unit) {
    private enum class State { WAITING, HELD, STARTED }
    private var state = State.WAITING

    fun activity(handsOff: Boolean) {
        when {
            state == State.STARTED -> Unit
            !handsOff -> { state = State.STARTED; start() }
            else -> state = State.HELD
        }
    }

    fun timeout() {
        if (state == State.WAITING) { state = State.STARTED; start() }
    }

    companion object {
        const val NO_ACTIVITY_MS = 1000L
    }
}
