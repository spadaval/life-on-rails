---
schema: atelier.item
schema_version: 3
id: lor-60nm
title: 'Live cutover (Phase 1): configure Cloudflare Tunnel/Access, LAN backup env, and Fold connectivity build'
status: open
mission: lor-5soc
labels:
- reset
- needs-human
priority: high
blocked_by:
- lor-j3py
- lor-8lf8
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.913105835Z
---

## Goal

Complete the Phase 1 human-gated connectivity cutover as soon as `lor-j3py` and `lor-8lf8` merge, so Sumeet's phone resumes live sync and LAN-only WhatsApp backups before Phases 2–3 run.

**What is left for Sumeet (2026-12-26):** the WhatsApp backup from the Fold. The tunnel, Access and the phone's sync are live, and LoR listens for the backup on the home network (port 3850), but its last WhatsApp import is from 2026-10-30. At home on Wi-Fi: open Settings, Connections in the LoR app, check that the backup address and token are filled in, and run a sync. Then an agent checks that `lor status` shows a new `whatsapp_import`.

## Done when

- [x] Cloudflare Tunnel routes the LoR hostname to `127.0.0.1:3851` with Cloudflare Access (Google SSO for web, Service Token for Android `/device/*` and `/ingest`).
- [x] `~/.config/life-on-rails/env` has `LOR_CF_ACCESS_TEAM`, `LOR_CF_ACCESS_AUD`, `LOR_CF_ACCESS_SERVICE_ID`, `LOR_LAN_BACKUP_BIND`, and `LOR_LAN_BACKUP_TOKEN` configured, and `lor-web` is rebuilt and restarted (`pnpm build && systemctl --user restart lor-web`).
- [ ] Sumeet installs the `lor-8lf8` build on his Fold, enters the Cloudflare Service Token + LAN backup URL/token on Settings, confirms phone sync and home-Wi-Fi WhatsApp backup work with his work VPN active, and optionally retires `tailscale serve` on `:3848`.

## Scope

In: Cloudflare Zero Trust dashboard/tunnel config, `~/.config/life-on-rails/env`, `lor-web` deploy, Phase 1 Fold connectivity install.
Out: Code changes (`lor-j3py`, `lor-8lf8`) and final unified Phase 3 Fold install (`lor-ancv`).
