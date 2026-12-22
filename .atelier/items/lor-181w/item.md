---
schema: atelier.item
schema_version: 3
id: lor-181w
title: Check an uncertain send from Today, Search and the Assistant inbox
status: building
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-3k3v
implementers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3Ac3485af8-e272-4814-beb4-3b51b4f46f36
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T14:06:42.703Z
---

## Goal

When an assistant submission is uncertain, check it from the open
draft in Today, Search and Assistant. A fresh draft can use the same
words. Preserve a newer edit and its quote when the earlier response
arrives. Keep web drafts in memory.

## Ready for review

- [ ] Follow [the composer and confirmation rules](../../missions/lor-6dc7/decisions.md#decisions)
  at all three entry points. Include delayed and out-of-order results,
  same-text replacement, changed context or quote and old servers.
- [ ] Repeat the compiled lost-response trial using the verify skill.
  Count calls and observations as well as clicks, confirmations,
  visible drafts and intentional repeats. Exercise an unresolved
  handoff and a known refusal. Keep existing Today Undo, Search
  shortcuts and Assistant work actions intact.
- [ ] A page action, dismiss or Undo cannot turn Check back into
  Send. Allow an explicit new submission after uncertainty even
  for a fixed Search query. Starting over sends nothing and warns
  of the duplicate risk. Test this separately from a fresh Send.
- [ ] Across automatic date rollover, Check uses the submitted date
  and ID. A new send uses the newly displayed date. Drop the reply
  that evicts its own quote from the 50-message window. Confirm
  through Check without cancelling the quote or sending again.
- [ ] Keep a pending draft and its check available in the same tab
  when service loss includes the failed send and revalidation,
  including Today's minute refresh. Recover without a document reload,
  retyping or another send. A read failure can never trigger a write.

## Scope

Use the server contract from [lor-3k3v](../lor-3k3v/item.md). Keep the
legacy server entry points for earlier clients. No Android changes or
additional storage.

## Report

The three production web composers now use the strict version 1
[submission contract](../../../docs/assistant-submissions.md). An unclear
reply keeps the frozen request and changes the button to Check submission.
Only a matching accepted receipt clears the submitted draft. A typed
preflight refusal permits Send only when it answered a submission, never
when it answered a check. Editing, changing a quote and explicitly starting
over create separate drafts; late results cannot clear or confirm them.
Search requires Start a new submission and a separate Ask Agent click for
an intentional identical repeat. Starting over after uncertainty preserves
the words and warns about possible duplication without sending anything.

Failed shell, Today and Search reads now retain the last successful snapshot
inside the router instance and label it stale. Their composers remain
mounted through failed route revalidation, including Today's minute refresh.
Older reads cannot overwrite a newer snapshot. No draft or submission is
stored outside memory. An automatic date change retains the original
submission context for Check; explicit day navigation opens a fresh composer.
A check remains available when an inbox refresh removes the quoted message.
A fresh reply still requires a visible target.

The common lifecycle is in
[submissionComposer.ts](../../../src/shared/submissionComposer.ts), with
[focused tests](../../../tests/shared/submissionComposer.test.ts).
[Route read tests](../../../tests/shared/routeReads.test.ts) cover hydration,
repeated read failures, recovery, key separation and ordering. The Assistant
fetch tests cover typed HTTP results separately from legacy/work success.
Existing Today and Assistant browser checks now stub version 1 replies and
assert that a late acceptance does not confirm a newer draft.

Local checks passed:

- `pnpm typecheck`.
- `pnpm test`: 58 files, 567 tests.
- `node --check scripts/ui-check.mjs` and `git diff --check`.

Compiled screens, the counting receiver, a real service outage, installed
midnight and quote-eviction trials, independent review and submission remain
with the lead. No build, service, database, device or live account was used.
The Ready for review boxes remain open pending that verification.

Selectors and next checks:

- Today: `[data-today-composer]`, input `Ask the agent`, Send, Check
  submission, and `[data-submission-phase]`. Drop an accepted reply, keep
  the service down through the minute refresh, recover, and check the same
  ID and date without another handoff. Test automatic midnight separately
  from Previous day. Confirm that dismissing feedback and unrelated actions
  or Undo preserve Check, and typing does not remove another action's Undo.
- Search: `[data-search-composer]`, Ask Agent, Check submission and Start a
  new submission. After an unclear send, fail route revalidation and recover
  in the same tab. Starting over must send nothing; the next explicit click
  must use a new ID with the same query. Repeat this after confirmed success.
  Keep Add task, New note, Start, Log and ordinary search behavior intact.
- Assistant: `[data-inbox-composer]`, textarea `Message the assistant`,
  `[data-reply-context]`, `[data-message-id]` and Check submission. Reply to
  the oldest of 50 messages, lose the reply that evicts the quote, refresh
  and check without cancelling it. A separate new submission with that
  missing quote must remain blocked. Hold an acceptance, clear and retype
  the same words and choose another quote; releasing the old result must
  preserve both. Verify work decisions and mark-read separately.
- Across all three, count receiver calls independently from observations.
  Exercise a held handoff, a known preflight refusal, conflict, legacy or
  malformed replies, and a check returning a preflight-shaped refusal.
  Only the known refusal to a submission can return to Send. Invalid text,
  including NUL, must start no operation. Reads and reopening must never send.
