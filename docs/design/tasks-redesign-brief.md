# DACI Brief: Redesigning the Tasks System in Life on Rails (LoR)

## 1. Goal & Constraints
- **Goal:** Broadly redesign LoR's task system (information architecture, mental model, views, navigation, and interaction model — not just cosmetic CSS) so that tasks are organized around **goals, projects, and forward momentum**, rather than an overwhelming, flat, chrome-heavy checklist.
- **Core motivational insight (from the user):** *"Being motivated to do a task comes from the goal it achieves, not from just checking off a task (at least not for the non-routine stuff)."*
- **User & Product Constraints (from `docs/v2-product-engineering-spec.md` & `DESIGN.md`):**
  - Single-user self-hosted personal OS for an owner with **executive dysfunction**: must cost less to keep up than to abandon. Low friction, no daily tax, no guilt/shame-red overdue lists, no toxic streaks. `Reset Visibility` (`later` / snooze) must remain safe and non-punitive.
  - **Existing data model (`src/db/schema.ts`):** Unified `intent` graph (`goal`, `project`, `habit`, `task`, `metric`) connected via `intent_link` (`measures`, `blocks`, `derived_from`), with `status` (`active`, `waiting`, `paused`, `later`, `done`, `archived`), `waiting_on_entity_id`, `assignee` (`owner` | `agent`), `flagged_at`/`flag_note` ("Needs you"), `due_at`, `snoozed_until`, `google_task_id`, `estimate_hours`, `weekly_hour_target`, and wiki `page.intent_id`. Schema changes are allowed if justified, but we already have rich graph + time-tracking + agent + wiki primitives.
  - **LoR's unique differentiators vs. generic to-do apps:** LoR already tracks actual time against goals/projects (`time_block` / `commitment`), has an AI agent that creates/works/flags tasks (`With the agent`, `Needs you`), tracks people (`waiting_on`), and has a wiki (`page`) per goal/project.
  - **Design north star:** "Elite: Mostly Harmless" (`DESIGN.md`, dark-only, Amber = now/tracked/selected, Cyan = planned/agent, Coral = broken only, never red for overdue). Note: per mission `lor-2803`, the theme stays in spirit — nothing in the theme is sacred if a better interaction/layout serves clarity and delight.

## 2. Current Artifact & User Critique
- **Screenshot of current `/tasks`:** `/home/supadava/.t3/userdata/attachments/bd2e86af-5cbb-4a99-870a-630fd52f1d74-6a19eca2-6fca-4587-be70-2856550e782e.png`
- **Current code:**
  - Tasks screen: `/home/supadava/projects/life-on-rails/src/routes/tasks.tsx`
  - Goals screen: `/home/supadava/projects/life-on-rails/src/routes/goals.tsx`
  - Shell & global header: `/home/supadava/projects/life-on-rails/src/routes/__root.tsx`
  - Schema: `/home/supadava/projects/life-on-rails/src/db/schema.ts`
- **What's broken today (user's diagnosis):**
  1. **Too much stuff on one screen:** Inline orange-framed `QuickAdd` bar + 5 status tabs (`Open`, `Waiting`, `With the agent`, `Later`, `Done`) + 7 filter/group/sort controls + flat task list + empty 440px side inspector + Reset Visibility footer.
  2. **Add-task bar feels like a search bar and is in the wrong place** (especially redundant with `Add task [q]` already in the top-right header).
  3. **Single view is trying to do far too much** (triage, browsing, filtering, agent handoffs, waiting-on, backlog, archive, editing).
  4. **Missing organization & momentum:** Goals and projects live in a separate `/goals` tab, leaving `/tasks` as a flat soup with faint grey parent labels. No sense of project structure, milestones, or forward progress toward a goal.
- **External reference points (brief research):**
  - **Things 3:** Calm Areas → Projects → Headings → To-dos hierarchy; circular **progress pie charts** on every project; curated Today vs. Upcoming vs. Anytime vs. Someday; Quick Entry as a modal/hotkey, never a giant search-like bar at the top of the list.
  - **Todoist:** Ultra-fast NLP capture, flexible projects/sections, but prone to becoming an overwhelming flat "guilt list" without structural boundaries.
  - **Linear:** Initiatives → Projects (with progress/milestones) → Cycles → Issues; keyboard-first, crisp view separation (Inbox / My Issues / Projects / Views) so one screen never tries to do every job.
  - **Sunsama & ADHD/executive-dysfunction UX:** Strict horizon limiting ("spotlight" / small curated focus), effort/time-based momentum (rewarding time/engagement on a goal, not just binary checkmarks), non-punitive "fresh start" rollovers, and explicit goal-to-next-action bridging.

## 3. Open Forks vs. Settled Calls
- **Settled:**
  - Single-user, executive-dysfunction-friendly, non-punitive (no red overdue guilt, no toxic streaks).
  - Tasks must connect viscerally to Goals/Projects and show forward momentum.
  - Remove the search-bar-like inline QuickAdd from the top of the list; split overloaded responsibilities into cleaner views/surfaces.
- **Open Forks (what we want `explore` to map):**
  1. **Information Architecture — Tasks vs. Goals vs. Projects:** Should `/tasks` and `/goals` merge into one unified Goal/Project workspace (e.g., Things/Linear-style sidebar of Goals & Projects + focused execution views), or remain separate with a clearer contract? Where do routine/admin/one-off tasks live vs. goal-advancing project work?
  2. **The Momentum & Motivation Engine:** What actually makes a user *feel* forward progress toward a goal in LoR (combining tasks, project milestones/completion, and LoR's unique time-tracking/hours + agent work) without creating a daily maintenance tax?
  3. **View Splitting & Agent/Waiting Surfaces:** How should the 5+ overloaded buckets (`Open`, `Waiting`, `With the agent`, `Needs you`, `Later`, `Done`, `Inbox/Unorganized`) be separated or surfaced so the main view stays calm and actionable?
  4. **Capture & Task Detail UX:** Where does task creation live (global `q` modal, contextual "+ Add to project", inbox), and how should inspecting/editing a task work instead of a permanently empty 440px right pane?

## 4. DACI
- **Driver:** This thread (Gemini 4 Neon)
- **Approver:** User (Sumeet)
- **Contributors:** Claude Fable 5.2, GPT 6.2 Astra (voice, no veto — `explore` stance, read-only)
