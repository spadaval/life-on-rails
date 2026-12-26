---
schema: atelier.item
schema_version: 3
id: lor-pvb8
title: The lor skill teaches agents to leave a card with atelier card
status: building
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

- [ ] The section teaches leaving a card, reading replies and settling a card with `atelier card`, using the flags the installed tool has (`atelier card --help`), and no command under `skill/` tells an agent to write a card with `lor card`.
- [ ] Every statement the section makes about behaviour was seen to hold for the installed `atelier card`, and is left out if it does not: that running the same `add` again makes no second card, where a reply goes, what `list --replied` includes, and what `settle` does. The report gives the commands run and what they printed, with made-up text.
- [ ] The section says what an agent needs to read the output: `atelier card` prints text unless given `--json`, where `lor card` printed JSON.
- [ ] Those checks ran against a throwaway Atelier Server started for this item (its own config file, port, data directory and token file, with `ATELIER_SERVER_URL` and `ATELIER_CARDS_TOKEN_FILE` pointing the CLI at it) and stopped and removed afterwards. Nothing was written to the installed server on its default port.
- [ ] Any other text in the repository that teaches an agent to write a card is changed the same way, and the report lists what was searched and what was found. Text that describes LoR's own card code stays as it is until lor-scul removes that code: `lor help`, the spec's CLI and API sections, the verify skill's API reference and `AGENTS.md`'s lines on the cards token.
- [ ] Nothing else changes: `lor card`, the card routes, their tests and `LOR_CARDS_READ_ONLY` are untouched.
- [ ] `pnpm typecheck` and `pnpm test` pass.

## Scope

- `skill/SKILL.md`, and other agent-facing instructions for writing a card if the search finds any.
- Out: `cli/lor.mjs`, `src/`, `tests/`, the Atelier repository and its installed server and config, and merging this item.
