---
schema: atelier.item
schema_version: 3
id: lor-ofar
title: Check the draft key’s POST protection alongside all three Notebook file operations
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T19:33:51.681Z
---

## Goal

After lor-kmdc the old Notebook transport test fails while importing the
new no-input key handler. Restore the suite and prove the key can only
travel through the same protected POST contract as capture and verify.

## Ready for review

- [x] Exercise the real no-input key handler with a synthetic key provider.
      Assert the method, server middleware and private, no-store header.
- [x] Keep file input validation and the existing read and protected POST
      checks. Each handler must set its own cache header.
- [x] Run all pure tests and typecheck on the integrated branch.

## Scope

Repair the unit fixture and check each Notebook transport. The broader
review of other server functions remains in lor-v2bh. No live reads.

## Report

At ab2fcb12 the transport double only exposed a handler after a validator.
The no-input key endpoint failed at import, before any assertions ran.
The double now supports a direct handler. The test exercises that endpoint
with a fictional key provider and checks its POST, middleware and private
response header. Each file operation must set its own header. No real
key is read. The operator template now names the optional setting,
empty by default.

Both key and transport tests passed. All 425 pure tests, typecheck and
Atelier checks passed with jobs and the owner configuration disabled.
The separate browser fixture covers actual HTTP middleware enforcement.
