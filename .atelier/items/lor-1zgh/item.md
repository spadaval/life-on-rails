---
schema: atelier.item
schema_version: 3
id: lor-1zgh
title: Explain which T3 requests the phone can answer and where failures appear
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:e4720080f71aa90b7ce647c390c19f0f247c4b09aabfe05488f5d11aa6452c30
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T04:00:19.720Z
---

## Goal

Taken from deferred finding lor-69f1/1-o5zp.1, in .atelier/items/lor-69f1/reviews/1-o5zp.md:

> Finding 1: Useful: Update `docs/v2-product-engineering-spec.md` to reflect review-in-T3 and deny-only cards
> Recommendation: defer
>
> In `docs/v2-product-engineering-spec.md`, the phone state-of-the-build section still says Agent cards offer "approve or deny" (line 557) and `T3Connection.kt` "answers approvals and questions" (line 571). Now that LoR directs approval review to T3 and only dispatches denials and question answers, updating those two lines will keep the spec aligned with the build.

## Ready for review

- [x] The spec says where to review and grant a T3 approval, which actions LoR can send, and how child requests and notification links work.
- [x] It distinguishes Agent's request count and stale state from recent failures and the combined Home block. The wide view matches the same rules.
- [x] Only the product spec and this item's records change.

## Scope

Phone approval and failure wording in the product spec. Preserve the separate LoR Assistant work decisions. No implementation, builds, deployment or device changes.

## Report

The spec now directs the owner to the requesting T3 thread for approval and explains the limits of the link and the data LoR receives. It covers local denials, question answers, the notification actions, the parent conversation and child request, and the offline and wide views. Failed turns have a separate section on Agent. The Home block still counts recent failure cards and LoR flags alongside request cards.

Checked the phone and role descriptions against AgentQueue, AgentPageView, ThreadView, Commands, LiveTurns, LiveUpdates and ApprovalReceiver. A local text check matched 14 UI labels, checked the count and dispatch rules and found no stale approval or failure claims. A scope check against the moving tip first included an unrelated People and Notes merge. Rechecking from the common base confirmed that only this record and the spec changed. The whitespace check passed. No Android build, service or device action was needed for this documentation fix.
