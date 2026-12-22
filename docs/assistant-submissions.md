# Check a question without sending it twice

Version 1 lets a client check the original submission after a lost response.
A check never dispatches a command, including after restoring a database that
has no record of that submission. Acceptance confirms the handoff returned
success and its channel observation committed. It does not confirm completion
of the requested work.

## Requests and boundaries

Today calls `submitAskAgentFn({data: request})` in `src/server/functions/today.ts`.
Search and Assistant use `POST /device/assistant` with JSON under the existing
owner/device access gate. The shared operation is `submitAssistant` in
`src/server/channel/submission.ts`. The three production web composers use
this contract. Legacy endpoints remain available for earlier clients.

```json
{
  "version": 1,
  "action": "submission-submit",
  "submission": {
    "id": "10000000-0000-4000-8000-000000000001",
    "origin": "app",
    "text": "Fictional question about the paper moon.",
    "reply_to": null
  }
}
```

Use `action: "submission-check"` with the **same submission object** to check.
The dashboard object has `origin: "dashboard"` and a required
`about: "Today, 2026-12-22"` instead of `reply_to`. Only a real calendar date
in that exact form is accepted. The app endpoint refuses dashboard objects
and extra context. Today refuses app objects. Both schemas reject unknown
fields, versions and actions. Text is trimmed and bounded to 1–16,000 UTF-16
code units after trimming. Reject NUL and unpaired surrogates before sending
because PostgreSQL cannot store them in JSON. IDs are lowercase canonical
UUIDs. Clients create a random UUID for each intentional new submission.
Accept UUIDv8 for observation IDs. A quote is a UUID or explicit null.

Keep the submitted trimmed text, origin and date/quote frozen with the ID.
A changed text, an explicit quote change, clearing and retyping, or a deliberate
second identical message starts a new draft with a new ID. A day rollover or
a quote disappearing during refresh does not change an outstanding submission.
A late reply applies only to its original ID and must never clear a newer draft.
Clients keep this identity in memory through failed sends and route refreshes;
reads and reopening a composer must never send automatically.

These nested requests have no top-level `text`. Old Today validators refuse
them, and the old device work parser refuses their action, before handoff.
Legacy `askAgentFn`, `askFromDashboard`, `replyInbox` and `{action:"send",text}`
remain available with their previous delivery semantics and no retry guarantee.
The ordinary command remains `thread send <original-thread> -`; stdin and
`wrapInbound` preserve sender, local timestamp, Today context, quoted message,
task reference, and context from other runs. Read and work actions are separate.

## Results

Every typed result has `version: 1` and the matching `submission_id`.

| Outcome | Additional fields | App HTTP status | Meaning |
| --- | --- | --- | --- |
| `accepted` | `observation_id`: valid UUID | 200 | Matching receipt and observation exist. |
| `uncertain` | None | 202 | Acceptance cannot be established. Check the original inbox before starting a separate message. |
| `conflict` | None | 409 | This ID belongs to a different client request. Do not resubmit it. |
| `refused` | `phase:"preflight"`, `code:"assistant-unavailable"` or `"quote-missing"` | 409 | This submit was refused before any hold was created. Keep the draft; a later first attempt is allowed. |

A check never returns preflight refusal. Unknown or malformed requests get a
generic 400 and no delivery permission. Existing HTTP content-type and
cross-site guards return 403. HTTP status alone grants no retry authority:
conflict and preflight refusal deliberately share 409. A timeout, generic
success, generic error, unknown version, different ID, malformed observation ID,
extra metadata or contradictory result means uncertainty. Web clients can use
`parseSubmissionResult(raw, expectedId)` from `src/shared/assistantSubmission.ts`;
null means unreadable. Kotlin must apply the same strict rules. Results carry
no message, quote, destination, assistant context or CLI diagnostic.

## Durable evidence and limits

`sync_cursor.name = assistant_submission:v1:<id>` stores a versioned hold or
receipt. It contains the submission ID, a SHA-256 fingerprint of the canonical
array `[1,id,origin,trimmedText,aboutOrReplyId]`, timestamp, state and the
structurally validated original thread/executable. Only an accepted receipt
has an observation ID. It contains no message text or quote contents. The
destination stays private in SQL and is not part of client identity.

