---
schema: atelier.item
schema_version: 3
id: lor-4h34
title: My Day keeps task actions available when the agent has ten tasks
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T07:03:14.253985558Z
---

## Goal

Keep Give to the agent available for owner tasks when the agent queue reaches its ten-row display limit.

## Done when

- [ ] With ten or more delegated tasks, long-pressing an owner task still offers Give to the agent.
- [ ] A task taken back returns to My Day immediately and stays after refresh. The Agent page points to the remaining work beyond ten.

## Scope

Check TaskRow and myDayTasks in LorPanelView.kt and pending writes in LorWrites.kt. The server now reports assignment on each row. Verify on the emulator with a full queue.
