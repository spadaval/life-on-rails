# Recovering useful behavior from the reset

Sumeet approved the December 12 feature recovery recommendations in this thread. The daily experience should suggest one useful action and explain progress without requiring cleanup. Recover passive time reconstruction, history, momentum, next actions, project context, customizable panels and Home blocks, task tools, command search and an optional weekly review with voluntary mood or energy entries. Preserve the reset's exclusions. No live writes during development.

## Decisions to make

1. How can nightly reconstruction represent supported slices and holes, tolerate late evidence and protect edited time?
2. What should a free slot and a running project reveal on the Fold and the dashboard?
3. How should habit evidence, voluntary logs and progress history work together without introducing daily upkeep?
4. Where should power tools live so regular use stays simple?

## Question 1 contribution: reconstruction, evidence and prior corrections

Research recommendation: reconcile explicitly supported intervals, including intervals with no existing fill block, through one atomic server operation. Keep hours derived from commitments. Leave unsupported time uncommitted, and treat the owner's corrections as durable constraints rather than instructions the next model run must remember.

### Existing behavior that shapes the choice

- `src/db/pages/agent.md`, nightly step 7, already distinguishes human T3 messages from delegated work, forbids bridging gaps over 15 minutes, and says commits alone prove output rather than time worked. It only labels ended, uncommitted blocks whose entire interval is supported. `cli/lor.mjs` exposes recategorize but no split or historical interval creation, so supported computer work with no phone/place/calendar block cannot be recovered through that command.
- `src/server/attribution/blocks.ts` recategorizes the entire block, replaces its commitment and can close a running block. The nightly restrictions are prompt instructions, not checks in that endpoint. `splitBlock` exists internally, retains fill origins and skips resync for fill; a later `syncFill` can replace uncommitted fragments. Its evidence assignment uses observation midpoints, which loses shared evidence when an observation spans both children.
- `src/server/attribution/fill.ts` preserves committed blocks and derives calendar, phone and place fill around them. Uncommitted identity depends on exact interval boundaries. Clearing a commitment removes `rule_id`, but neither that nor its surviving label records a durable rejection across regenerated blocks. `commitment.via = 'agent'` identifies a writer, not whether the owner instructed that write or whether unattended inference may revise it.
- `observation.ingested_at` exists, but `recordObservation` can extend an existing observation without updating it. Also, `syncDerived` refreshes evidence links only when the title changes. Unchanged display text therefore does not guarantee current evidence links. These are concrete hazards for reconstruction based only on ingestion timestamps or block labels.

### Alternatives and tradeoffs

1. **Expose split and keep recategorizing.** Smallest API addition and useful for deliberate editing. It still cannot reconstruct empty intervals, makes multi-step writes vulnerable to partial completion, and needs a lasting representation of corrections. Use as an editing tool, not the reconstruction contract.
2. **Replace the whole inferred day on every nightly run.** Simple to describe, but late uploads, concurrent edits and renamed/recreated blocks can erase corrections or churn otherwise stable history. Restrict any replacement to inference-owned intervals with unchanged revisions; never delete and rebuild an entire day indiscriminately.
3. **Reconcile supported slices against current evidence and protected time (recommended).** Each slice has start/end, label, source references and a short explanation. Under `lockBlocks`, validate the snapshot, reject stale writes, preserve protected intervals, reconcile inference-owned commitments and run `syncFill` in the same transaction. Unchanged results retain identity. This adds explicit provenance and correction state, but solves holes, reruns and partial updates together without proposals or confirmation queues.

### Recommended boundaries

- Separate source, inference and correction. Keep raw observations intact. Store the evidence references and source revision or fingerprint used for each inferred slice, including external T3 thread/message identifiers and source timestamps. A run id alone is not an explanation. Link interval evidence to every slice it supports; do not allocate an overlapping observation exclusively by midpoint. Distinguish sensed coverage from inferred duration: two messages are not continuous telemetry. Preserve the current conservative gap rule and leave ambiguous stretches grey.
- Protect owner timers, manual edits, explicit labels and auto-apply commitments. Add explicit inference ownership; do not infer revisability from `via` alone. An owner relabel, trim, split or rejection records its affected interval and supersedes the inference there. Protection must survive block replacement and include time removed by a trim, so the next run cannot fill it back. Rejecting an inference can leave a durable “leave unknown” interval; a separate deliberate action can release it. Do not turn one correction into a global app/place rule unless the owner asks to remember it.
- Read relevant prior corrections before inference and enforce them again at write time. A prose memory of corrections helps interpretation but is insufficient to prevent a stale run overwriting a newer edit. Require an expected revision for the affected interval set, including corrections, not just a still-existing block id. On a conflict, reread the changed region and recompute; do not retry the original write blindly.
- Revisit days affected by new or changed evidence, not only yesterday and not only a fixed recent window. Track actual source changes, including observation extensions and calendar changes/cancellations; advance the processed checkpoint only after reconciliation succeeds. External T3 evidence needs its own change detection contract. A periodic recent-day scan alone misses arbitrarily late uploads. Keep reconstruction in the existing nightly agent run; ingestion records affected time, rather than starting another agent loop.
- Evidence can change the label, duration or existence of an untouched inferred slice. Withdraw unsupported inference commitments and let fill reconcile; never retract owner corrections. Preserve a concise change history and show why a slice counts, who last corrected it, and what remains unknown. Do not count evidence gaps as leisure, sleep or failure merely to complete the day.