First submit serializes by submission ID with a PostgreSQL advisory transaction
lock. It checks existing evidence, configuration and a fresh quote before
inserting a hold. It reads back the exact hold before committing. Only the
caller whose new hold commit is positively acknowledged dispatches.
A lost commit acknowledgment cannot authorize sending.
Handoff takes place outside that transaction, using the captured destination.
Concurrent submit/check calls can read the committed hold while handoff is
blocked. No process takes over an old hold, by age or otherwise.

After handoff, one transaction inserts the ordinary channel observation and
updates the exact original hold to accepted. The observation's ID is
`stableId("assistant-submission-v1", id)` and its payload also records
`submission_id` and `submission_version:1`. An existing observation at that
ID blocks a new handoff even if its receipt is missing. A collision during
recording or a missing or inconsistent receipt rolls back the observation.
Check uses a repeatable-read, read-only
transaction and verifies the receipt against that observation's identity,
timestamp, sender, source, type, text, context and quote. Current configuration
and quote visibility do not affect a completed receipt. Malformed, empty,
contradictory or mismatched evidence never authorizes another handoff.

A crash before launch can strand an unsent message. A crash after receiver
acceptance, a command failure after acceptance, or a failed observation/receipt
commit can strand a sent message. All remain uncertain. There is no retry,
background worker, history matching by prose or recovery of undelivered text.
Reconciliation is manual. Losing client state can lose the protected identity;
inspect the inbox before starting again. An intentional new ID is a separate
message and may duplicate an earlier uncertain send.

The guarantee requires the original evidence. Stop writers during restore,
compare restored evidence with the original inbox and reconcile uncertainty
before enabling new sends. Check against an older snapshot cannot send. A
fresh submit after deleting its hold/receipt is outside the guarantee. The
ordinary SQL backup retains these rows without new schema or grants.

## Reusable fixtures and verification

`android/fixtures/assistant-submission-v1.json` is fictional shared input for
both languages and travels with `android/` to the build host. Its
`valid_requests` and `invalid_requests` exercise strict request parsing;
`valid_results` and `invalid_results` carry `expected_id` for operation-bound
reply parsing. For `text_boundaries`, form the text as `unit.repeat(repeat) + suffix`
and apply it to either valid origin; `valid` is the expected parsing outcome.
These cases include astral characters to distinguish UTF-16 units from code
points. Kotlin tests can read it relative to the Android project root
or add `android/fixtures` to test resources. The web suite reads the same file
in `tests/shared/assistantSubmission.test.ts`, with additional UTF-16 bounds.

The web lifecycle tests in `tests/shared/submissionComposer.test.ts` cover
late replies, edits and same-text retyping, frozen dates and quotes, strict
confirmation, preflight authority and explicit identical sends. Route reads
retain one successful snapshot per route in a router instance; failed
revalidation keeps the mounted composer and labels the displayed data stale.
`tests/shared/routeReads.test.ts` checks that retention and recovery, including
separate keys for manual day navigation and Search queries. These pure tests
do not replace a compiled browser trial with an actual interrupted service.

After an unclear send, the button becomes **Check submission**. Dismissing a
notice or using an unrelated page action does not change that operation.
**Start a new submission** preserves the words, warns of possible duplication
when the earlier result is unclear, and sends nothing. Editing the words,
choosing another quote or clicking **Remove quote** while Send or Check is
pending or unresolved also starts a new draft and warns about duplicates.
You must click Send again. In Search, choose **Start a new submission**
to repeat an accepted message with the same query. A fresh reply needs a
visible quote.
You can still check the original submission after its quote leaves the inbox.
The midnight refresh keeps the original submission date. Navigating to a
different day opens a fresh composer.

`tests/db/assistantSubmission.test.ts` exercises actual SQL holds, races on
separate pools, payload conflicts, quote loss, changed settings, malformed and
contradictory evidence, and transaction failures. `tests/db/assistantSubmissionHttp.test.ts`
starts disposable HTTP processes with `tests/fixtures/assistant-submission-server.ts`
and a separate synthetic recording executable. It counts receiver invocations
independently of observations, races processes, checks a blocked handoff, kills
the server before/after acceptance and restarts against the original SQL.
No real assistant, account or production configuration is needed.
