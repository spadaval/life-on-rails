# Assistant

`/assistant` opens the inbox. `?tab=queue` opens work, and
`?view=needs_you` isolates questions. The navigation badge and `/status`
also read `/device/assistant` through `useAssistantData`.

Run `screen assistant <out-dir>` through verify-lor for inbox replies,
drafts, marking messages read, queue actions and phone layout. It creates
fictional work and an inbox message on the test server.

Run the ordering regression against a throwaway server with:

```
LOR_UI_BASE=http://127.0.0.1:3857 node scripts/ui-check.mjs assistant-ordering <out-dir>
```

Use the test server's environment and agent token. This flow also works on
Vite with `LOR_UI_BASE` naming its loopback port. It creates two fictional
questions without clearing other fixtures or starting a worker.

The flow holds two real focus GET replies, answers one question with one
POST, waits for Ready, then delivers the old snapshots. The accepted row
must stay ready, the other question must stay open, the navigation count
must stay current, and the stored history must contain one answer for the
worker. It also checks older failures after newer successes, older successes
after newer failures, Retry recovery, the unchanged 60-second poll and the
Status consumer. Its screenshots use the `assistant-ordering-` prefix.
The six HTTP 503 console messages are intentional failure fixtures.