Acceptance should exercise repeat runs with no changes; inferred slices inside an existing fill block and in an empty interval; late evidence older than yesterday; an extended observation with unchanged `ingested_at`; changed evidence with unchanged title; owner rejection followed by fill regeneration; trimming with a protected removed span; stale inference racing an owner edit; interrupted reconciliation; running timers; and local-midnight/DST boundaries. Verify exact committed intervals, no overlapping actual seconds, stable unchanged identities, and unchanged owner corrections. Update the nightly instructions and spec with the new contract; this research makes no live writes.

## Design input on questions 2–4 (product and Fold interaction)

Written by the design sub-agent on 2026-12-12 from the reset brief (`docs/shaping/lor-reset.md`), `docs/making-lor-useful.md` and the code as merged in lor-hde1. These rules from those documents constrain every option below: no scores or confirm step, habit logging stays the owner's, evidence is shown and never written as a completion, trends over streaks, no completion pies, no new wall screens, no layout editor or minimap, and few messages, none of them shaped by guilt.

What exists today: `assignGapTasks` (`src/server/today.ts`) gives each free stretch of 20 minutes or more the first open task that fits. The dashboard shows only the first such slot. `/device/home` sends the running timer, events, goals, habits with an evidence line, and recent sessions, but no free slot. Project cards on Goals already carry the outcome, `last_change` and the next step (`src/server/graph.ts`). The `metric` intent type with `five_point` values still exists in the schema.

### 2. What a free slot and a running project should show

**Free slot. Options:**

- **A. One suggestion, chosen on the server (recommended).** A single function ranks the candidates for the current or next free stretch: a flagged task that fits, then the next action of a project touched in the last two weeks, then a habit with no log or evidence yet this week, then nothing. It returns one line with its reason, such as "Free until 15:40 (55m) · Tax form, ~30m". The dashboard, My Day and the wall's `one` all read it, so the three surfaces never disagree. "Start" times it straight away. "Not now" moves to the next candidate for that stretch, is kept in memory only and is never recorded.
- **B. A short list of candidates per slot.** It offers more choice, but every visible row becomes something to read and clean up. It also brings back the growing list that the reset removed.
- **C. Let the agent pick at brief time.** The picks sound better, but they go stale as soon as the calendar moves, and they cost a model run. This is better as an input to A: the brief's action ranks first when it fits.

Points that apply whichever option is chosen:

- Stretches under 20 minutes, slots inside working hours on a weekday and the late evening show nothing. An empty slot says nothing at all, rather than "nothing to do".
- An estimate is never required. A task with no estimate fits any stretch, as it does today, and the line leaves out the "~30m".

**Running project. Lead with what helps the person continue, not a scoreboard.**

- **Cover screen (My Day card):** the project name, the elapsed time, its next action as a one-tap "Done" (which then shows the next open task, or nothing), and the countdown to the next fixed commitment ("Dentist in 40m"). Stop and Switch stay where lor-hde1 put them.
- **Inner screen and dashboard:** the same card plus the project's context on the right: the outcome, the last concrete change with its age, this week's hours shown as a plain figure ("4h 10m this week", with " of 6h" only when a target is set and no colour), and the last three sessions on it.
- **Stop asks nothing.** An optional note field sits on the card, and the nightly writes `last_change` from T3, git and notes anyway. A "what did you do?" prompt on stop is daily upkeep.
- **Unfolding while timing** keeps the card in focus and opens the context pane. This ties in with lor-2fkr and lor-znfb, where the content of the cover screen lands on the right half after unfolding.

**Tradeoff:** showing week hours next to a running timer can read as a target to hit. A figure without colour, and no "remaining" number, keeps it a fact.

### 3. Habit evidence, voluntary logs and progress history

**Options for how evidence and logs combine:**

