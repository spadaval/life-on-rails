---
schema: atelier.review
schema_version: 3
round: 1
commit: 18ca01a518936dc84fe7d7aac73f58fdb294ead2
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A7c7ec841-cb6d-428b-9a26-9cf8489486ac
model: null
verdict: changes
created_at: 2026-12-19T17:33:59.170Z
---

## Summary

The mission is the right size and worth doing. One opt-in launch directory, rehearsal without a live switch, and a separate crash-delivery item keep the owner's request inside Authority. Two acceptance gaps would let the item pass while the operator path and the split the Why names stay unproven.

- **Complexity: medium.** A shared directory resolver has to serve four systemd scripts and the unused server helper, without a new store or transport.
- **Value: high.** The four timers currently ignore the server's setting, so a workspace change on only one path splits the assistant.
- **Risk of merging the delivered changes: medium.** Wrong directory, leaked env, or a consumed ticket shows in logs and reverts with the scripts; the default stays put and live services are out of scope.

I reviewed commit 18ca01a518936dc84fe7d7aac73f58fdb294ead2: `mission.md`, `decisions.md`, and lor-ll5s. I checked the four runner scripts, `t3StartThread` / `t3Handoff`, `LOR_ASSISTANT_DIR` in `src/server/env.ts`, the systemd units, `.env.example`, `tests/runner.test.ts`, channel tests, the agent page, and the spec's agent-run table. I did not run tests or typecheck: this commit is planning documents. I did not read `.atelier/missions/lor-9z1n/reviews/1-ycg3.md` before this verdict.

## Finding 1: Important: Prove the env-file setting the timers actually see
Recommendation: fix now

The Outcome is rehearsal "with one setting" ([.atelier/missions/lor-9z1n/mission.md](.atelier/missions/lor-9z1n/mission.md) lines 24–25). Decisions already say that setting lives in the server env file, that the four timers do not load it, and that the scripts must read only that key as data ([.atelier/missions/lor-9z1n/decisions.md](.atelier/missions/lor-9z1n/decisions.md) lines 5–8). Success criteria and lor-ll5s only say "a configured directory" and "a restored default" ([.atelier/missions/lor-9z1n/mission.md](.atelier/missions/lor-9z1n/mission.md) lines 32–34, [.atelier/items/lor-ll5s/item.md](.atelier/items/lor-ll5s/item.md) line 26).

The operator case is editing `~/.config/life-on-rails/env`. `lor-web.service` loads that file; `assistant-*.service` only set PATH and then run the scripts ([scripts/systemd/lor-web.service](scripts/systemd/lor-web.service) line 10, [scripts/systemd/assistant-work.service](scripts/systemd/assistant-work.service) lines 6–7). Today's runner fixture never opens that file: it sets `HOME` and relies on `cd "$HOME/google/assistant"` ([tests/runner.test.ts](tests/runner.test.ts) lines 16–48, [runner/brief.sh](runner/brief.sh) line 7). The smallest extension of that fixture is `LOR_ASSISTANT_DIR` in the process environment. That path is not what the timers provide, so the tests can go green while the one setting in the env file still does nothing.

Require a fixture where `LOR_ASSISTANT_DIR` is absent from the process environment and present only in the configured env file, including a path with spaces, and a restore that removes it from the file so the default directory returns. Drive all four scripts and `t3StartThread` through that fixture. Keep a separate case where a process override wins over the file. Unrelated keys in the file must not appear in the recorded child environment.

## Finding 2: Important: Prove inbox routing and new launches together
Recommendation: fix now

The Why is that changing only one launch path splits the assistant across two workspaces ([.atelier/missions/lor-9z1n/mission.md](.atelier/missions/lor-9z1n/mission.md) lines 17–20). The Goal is one launch directory for every assistant job while replies stay on `LOR_CHANNEL_THREAD` ([.atelier/items/lor-ll5s/item.md](.atelier/items/lor-ll5s/item.md) lines 20–22). Success criterion 1 covers configured-directory launches. Success criterion 2 covers a busy inbox, mail, refusal and restart, and never says the launch directory is the configured one at the same time ([.atelier/missions/lor-9z1n/mission.md](.atelier/missions/lor-9z1n/mission.md) lines 32–40).

The normal rehearsal is both settings live: `LOR_ASSISTANT_DIR` points at the temp workspace and inbox replies still use `t3 thread send` on `LOR_CHANNEL_THREAD` ([src/server/channel/channel.ts](src/server/channel/channel.ts) lines 41–50, 53–66). Separate suites can pass while a busy inbox starts a new thread in the configured directory, or while launches keep using `$HOME/google/assistant` during the channel checks.

Add one no-delivery case that sets the configured directory, occupies the inbox thread, and then runs a new-session job (or `t3StartThread`). Check that the inbox handoff still targets `LOR_CHANNEL_THREAD`, that no second thread is started for that message, and that the new job's recorded working directory or start path is the configured workspace.

## Finding 3: Useful: Say what "role without opening the folder" actually checks
Recommendation: defer

lor-ll5s requires "No other session acquires a role by opening the directory" ([.atelier/items/lor-ll5s/item.md](.atelier/items/lor-ll5s/item.md) line 27). Recording substitutes for `t3` and `codex` never open a T3 project. A destination that is already a software checkout still loads its own `AGENTS.md` (this repo's included); the launch prompt cannot prove those files are inert.

Replace that line with checks the harness can make: launchers do not write role files into the destination, the recorded prompt names the agent page, and a destination without project agent files still launches. In the operating guidance, say that pointing the setting at an existing T3 or Codex project still applies that project's instructions, and that a live switch of the inbox thread remains a separate owner decision.
