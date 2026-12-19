---
schema: atelier.item
schema_version: 3
id: lor-kmdc
title: Recover a private Notebook draft and reconcile an uncertain save without overwriting
status: building
mission: lor-kq8r
labels: []
priority: medium
blocked_by:
- lor-f4wz
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A16d676cc-ff5e-464f-bd9a-170c6d560023
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:58:37.215Z
---

## Goal

Restore a failed Markdown draft after closing its tab. Keep the difference
between a device copy, a saved file and a Git copy visible without making
the writer choose a repository.

## Ready for review

- [ ] Exercise the form and server functions in an isolated browser using synthetic data at phone and desktop widths. Save once with and once without Git. Show the normalized .md name, Notebook destination and Git outcome without a host path. Keep untrusted content inert.
- [ ] After an online load, edit offline and close the tab after a completed checkpoint. Reconnect and reopen. Recover the exact name and body. No automatic create on typing, recovery or reconnect. Discard only deliberately or after confirming the matching revision.
- [ ] A lost response, a different existing file and two tabs cannot erase or overwrite a draft. Verify an uncertain attempt before submitting it again. On create conflict check an exact match before offering a rename. Reconcile without another create. Keep a conflicting draft editable under a new name.
- [ ] Exercise disabled recovery, denied storage, quota or write failure, key or folder change, malformed records and late completions. Retain usable input and older valid data. Make the limits clear. Check that no plaintext, key or file name enters persistent browser storage, URLs or diagnostics. Use a client-only CSRF-protected POST with private, no-store for key delivery. No key in GET or SSR. Import a non-extractable key. Never broadcast plaintext or keys. Test the lab boundary. Clear the secret in both disposable launchers and test the guard.
- [ ] Document opt-in, recovery, key rotation and device limits. Run focused tests and typecheck. Record UI evidence including the disabled path. Do not relax test-server guards to enable a fixture.

## Scope

Notebook files client, isolated draft support, operating guidance and
fixtures. No general offline shell, automatic replay, remote sync or wiki
schema change.
