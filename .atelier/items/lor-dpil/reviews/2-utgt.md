---
schema: atelier.review
schema_version: 3
round: 2
commit: 7e808dd5b1e03dbc948f35a89290e62218c68fc6
reviewers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3A5fabb1b9-b36b-448a-a149-53dc687435d0
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-10T07:59:12.409803590Z
---

## Summary

Reviewed the submitted shell changes and ran bash -n successfully. Isolated local checks exercised the remote preparation and staging blocks and the argument decoder. No Mac build was run in this round.

## Finding 1: Critical: A failed APK copy can produce a successful build with an empty APK directory
Recommendation: fix now
Was: 1-n4n9.1
Response: fixed in 114ea3a7b2f7d49bd7bbaaafe8f1b0c61cfb2383
Now: kept
The staging block now exits with the failing APK copy status (42 in the test). Preparation still masks errors. The brace group at android/mac-build.sh lines 83–90 is the left operand of ||, which disables errexit inside it. With a missing source archive and a stub Gradle wrapper present, the exact block ran Gradle and returned zero. A partial extraction can therefore build incomplete sources. Remove the status-catching OR from the group so preparation stops on its first error.

## Finding 2: Important: The Mac shell interprets checkout names and Gradle arguments as commands
Recommendation: fix now
Was: 1-n4n9.2
Response: fixed in 114ea3a7b2f7d49bd7bbaaafe8f1b0c61cfb2383
Now: kept
The checkout identifier uses only shell-safe characters, and the SSH command no longer contains Gradle arguments. The decoder at android/mac-build.sh line 64 still drops empty arguments and requires valid UTF-8. A test with three arguments (help, an empty string, and a property containing a space) yielded two. Remove only the final NUL delimiter and preserve the bytes of every argument when constructing the subprocess argument vector.
