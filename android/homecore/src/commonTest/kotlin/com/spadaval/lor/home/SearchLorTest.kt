package com.spadaval.lor.home

import com.spadaval.lor.lab.Parts
import com.spadaval.lor.lor.LorFind
import com.spadaval.lor.lor.LorFound
import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.assertTrue
import kotlin.test.Test

/** LoR's block in the drawer's search (lor-uh4l): the reply as read, and the rows it makes. */
class SearchLorTest {
    private val reply = LorFind.read(Parts.obj(Parts.LOR_FIND_REPLY))

    private fun keys(entries: List<Entry>) = entries.map { it.key }

    @Test
    fun readsTheServersReply() {
        assertEquals("start", reply.verb)
        assertEquals("pi", reply.term)
        assertTrue(reply.choices)
        assertTrue(reply.fits)
        assertEquals(listOf("Piano practice", "Tune the piano"), reply.hits.map { it.title })
        assertEquals(setOf("start", "open"), reply.hits[0].actions)
        assertEquals(LorFind.Capture("pi", null, null, null), reply.capture)
        assertEquals("pi", reply.ask)
    }

    @Test
    fun choicesComeUnderWhichOneAndNothingIsPicked() {
        val e = lorEntries(LorFound.Read("start pi", reply), "start pi", askedElsewhere = false)
        assertEquals(listOf("lor:project:${reply.hits[0].id}", "lor:task:${reply.hits[1].id}", "lor:add", "lor:ask", "lor:h"), keys(e))
        assertEquals("Which one?", (e.last() as Entry.Header).title)
        assertTrue(lorFirst(LorFound.Read("start pi", reply)))
    }

    @Test
    fun addAndAskComeFirstWhenAskedFor() {
        val add = reply.copy(verb = "add", choices = false, capture = LorFind.Capture("call the plumber", "2026-12-18", null, "Home"))
        val e = lorEntries(LorFound.Read("add x", add), "add x", askedElsewhere = false)
        assertEquals("lor:add", e.first().key)
        assertEquals("Add task “call the plumber” · due 18 Dec · for Home", (e.first() as Entry.LorMake).text)
        assertEquals("LoR", (e.last() as Entry.Header).title)
    }

    @Test
    fun theAgentIsOfferedOnceWhenTheEmptySearchOffersIt() {
        val e = lorEntries(LorFound.Read("pi", reply.copy(verb = null, choices = false)), "pi", askedElsewhere = true)
        assertTrue(e.none { it.key == "lor:ask" })
        assertTrue(!lorFirst(LorFound.Read("pi", reply.copy(verb = null))))
    }

    @Test
    fun addKeepsWhoItIsForAndWhoItWaitsOn() {
        val c = LorFind.read(Parts.obj("""{"query":"add x","verb":"add","term":"x","hits":[],"fits":true,"choices":false,
            "capture":{"title":"Chase reply","due":null,"parentId":null,"parentName":null,"assignee":"agent","waitingOnId":"p1","waitingOnName":"Alice"},"ask":"x"}""")).capture!!
        assertEquals(LorFind.Capture("Chase reply", null, null, null, agent = true, waitingOnId = "p1", waitingOnName = "Alice"), c)
        assertEquals("Add task “Chase reply” · the agent's · waiting on Alice", captureWords(c))
    }

    @Test
    fun askingStillOffersLorsAskWithoutTheVerb() {
        val ask = reply.copy(verb = "ask", term = "what is due", choices = false, capture = null, ask = "what is due")
        val e = lorEntries(LorFound.Read("ask what is due", ask), "ask what is due", askedElsewhere = true)
        assertEquals("lor:ask", e.first().key)
        assertEquals("Ask the agent “what is due”", (e.first() as Entry.LorMake).text)
    }

    @Test
    fun nothingMatchesIsLeftOutOnlyWhenLorFoundSomething() {
        assertTrue(lorFoundAny(LorFound.Read("start pi", reply), "start pi"))
        assertTrue(!lorFoundAny(LorFound.Read("start pi", reply.copy(hits = emptyList())), "start pi"))
        assertTrue(!lorFoundAny(LorFound.Read("start p", reply), "start pi"))
        assertTrue(!lorFoundAny(LorFound.Failed("start pi", "LoR didn't answer."), "start pi"))
    }

    @Test
    fun anAnswerForOlderTextOrAWaitShowsNothing() {
        assertEquals(emptyList<String>(), keys(lorEntries(LorFound.Read("start p", reply), "start pi", askedElsewhere = false)))
        assertEquals(emptyList<String>(), keys(lorEntries(LorFound.Waiting("start pi"), "start pi", askedElsewhere = false)))
        assertEquals(emptyList<String>(), keys(lorEntries(null, "start pi", askedElsewhere = false)))
        assertTrue(!asksLor("p"))
    }

    @Test
    fun whatCannotTakeTheVerbIsShownAsFoundNotAsChoices() {
        val none = reply.copy(verb = "log", fits = false, choices = false)
        val header = lorEntries(LorFound.Read("log pi", none), "log pi", askedElsewhere = false).last() as Entry.Header
        assertEquals("LoR", header.title)
        assertEquals("nothing to log", header.sub)
    }

    @Test
    fun lorNotAnsweringIsOneLine() {
        val e = lorEntries(LorFound.Failed("ph", "LoR didn't answer."), "ph", askedElsewhere = false)
        assertEquals(listOf("lor:offline", "lor:h"), keys(e))
        assertEquals("LoR didn't answer. Only what's on the phone shows.", (e[0] as Entry.Note).text)
    }

    @Test
    fun theAppsBlockGetsItsHeaderBesideLors() {
        val apps = Results("ph", null, listOf(Block(Kind.APPS, listOf(Found(Kind.APPS, "a", listOf(Match.prepare("Phone")), "Phone" as Any)), 0)))
        val lor = lorEntries(LorFound.Failed("ph", "LoR didn't answer."), "ph", askedElsewhere = false)
        assertEquals(listOf("q:a", "qh:APPS", "lor:offline", "lor:h"), keys(searchEntries(apps, null, lor, lorFirst = false).entries))
    }
}