- **A. Keep them separate (today's behaviour).** The evidence line and the logged count sit side by side. The two numbers disagree, and the owner feels pushed to log what the phone already saw. That is exactly the upkeep this mission removes.
- **B. Merge them when read (recommended).** A day counts toward the cadence if it was logged or the evidence met a fixed threshold: a workout or 6,000 steps, a connected call to a person of at least 3 minutes, or a message sent to a person. Nothing is written, so the rule "nothing writes a `habit_completion`" holds. The two show differently: filled for logged, outlined for sensed. A tap shows what was seen. There is no reject control until wrong evidence is actually felt; adding one now would be a new upkeep step.
- **C. Write sensed completions in the nightly.** This makes history simple to query, but it breaks the spec's rule that logging stays the owner's, and it needs an undo path. It is not worth it, because B's union is cheap to compute when read.

**Progress history:**

- Each habit and goal gets an 8-week strip. Each habit week shows "met", "partly met" or "no data", and each goal week shows its hours. Weeks with no data are hatched, never empty or red.
- A plain trend line goes beside the strip, such as "3 of the last 4 weeks", or "up from 2h to 5h". There are no streak counters and nothing that resets to zero.
- The strip lives on the Goals card and the habit's detail. My Day shows only this week's dots.

**Voluntary mood or energy:**

- **Recommended: inside the weekly review only.** It is an optional 1 to 5 entry for mood and one for energy, stored as `five_point` metric values on two system `metric` intents. That uses the existing tables, so no schema change is needed.
- Skipping it leaves no gap, no reminder and no "missing" mark.
- The rejected alternatives: a daily prompt, which is the removed evening 1–5 ceremony, and a permanent My Day chip, which nags by being there.
- A later option, once the review is used, is a "How's it going?" verb in Quick Capture. It is not worth adding now.

**The weekly review itself:**

- It is a section of the dashboard's Time view: hours by category, each goal's week, the habit strips, one suggested change from the agent, and the optional mood and energy entry.
- The Monday weekly brief links to it. On the Fold, My Day shows a single "Your week" card on Sunday evening and Monday morning, which disappears on its own and has no badge.

### 4. Where the power tools should live

**Options:**

- **A. Tools on the object (recommended as the base).** Each task, project, habit and time span has a detail sheet: a long press on the Fold, a row menu or click on the web. The editing lives there: estimate, defer, hand to the agent, rename, recategorize, split a span, edit `last_change` or the next step. Daily surfaces show only Start, Stop, Switch, Done, Log and Capture.
- **B. A separate Tools or Settings area.** It is easy to build, but it pulls rare jobs away from their context and grows into a second app. Keep it only for rules, connections and seeds, which have no daily object.
- **C. Command search as the fast path to everything (recommended alongside A).**
  - **On the web:** Cmd-K over intents, pages and verbs ("start tax", "log walk", "task …", "recategorize 14:00").
  - **On the phone:** the launcher's existing search gains LoR verbs and results, rather than a second palette. Search is already the most used way into the launcher, at 142 of 298 launches.
  - **Quick Capture** stays the way to create things. Search acts on things that already exist.

**Placement by surface:**

- **Fold cover:** read and act only. There is never an editor here.
- **Fold inner screen:** list plus detail, two panes. Time correction (dragging a span's edge, recategorizing, splitting) lives here and on the dashboard's Time view.
- **Panels and Home blocks:** customized only through what already exists, the Home overview and the widget picker (long press on empty Home). There is no minimap or layout editor (reset no-go 5).
- **Bulk task tools** (multi-select, defer all, reorder): only on the dashboard's Goals view. One-offs on the phone are handled one at a time from their sheet.

**Risk:** detail sheets only work if they can be found. Every object that has one shows a visible affordance (a chevron or "⋯"), because a long press alone is a hidden path.

## Decisions for delivery

1. Reconcile evidence for bounded, ended intervals atomically under the block lock. Use the existing recategorization path for supported time. Keep source, reason and boundaries through corrections. Remember owner exclusions independently of ephemeral fill ids. Scan the last seven completed local days routinely. New and changed evidence also schedules affected dates regardless of age. Revise or withdraw only untouched inferences owned by this process. Preserve all other commitments, owner edits and exclusions even on late replay. A sequence of free-standing split and relabel commands can race sync and cannot represent a hole.
2. One server selection serves web and My Day. A free stretch offers a reason, an action and a way to pass. A running project takes precedence. Screen space determines detail. Avoid guessed work schedules and fixed location rules. Keep corrections accessible from the cover via the existing web editor. Leave the wall alone.
3. Use four comparable weeks and a dated calendar. Sensed activity never satisfies a habit on its own. Generic thresholds cannot establish that the right person was called or a particular workout happened. Keep explicit mappings and manual corrections. Mood and energy are opt-in and have no effect on suggestions.
4. Use the existing launcher search and a dashboard palette. Open editing in context, keep batch tools in Manage tasks and layout choices in the existing launcher controls. Preserve Quick Capture. Offer visible touch affordances alongside shortcuts.
