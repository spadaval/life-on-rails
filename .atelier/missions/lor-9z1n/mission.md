---
schema: atelier.mission
schema_version: 3
id: lor-9z1n
title: Keep the assistant inbox and queued jobs intact when its workspace moves
status: done
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-19T17:30:07.329Z
---

## Why

On 19 December 2026 the owner asked to start assistant sessions in a
different workspace. Four runners pick a fixed directory, the server has
its own setting and inbox replies target an existing thread. Changing
only one launch path could split the assistant across two workspaces.

## Outcome

An operator can rehearse switching and restoring the launch directory
with one setting. Each new assistant session knows to consult the current
agent page. Ordinary sessions in the same directory remain independent.
The existing inbox, reservation checks and delivery acknowledgements
survive the rehearsal. The default stays where it is.

## Success criteria

- Run the real brief, nightly, queued work and headless mail scripts with
  synthetic inputs and recording substitutes for external commands.
  Test the default, a configured directory and restoration. Verify the
  selected role, one launch per accepted job, no launch on a refused reservation and
  no secret from unrelated configuration in the recorded environment.
- Exercise a busy inbox thread, a refused reservation, mail and a restart
  with outbound delivery disabled. Check stable routing, acknowledgements
  and no replay of completed work after restoration. Distinguish a fully
  recorded delivery from a crash before acknowledgement.
- Run focused Vitest and isolated database tests, plus `pnpm typecheck`.
  Document the readers, writers, drain and rollback checks. This does
  not prove exactly-once external effects across an ambiguous crash or
  change a running service.

## Scope

Extend the existing runner and channel fixtures first. Deliver one opt-in
workspace selection for the four jobs and the server launch helper, with
explicit role instructions at launch. Keep the existing channel thread
separate. Account for consumers of the agent page and job outputs.
Separate work owns partially handled mail (lor-doyc), inbox replay after
acceptance (lor-wny6), migrating page storage and a live switch.

## Authority

Use an isolated checkout, temporary homes, fictional requests and a test
database. The owner retains product decisions, access changes, credentials,
spend, deletion and any switch of live services, routing or writers. Do not
contact a provider, send messages, install units, edit the live agent page
or retire the previous workspace.

## Result

At d35f3376, all four jobs and the server launch helper accepted the
same directory from the env file. A process override won. Clearing the
setting restored the previous directory. Each launch selected the
assistant role and kept the current agent page, work claim and inbox.

Independent acceptance repeated 35 runner and channel checks and 30
PostgreSQL checks with synthetic data and outbound delivery off. Seven
test handoffs kept one busy inbox address. One accepted work item and
one mail batch ran in the destination. Completed work and acknowledged
mail did not run again after restart or restoration. Empty and refused
reservations launched nothing. A stale worker could not begin. Typecheck,
runner syntax and repository checks passed. See [the rehearsal](../../../tests/db/assistantWorkspace.test.ts)
and [operator steps](../../../docs/assistant-workspace.md).

A crash before a receipt can still duplicate an external handoff
(lor-wny6), and a partial mail effect can precede acknowledgement
(lor-doyc). In-app replies have no retry ID. This verified the opt-in
launcher and rollback. It did not switch live services or replace any
instructions.

## Plan responses

- 1-lc7c.1: fixed in 8e8cff8627bfc84af19a67d86f5d5ee713edad0c
- 1-lc7c.2: fixed in 8e8cff8627bfc84af19a67d86f5d5ee713edad0c
- 1-ycg3.1: fixed in eecf615615003aeca06655331b60102b460489e0
- 1-ycg3.2: fixed in eecf615615003aeca06655331b60102b460489e0
- 1-ycg3.3: fixed in eecf615615003aeca06655331b60102b460489e0

## Authorization

- Go-ahead from human for the plan at c390605969d8f8dc3217f999b15707cb75466408, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-19T17:42:22.583Z: just implement the thing.
