---
schema: atelier.review
schema_version: 3
round: 1
commit: ce6fffb850d0f7eec57b4a41d1e4011b57f5ba74
reviewers:
- thread:delegated-task:command%3Amcp%3Ac84542e6-83ac-4283-bf0a-5a5c6bc5306e%3Adelegate-task%3A859166ea-14a4-4bb0-8ba4-2f2d849fd253
model: gpt-6.1-sol
verdict: changes
created_at: 2026-12-12T18:50:25.171247385Z
---

## Summary

The seven items cover the recovery recommendations Sumeet approved. The value warrants the work, and reconstruction followed by correction is the right first slice. Two requirements in that slice need to agree with the promised handling of changed evidence before the mission starts.

- **Complexity: high.** The mission adds a time reconciliation contract and connects database, agent, web and shared Kotlin behavior across seven items.
- **Value: high.** Recovering supported time and making it actionable addresses LoR's primary product promise.
- **Risk of merging the delivered changes: high.** Incorrect automatic commitments can silently misstate historical hours and feed misleading progress and suggestions.

I reviewed commit ce6fffb850d0f7eec57b4a41d1e4011b57f5ba74, the mission, decisions and all seven items. I compared them with the December 12 recommendations and approval in the originating thread, the reset brief, the product spec, the November inference contract and the time-trial report. I checked the current nightly instructions, observation writes, fill and commitment writers to verify the reconstruction concerns. I did not run builds, tests or screen checks: this commit changes planning documents only. Live inference accuracy and real Fold ergonomics remain unverified, as the mission states.

## Finding 1: Important: Allow untouched inference commitments to change with their evidence
Recommendation: fix now

`.atelier/items/lor-qo0o/item.md:26` requires "no writes over owner edits, commitments, ongoing or paused timers." Protecting every commitment also protects the output of the reconstruction itself: confident inferred time is a commitment under `docs/v2-product-engineering-spec.md:49`. This conflicts with the reconciliation behavior described in `.atelier/missions/lor-c0o2/decisions.md:35` and `docs/making-lor-useful.md:112`.

For example, the first run counts 09:00–10:00 for project A. Delayed evidence then supports project B for part of that hour and leaves the remainder unsupported. A rerun that cannot touch any commitment must retain A's wrong hours even if the owner never edited them. Stable totals on an unchanged rerun do not prove reconciliation after evidence changes.

Make the delivery decision and lor-qo0o's acceptance distinguish protected owner/rule commitments from untouched inference-owned commitments. Require changed evidence to revise or withdraw the latter while preserving owner corrections. Verify an unchanged rerun, a changed-evidence rerun that changes the counted intervals, and the same rerun after an owner correction. The implementer can choose how ownership and revisions are represented.

## Finding 2: Important: Do not let delayed evidence expire outside a recent-day scan
Recommendation: fix now

`.atelier/items/lor-qo0o/item.md:25` limits delayed-evidence processing to "recent local days," and the final delivery decision at `.atelier/missions/lor-c0o2/decisions.md:115` repeats that limit. The same document explicitly identifies the problem with a fixed recent window at line 34. The existing product contract also requires a day to be done again when its evidence changes (`docs/making-lor-useful.md:113`).

An offline phone can upload activity for a day that has already aged out of whichever recent window the implementation chooses. The mission can pass its current late-arrival fixture while leaving that day's supported project time permanently missing from goal and weekly history. This retains the original late-data failure behind a wider window and requires manual bookkeeping to repair it.

Require relevant new or changed evidence to cause its affected local day to be revisited regardless of that day's age. Work per run may be bounded; the outcome must not discard older pending days. Add acceptance with evidence arriving for a day outside the chosen routine scan horizon and verify that nightly reconstruction eventually accounts for it without a manual replay. Leave the change-tracking mechanism to lor-qo0o's implementer.
