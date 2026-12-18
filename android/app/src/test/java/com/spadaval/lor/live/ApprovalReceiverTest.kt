package com.spadaval.lor.live

import android.app.Application
import android.app.Notification
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import com.spadaval.lor.t3.PendingRequest
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class, manifest = Config.NONE)
class ApprovalReceiverTest {
    private val context get() = RuntimeEnvironment.getApplication()
    private val request = PendingRequest("child/one", "request #1", "command")

    private fun notification(request: PendingRequest?, review: PendingIntent? = null): Notification {
        val builder = Notification.Builder(context, "test")
        ApprovalReceiver.addActions(context, builder, request, review)
        return builder.build()
    }

    @Test fun reviewOpensAnActivityAndOnlyDenyCanDispatch() {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("t3code://threads/test/child"))
        val review = PendingIntent.getActivity(context, 1, intent, PendingIntent.FLAG_IMMUTABLE)
        assertTrue(notification(null, review).actions.isNullOrEmpty())
        val actions = notification(request, review).actions
        assertEquals(listOf("Deny", "Review in T3"), actions.map { it.title })
        assertSame(review, actions.last().actionIntent)
        assertTrue(actions.all { it.actionIntent.isImmutable && it.isAuthenticationRequired })
        assertNull(ApprovalReceiver.parse(shadowOf(actions.last().actionIntent).savedIntent))
        val deny = shadowOf(actions.first().actionIntent).savedIntent
        assertEquals(ApprovalReceiver::class.java.name, deny.component?.className)
        assertEquals(ApprovalTap(request.threadId, request.requestId), ApprovalReceiver.parse(deny))
        assertNull(ApprovalReceiver.parse(Intent(deny).setAction("com.spadaval.lor.live.APPROVE")))

        // Even without a T3 app link, approval never becomes a local action.
        val replacement = notification(request.copy(requestId = "request #2")).actions.single()
        assertEquals("Deny", replacement.title)
        assertNotEquals(actions.first().actionIntent, replacement.actionIntent)
    }

    @Test fun malformedOrUnrelatedBroadcastsAreIgnored() {
        val action = "com.spadaval.lor.live.DENY"
        assertNull(ApprovalReceiver.parse(Intent(action)))
        for (uri in listOf("lor://t3-approval/one", "lor://t3-approval/t/%20", "lor://other/t/r", "lor://t3-approval/t/r/extra")) {
            assertNull(ApprovalReceiver.parse(Intent(action, Uri.parse(uri))))
        }
        assertNull(ApprovalReceiver.parse(Intent("other", Uri.parse("lor://t3-approval/t/r"))))
    }

    @Test fun buttonsDispatchOnlyTheirOwnStillPendingRequest() = runTest {
        val turn = LiveTurn("parent", "Title", "Waiting", "Review", null, request)
        val sent = mutableListOf<PendingRequest>()
        for (action in notification(request).actions) {
            val tap = ApprovalReceiver.parse(shadowOf(action.actionIntent).savedIntent)!!
            val respond: suspend (PendingRequest) -> Long = { target ->
                sent += target
                1L
            }
            tap.dispatch(listOf(turn), respond)
            tap.dispatch(listOf(turn.copy(approval = null)), respond)
            tap.dispatch(listOf(turn.copy(approval = request.copy(requestId = "next"))), respond)
            tap.dispatch(listOf(turn.copy(approval = request.copy(threadId = "other"))), respond)
        }
        assertEquals(listOf(request), sent)
    }

    @Test fun repeatTapForSameRequestSendsOnlyOneRespondCall() = runTest {
        val turn = LiveTurn("parent", "Title", "Waiting", "Review", null, request)
        val dedup = ApprovalDeduplicator()
        val sent = mutableListOf<PendingRequest>()
        val respond: suspend (PendingRequest) -> Long = { target ->
            sent += target
            1L
        }
        val denyTap = ApprovalTap(request.threadId, request.requestId)
        assertTrue(denyTap.dispatch(listOf(turn), respond, dedup))
        assertFalse(denyTap.dispatch(listOf(turn), respond, dedup))
        assertEquals(listOf(request), sent)

        // A failed attempt releases the claim so the owner can retry.
        val other = request.copy(requestId = "request #2")
        val otherTurn = turn.copy(approval = other)
        val otherTap = ApprovalTap(other.threadId, other.requestId)
        var failOnce = true
        try {
            otherTap.dispatch(listOf(otherTurn), { _ ->
                if (failOnce) {
                    failOnce = false
                    throw IllegalStateException("offline")
                }
                1L
            }, dedup)
            fail("expected exception")
        } catch (_: IllegalStateException) {
            // expected
        }
        assertTrue(otherTap.dispatch(listOf(otherTurn), respond, dedup))
        assertEquals(listOf(request, other), sent)
    }
}
