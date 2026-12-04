package com.spadaval.lor.live

import android.app.Application
import android.app.Notification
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

    private fun notification(request: PendingRequest?): Notification {
        val builder = Notification.Builder(context, "test")
        ApprovalReceiver.addActions(context, builder, request)
        return builder.build()
    }

    @Test fun notificationOffersBothDecisionsOnlyForAnApproval() {
        assertTrue(notification(null).actions.isNullOrEmpty())
        val actions = notification(request).actions
        assertEquals(listOf("Approve", "Deny"), actions.map { it.title })
        val replacement = notification(request.copy(requestId = "request #2")).actions
        assertEquals(4, (actions + replacement).map { it.actionIntent }.distinct().size)
        for ((index, action) in actions.withIndex()) {
            val pending = action.actionIntent
            assertTrue(pending.isImmutable)
            assertTrue(action.isAuthenticationRequired)
            val intent = shadowOf(pending).savedIntent
            assertEquals(ApprovalReceiver::class.java.name, intent.component?.className)
            assertEquals(ApprovalTap(request.threadId, request.requestId, ApprovalDecision.entries[index]), ApprovalReceiver.parse(intent))
        }
    }

    @Test fun malformedOrUnrelatedBroadcastsAreIgnored() {
        val action = ApprovalDecision.APPROVE.action
        assertNull(ApprovalReceiver.parse(Intent(action)))
        for (uri in listOf("lor://t3-approval/one", "lor://t3-approval/t/%20", "lor://other/t/r", "lor://t3-approval/t/r/extra")) {
            assertNull(ApprovalReceiver.parse(Intent(action, Uri.parse(uri))))
        }
        assertNull(ApprovalReceiver.parse(Intent("other", Uri.parse("lor://t3-approval/t/r"))))
    }

    @Test fun buttonsDispatchOnlyTheirOwnStillPendingRequest() = runTest {
        val turn = LiveTurn("parent", "Title", "Waiting", "Approve", null, request)
        val sent = mutableListOf<Pair<PendingRequest, Boolean>>()
        for (action in notification(request).actions) {
            val tap = ApprovalReceiver.parse(shadowOf(action.actionIntent).savedIntent)!!
            val respond: suspend (PendingRequest, Boolean) -> Long = { target, approve ->
                sent += target to approve
                1L
            }
            tap.dispatch(listOf(turn), respond)
            tap.dispatch(listOf(turn.copy(approval = null)), respond)
            tap.dispatch(listOf(turn.copy(approval = request.copy(requestId = "next"))), respond)
            tap.dispatch(listOf(turn.copy(approval = request.copy(threadId = "other"))), respond)
        }
        assertEquals(listOf(request to true, request to false), sent)
    }

    @Test fun repeatTapForSameRequestSendsOnlyOneRespondCall() = runTest {
        val turn = LiveTurn("parent", "Title", "Waiting", "Approve", null, request)
        val dedup = ApprovalDeduplicator()
        val sent = mutableListOf<Pair<PendingRequest, Boolean>>()
        val respond: suspend (PendingRequest, Boolean) -> Long = { target, approve ->
            sent += target to approve
            1L
        }
        val approveTap = ApprovalTap(request.threadId, request.requestId, ApprovalDecision.APPROVE)
        val denyTap = ApprovalTap(request.threadId, request.requestId, ApprovalDecision.DENY)

        assertTrue(approveTap.dispatch(listOf(turn), respond, dedup))
        assertFalse(approveTap.dispatch(listOf(turn), respond, dedup))
        assertFalse(denyTap.dispatch(listOf(turn), respond, dedup))
        assertEquals(listOf(request to true), sent)

        // A failed attempt releases the claim so the owner can retry.
        val other = request.copy(requestId = "request #2")
        val otherTurn = turn.copy(approval = other)
        val otherTap = ApprovalTap(other.threadId, other.requestId, ApprovalDecision.APPROVE)
        var failOnce = true
        try {
            otherTap.dispatch(listOf(otherTurn), { _, _ ->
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
        assertEquals(listOf(request to true, other to true), sent)
    }
}
