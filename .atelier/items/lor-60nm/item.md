---
schema: atelier.item
schema_version: 3
id: lor-60nm
title: 'Live cutover: configure Cloudflare Tunnel/Access credentials and install on Sumeet''s Fold'
status: open
mission: lor-5soc
labels:
- reset
- needs-human
priority: high
blocked_by:
- lor-j3py
- lor-8lf8
- lor-0mxp
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.913105835Z
---

## Goal

Complete the human-gated live cutover for the Life on Rails reset: configure the Cloudflare Tunnel hostname, Cloudflare Access Google SSO app + Android Service Token, and LAN WhatsApp backup token in `~/.config/life-on-rails/env`, deploy `lor-web`, and install the unified Android build on Sumeet's Fold once approved.

## Done when

- [ ] Cloudflare Tunnel routes the LoR hostname to `127.0.0.1:3848` with Cloudflare Access (Google SSO for web, Service Token for Android `/device/*`).
- [ ] `~/.config/life-on-rails/env` has `LOR_CF_ACCESS_*` and `LOR_LAN_BACKUP_*` configured and `lor-web` is rebuilt and restarted.
- [ ] Sumeet approves and installs the unified Android build on his real Fold and confirms sync, left panel, and LAN-only WhatsApp backup work with his work VPN active.

## Scope

In: Cloudflare Zero Trust dashboard/tunnel config, `~/.config/life-on-rails/env`, live `lor-web` restart, real Fold APK install.
Out: Code changes (covered by `lor-j3py` through `lor-0mxp`).
