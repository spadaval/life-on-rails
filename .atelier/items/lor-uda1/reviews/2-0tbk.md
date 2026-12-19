---
schema: atelier.review
schema_version: 3
round: 2
commit: aaa3fd7b533b64d9fab489ea1fc7e32ce35f7aec
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Ad39f4245-cde3-4cbf-b53f-f5995a80cd13
model: null
verdict: null
created_at: 2026-12-19T21:06:31.022Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

## Finding 1: Important: `restoreGuards` accepts untracked dated rows and `member` slug drift before reinstalling triggers
Recommendation: fix now
Was: 1-9eks.1
Response: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 2: Important: Dated refusals conflate stale base and per-note file sessions with `topic-writer-unavailable`, and mask `page-exists` on legacy creates
Recommendation: fix now
Was: 1-9eks.2
Response: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 3: Important: `dated-pages` CLI reconciles durable state and executes `--adapter` before validating command and mutation arguments
Recommendation: fix now
Was: 1-9eks.3
Response: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
Now: kept
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->
