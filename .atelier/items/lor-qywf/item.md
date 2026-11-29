---
schema: atelier.item
schema_version: 3
id: lor-qywf
title: The spec names ~/.grok/skills as the global skills folder; it is ~/.agents/skills
status: open
mission: null
labels: []
priority: low
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-11-29T23:36:58.063916199Z
---

## Goal

An agent following the spec installs or finds the `lor` skill where the
harnesses actually load it. `docs/v2-product-engineering-spec.md:376` says the
skill is "symlinked into `~/.grok/skills/lor` (the global skills directory,
already linked into the other harnesses)". That was true in October. Since
2026-11-29 the hub is `~/.agents/skills`: `~/.agents/skills/lor` links to
this repo's `skill/`, and `~/.grok/skills/lor`, `~/.claude/skills/lor` and
`~/.codex/skills/lor` link to the hub.

## Done when

- [ ] The spec line names `~/.agents/skills/lor` as the link into `skill/`, and
  says the Grok, Claude and Codex skill folders link to `~/.agents/skills`.
- [ ] No other doc in the repo names `~/.grok/skills` as where skills live.

## Scope

Docs only. The symlinks on this host are already correct.
