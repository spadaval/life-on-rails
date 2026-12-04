# Notes — Mission `lor-5soc`

## 2026-12-04 — Human ruling on Round 2–3 plan review split (Claude approved, Codex changes requested)

Sumeet ruled on the two remaining open findings:

1. **LAN WhatsApp backup transport & auth (`lor-j3py`, `lor-8lf8`):** Use HTTP + HMAC-SHA256 challenge-response on home Wi-Fi (`msgstore.db.crypt15` is already E2E encrypted by WhatsApp), and sign the `POST /device/whatsapp-backup` upload request with an HMAC header (`X-Lor-Backup-Ts` + `X-Lor-Backup-Sig = HMAC-SHA256(LOR_LAN_BACKUP_TOKEN, ts + ":" + contentLength)`) instead of sending the raw token in cleartext.
2. **Nightly project-level attribution (`lor-i6wd`):** Conditional on Sumeet's call in `lor-uxcl`. If declined, `lor-i6wd` still ships `skill/SKILL.md` writeback, Project Card milestone/next-step updates, read-only stale-fact audit, and ≤60-char brief/wall sync without enabling automatic nightly time attribution.
