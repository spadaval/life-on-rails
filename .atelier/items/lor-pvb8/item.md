---
schema: atelier.item
schema_version: 3
id: lor-pvb8
title: The lor skill teaches agents to leave a card with atelier card
status: in_review
mission: lor-a2s1
labels: []
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Ad2510eb2-480c-4d95-b572-8e4a837bde9d%3Adelegate-task%3Ae1697a8b-ccb6-4039-be3b-6dead488fbc6
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T14:39:00.732Z
---

## Goal

From the minute follow-up cards move to Atelier Server, an agent that finishes a thread leaves its card there. Every agent on the owner's machine learns how from this repository's `skill/SKILL.md`, in the section "Leaving a card when you finish": the installed `lor` skill is this repository's `skill/` directory, so the file on `main` is what agents read. Today that section teaches `lor card`. This item changes it to `atelier card`.

It is approved ahead of the cutover and merged by the mission's lead during it, not before: until then agents must keep writing cards to LoR. Its implementer does not merge it.

## Ready for review

- [x] The section teaches leaving a card, reading replies and settling a card with `atelier card`, using the flags the installed tool has (`atelier card --help`), and no command under `skill/` tells an agent to write a card with `lor card`.
- [x] Every statement the section makes about behaviour was seen to hold for the installed `atelier card`, and is left out if it does not: that running the same `add` again makes no second card, where a reply goes, what `list --replied` includes, and what `settle` does. The report gives the commands run and what they printed, with made-up text.
- [x] The section says what an agent needs to read the output: `atelier card` prints text unless given `--json`, where `lor card` printed JSON.
- [x] Those checks ran against a throwaway Atelier Server started for this item (its own config file, port, data directory and token file, with `ATELIER_SERVER_URL` and `ATELIER_CARDS_TOKEN_FILE` pointing the CLI at it) and stopped and removed afterwards. Nothing was written to the installed server on its default port.
- [x] Any other text in the repository that teaches an agent to write a card is changed the same way, and the report lists what was searched and what was found. Text that describes LoR's own card code stays as it is until lor-scul removes that code: `lor help`, the spec's CLI and API sections, the verify skill's API reference and `AGENTS.md`'s lines on the cards token.
- [x] Nothing else changes: `lor card`, the card routes, their tests and `LOR_CARDS_READ_ONLY` are untouched.
- [x] `pnpm typecheck` and `pnpm test` pass.

## Scope

- `skill/SKILL.md`, and other agent-facing instructions for writing a card if the search finds any.
- Out: `cli/lor.mjs`, `src/`, `tests/`, the Atelier repository and its installed server and config, and merging this item.

## Report

One statement was not seen end to end: that T3 puts the card in its sidebar and brings the reply to the thread. T3's sidebar does that, not `atelier card`, and no T3 was connected to the throwaway server. What was seen is that the card stores the writing thread's id, that a reply is stored on the card, and that marking it delivered records the thread and settles the card. The T3 frontend's source (`apps/web/src/cards/reply.ts`, read, not run) sends the reply to that thread as a user message. The sentence was already in the skill and is unchanged. The cutover should try one real reply.

**What changed.** Only the section "Leaving a card when you finish" in `skill/SKILL.md`. Its three commands are now `atelier card`. It also says that `list --replied` covers every thread's cards, that a changed subject or body makes a second card, that `add` outside a Git checkout needs `--project`, and that the output is text unless given `--json`.

**What was run**, with `atelier` and `atelier-server` 0.13.0, made-up text, and made-up thread ids in `T3CODE_THREAD_ID`. `<id>` stands for the card's id.

The same `add` twice, then once more after the card was settled:

```
$ atelier card add --kind decide --subject "Keep the old importer or delete it?" --body "Nothing has used it since October. I would delete it." --link "Diff=https://github.com/example/app/pull/12"
Left this card:
- **decide** Keep the old importer or delete it? (importer, open; <id>)
$ (the same)
This card was there already, so none was made:
- **decide** Keep the old importer or delete it? (importer, open; <id>)
$ (the same, after a delivered reply)
This card was there already, so none was made:
- **decide** Keep the old importer or delete it? (importer, settled; <id>)
  - Reply (delivered): Delete it.
```

A changed body, a changed subject, or the same command with `--thread thread-example-2` each printed `Left this card:` with a new id. A changed link alone did not: it printed `This card was there already` and kept the first link.

A reply. The CLI has no command to write one, so it was posted as T3's sidebar does, to the throwaway server's `/api/v1/cards/<id>/reply` and then `/delivered`:

```
$ atelier card list --replied        # before any reply
No cards.
$ atelier card list --replied        # after /reply
- **decide** Keep the old importer or delete it? (importer, open; <id>)
  - Reply (not delivered): Delete it.
$ atelier card list --replied        # after /delivered; `card list` no longer shows it
- **decide** Keep the old importer or delete it? (importer, settled; <id>)
  - Reply (delivered): Delete it.
```

`card list --replied` run as `thread-example-1` also listed a reply on `thread-example-2`'s card, so it is not limited to the caller's thread. `add --json` printed `{"card": {..., "thread": {"id": "thread-example-1", ...}, "reply": null, ...}, "created": true}`.

Settling:

```
$ atelier card settle <id>           # twice, the same answer, exit 0
- **look** New chart to look at (importer, settled; <id>)
$ atelier card settle 00000000-0000-4000-8000-000000000000
atelier-server refused: no card has that id (not-found)      # exit 1
```

A settled card leaves `card list`. A card settled by hand still takes a reply, stays settled, and shows in `list --replied`.

Outside a Git checkout:

```
$ atelier card add --kind warning --subject "The disk is nearly full"
card add needs --project <name>: there is no Git checkout here to name the project by      # exit 2
$ atelier card add --project example --kind warning --subject "The disk is nearly full"
Left this card:
- **warning** The disk is nearly full (example, open; <id>)
```

**The throwaway server** had its own config file, port (3791), data and state directories and token file in a temporary directory, with no T3 or mail command configured. Every CLI write went through a wrapper that set both variables. The server was stopped and its directory deleted. `atelier card export` from the installed server was the same before and after: no cards.

**What was searched.** `lor card` across the repository, then `card` together with sidebar, thread or settle wording in Markdown, scripts, code and JSON, `src/db/pages/agent.md` and `runner/` included. `archive/` and the vendored design skill were left out. Nothing else outside `.atelier/` teaches an agent to write a card. What describes LoR's own card code was left for lor-scul: `cli/lor.mjs`'s help, the spec (Settled choices, the settings, table, CLI and API sections), the verify skill's API reference, `AGENTS.md`, `.env.example`, and comments in `src/` and `tests/`.

For the lead: the open item lor-z20l, the weekly review's cards, tells its implementer to use `lor card list --replied` and `lor card add`. It is another item's record, so it was not edited here. It needs `atelier card` after the cutover. Its question about the key of a settled card is answered above: `add` returns the settled card and does not reopen it.

**Checks**, one at a time:

- `pnpm typecheck` passes. A new worktree lacks the ignored `src/routeTree.gen.ts`, and typecheck fails without it. It was generated here by starting Vite's middleware server briefly, and is identical to the main checkout's.
- `pnpm test`: 53 files, 516 tests, all pass.
- `git diff main --stat` shows `skill/SKILL.md` and this record only.
