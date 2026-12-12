---
schema: atelier.review
schema_version: 3
round: 1
commit: ce6fffb850d0f7eec57b4a41d1e4011b57f5ba74
reviewers:
- thread:delegated-task:command%3Amcp%3Ac84542e6-83ac-4283-bf0a-5a5c6bc5306e%3Adelegate-task%3Adf742e32-54d7-438c-bd8e-2b3aa0116aed
model: claude-opus-5-5
verdict: changes
created_at: 2026-12-12T18:50:07.110321464Z
---

## Summary

I read the mission, `decisions.md` and all seven items at ce6fffb, and checked them against AGENTS.md, the spec's commitment rules (`docs/v2-product-engineering-spec.md:189`, `:230-237`), the reset's no-gos (`docs/shaping/lor-reset.md:42-50`) and the write functions in `src/server/attribution/blocks.ts`. The plan covers what the recovery recommendations name: reconstruction with corrections (lor-qo0o, lor-1jxb), history (lor-4gam), next action and running-project context (lor-4s3y), launcher placement (lor-iwab), bulk tools and search (lor-uh4l), and the weekly review with optional mood and energy (lor-0j7o). The order is a single chain, which matches the mission's own rule to serialize shared files and the test database. Each success criterion maps to at least one item.

I could not see the thread where Sumeet approved the recommendations, so I took `decisions.md` ("Sumeet approved the December 12 feature recovery recommendations") as the record of what he asked. Two places leave a criterion that a change could pass while missing the decision behind it; those are fix-now. The rest are for the implementers.

## Finding 1: "Recent local days" and "a late arrival" give the late-evidence criterion no checkable bound
Recommendation: fix now
lor-qo0o's second Done when line says the nightly "processes delayed evidence over recent local days", and success criterion 1 says the fixture contains "a late arrival". Neither says how late. Decision 1 in `decisions.md` chose "Replay recent days to catch delayed uploads" over the research's "revisit days affected by new or changed evidence", and the research notes that a fixed window "misses arbitrarily late uploads". That choice is fine, but without a number a one-day replay passes the criterion, and the reviewer cannot tell whether evidence arriving three days late should be picked up or ignored. State the window (for example "evidence up to 7 local days old") in lor-qo0o and in criterion 1, and say that evidence older than the window is left uncounted, so the fixture can include one arrival inside and one outside it.

## Finding 2: lor-4gam's criterion checks that evidence never *records* a completion, but the decision is that it never *counts*
Recommendation: fix now
Decision 3 says "Sensed activity never satisfies a habit on its own", overruling the design input's option B, which counts a day toward the cadence when the evidence met a threshold, computed at read time and never written. lor-4gam's Done when says only "Evidence alone never records a completion". Option B writes nothing, so it would pass that line while doing what decision 3 rejected. Change the line to say that evidence alone never counts toward a habit's target or history, and is shown separately (as success criterion 2's "see sensed activity separately" already implies).

## Finding 3: Reconstructing an empty interval adds a way to create a committed block that the spec does not list
Recommendation: defer
The spec (`docs/v2-product-engineering-spec.md:189`) and AGENTS.md name three commitment writers. `blocks.ts` has no way to create an ended block for a past interval: `startManualBlock` starts a running timer, and `splitBlock`/`recategorizeBlock` need a block to exist. lor-qo0o must therefore create blocks of a new, inference-owned kind (decision 1 and the research require ownership that is not "timer/manual", which outranks everything and would freeze the inference). That can still go through `recategorizeBlock` in one transaction, so the mission's "preserve the direct commitment rules" can hold, but the spec's block table, the fill precedence line in AGENTS.md and the nightly page must say how the new block kind ranks and who may revise it. lor-qo0o's scope says "docs"; its implementer should name those rows. Concerns lor-qo0o.

## Finding 4: Which item builds the durable owner exclusion is ambiguous between lor-qo0o and lor-1jxb
Recommendation: defer
lor-qo0o must prove "no writes over owner edits", and decision 1 requires remembering owner exclusions independently of fill ids. lor-1jxb is where the owner first gets to "exclude an inference". If lor-qo0o only protects edits that already exist (committed blocks, manual timers), lor-1jxb has to add the exclusion store and re-prove lor-qo0o's rerun tests against it. Either order works; the lor-qo0o implementer should say in its report which item owns the exclusion record, so lor-1jxb does not build a second one. Concerns lor-qo0o and lor-1jxb.

## Finding 5: lor-iwab's reorder and hide controls must stay inside existing launcher controls
Recommendation: defer
Reset no-go 5 bans the Minimap and layout editor, and the mission keeps "the old layout editor" out. Decision 4 puts layout choices "in the existing launcher controls". lor-iwab's Done when ("reorder and hide optional My Day sections ... add configurable Home blocks") does not say where those controls live, so an implementer could reasonably build a new arrangement screen. Its reviewer should check that the controls are in Settings > Launcher or the existing widget picker and Home overview. lor-iwab also overlaps open items lor-2fkr and lor-znfb (what the cover shows after unfolding) and lor-4h34 (My Day task actions); its implementer should check those before starting so the work is not done twice. Concerns lor-iwab.

## Finding 6: lor-0j7o's "up to three grounded next steps" does not say what grounds them or who writes them
Recommendation: defer
The review is "automatic read-time" with "no new scheduled messages", and the design input proposed one suggested change from the agent. A read-time page cannot run the agent, so the next steps either come from a rule over the week's data or from the existing nightly or brief. "Grounded" should mean each step cites the data it came from (a neglected goal, a habit week); the implementer should state the source and the reviewer check it. Concerns lor-0j7o.
