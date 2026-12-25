---
schema: atelier.item
schema_version: 3
id: lor-z20l
title: The weekly review reports through sidebar cards
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-25T08:52:30.632Z
---

## Goal

The weekly review (lor-wlan) puts the few things that need Sumeet in the T3 sidebar as cards, where they already look, and stops leaving its whole report thread open for them.

Do not start this until the thread leading follow-up cards says the sidebar shows them, and cards Sumeet and other agents make by hand are working. That order was settled on 25 December. The `lor card` command alone went live that day at 03:51 EST (lor-yx1i).

## Ready for review

- [ ] Each of the at most five things for Sumeet is one card: `decide`, `look` or `warning`, with a subject that makes sense without the thread and links to the thing itself. Hands-on checks that can be done together are one card.
- [ ] The same finding in a later week does not make a second card, reworded or not: the key names the finding and not the week.
- [ ] The run reads `lor card list --replied` and the open cards first. It acts only on replies no thread has handled, and unanswered cards count toward the five.
- [ ] A reply reaches an agent that can act on it, and the counts and the link to `topics/weekly-review` still reach Sumeet.
- [ ] The nightly's rule on leaving the `Weekly` thread open is changed to match, in the seed and the live agent page.

## Scope

- The weekly and nightly sections of the agent page, `runner/weekly.sh`, and the spec's lines on both.
- A card is hidden while its own thread is open, so either settle the thread after writing its cards or use `--no-thread`, where a reply starts a new thread in the card's project (`--project`, `--root`).
- Check what `lor card add` does with the key of a card that was already settled.
