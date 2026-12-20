#!/bin/bash
# Build the LoR Android app on the boat VM lor-android-build (set up by boat-setup.sh).
# Usage: android/boat-build.sh <checkout-root> <out-dir> [gradle tasks...]
# Default tasks: assembleDebug testDebugUnitTest, testReleaseUnitTest (the release build's own
# tests: it has no fixture entry), homecore's tests on both its targets (:homecore:allTests: Android
# host tests, and the wasm tests under Node) and the launcher lab's production bundle (task
# arguments and the checkout's name must not contain quotes or spaces; tasks must produce a debug
# APK, unit-test results or the lab, not a release).
# Syncs the checkout's android/ to the VM, builds there under a lock, and on success copies
# outputs/apk/debug/app-debug.apk, the unit-test reports (homecore's results under homecore/) and the
# lab (lab/, served as files: the production bundle when the run built it, else the development
# one) into <out-dir>. Fails, without
# resuming it, if the VM is stopped (`boat resume bx_fxc6p2bw`; it stops itself 30 min after use).
# It sets the VM's remaining lifetime to 30 min, which cuts any longer one set by hand.
# Explicit :app:assembleNoteRehearsal also exports outputs/apk/noteRehearsal/ and merged manifests.
# The common Note digest vectors are transferred with the Android sources.
set -euo pipefail
[ $# -ge 2 ] || { sed -n 3,14p "$0"; exit 2; }
B=${LOR_BOAT_VM:-bx_fxc6p2bw}
ROOT=$(cd "$1" && pwd); OUT=$2; shift 2
TASKS=${*:-assembleDebug testDebugUnitTest testReleaseUnitTest :homecore:allTests :homecore:wasmJsBrowserDistribution}
# A build directory per checkout path on the VM; transfer files and logs per run.
NAME=$(basename "$ROOT")-$(echo "$ROOT" | sha1sum | cut -c1-8)
RUN=$NAME-$$-$RANDOM
mkdir -p "$OUT"
rm -rf "$OUT/merged_manifests" "$OUT/outputs" "$OUT/reports" "$OUT/test-results" "$OUT/homecore" "$OUT/lab" "$OUT/build.log"
TGZ=$(mktemp --suffix=.tgz)
PID=
# On any exit: kill the remote job if it may still run, and remove this run's files on the VM.
cleanup() {
  rm -f "$TGZ"
  [ -n "$PID" ] || return 0
  [ "${DONE:-}" = 1 ] || boat exec "$B" --kill "$PID" >/dev/null 2>&1 || true
  boat exec "$B" -- "rm -rf ~/src-$RUN.tgz ~/build-$RUN.log ~/out-$RUN.tgz ~/stage-$RUN" >/dev/null 2>&1 || true
}
trap cleanup EXIT
(cd "$ROOT" && git ls-files -co --exclude-standard android tests/note-capture/digest-vectors.json | grep -v '^android/local.properties$' \
  | while IFS= read -r f; do if [ -e "$f" ]; then echo "$f"; fi; done | tar czf "$TGZ" -T -)
boat extend "$B" --ttl 1800 >/dev/null
boat scp "$TGZ" "$B:/home/user/src-$RUN.tgz" >/dev/null
# Everything that touches this checkout's files on the VM runs under the lock. Old sources are
# replaced (Gradle's caches and build dirs kept), and old outputs are deleted before the build.
INNER="source ~/lor-env.sh; D=~/w/$NAME/android; mkdir -p \$D;
  find \$D -mindepth 1 -maxdepth 1 ! -name .gradle ! -name .kotlin ! -name build ! -name app ! -name homecore -exec rm -rf {} +;
  for m in app homecore; do [ -d \$D/\$m ] && find \$D/\$m -mindepth 1 -maxdepth 1 ! -name build -exec rm -rf {} +; done;
  rm -rf \$D/app/build/intermediates/merged_manifests \$D/app/build/outputs/apk \$D/app/build/reports/tests \$D/app/build/test-results \$D/homecore/build/test-results \$D/homecore/build/reports/tests \$D/homecore/build/dist;
  { tar xzf ~/src-$RUN.tgz -C ~/w/$NAME && rm ~/src-$RUN.tgz && cd \$D && echo sdk.dir=\$ANDROID_HOME > local.properties &&
  ./gradlew --console=plain $TASKS; } > ~/build-$RUN.log 2>&1;
  rc=\$?; mkdir -p ~/stage-$RUN/homecore; cd \$D/app/build 2>/dev/null && cp -r --parents \$(ls -d outputs/apk/debug outputs/apk/noteRehearsal reports/tests test-results 2>/dev/null) ~/stage-$RUN/ 2>/dev/null;
  if [ -d \$D/app/build/intermediates/merged_manifests ]; then cp -r \$D/app/build/intermediates/merged_manifests ~/stage-$RUN/ || exit 1; fi;
  [ -d \$D/homecore/build/test-results ] && cp -r \$D/homecore/build/test-results ~/stage-$RUN/homecore/;
  if [ -d \$D/homecore/build/dist/wasmJs/productionExecutable ]; then cp -r \$D/homecore/build/dist/wasmJs/productionExecutable ~/stage-$RUN/lab;
  elif [ -d \$D/homecore/build/dist/wasmJs/developmentExecutable ]; then cp -r \$D/homecore/build/dist/wasmJs/developmentExecutable ~/stage-$RUN/lab; fi;
  rmdir ~/stage-$RUN/homecore 2>/dev/null; [ -n \"\$(ls -A ~/stage-$RUN)\" ] && tar czf ~/out-$RUN.tgz -C ~/stage-$RUN .; rm -rf ~/stage-$RUN; exit \$rc"
PID=$(boat exec "$B" --detach --json -- "flock /tmp/lor-build.lock bash -c '$INNER'" | python3 -c 'import json,sys; print(json.load(sys.stdin)["processId"])')
fails=0; EXIT=
for i in $(seq 1 240); do
  sleep 15
  # Keep the VM up while this build waits or runs.
  [ $((i % 40)) -eq 0 ] && boat extend "$B" --ttl 1800 >/dev/null 2>&1 || true
  ST=$(boat exec "$B" --status "$PID" --json 2>/dev/null) || ST=
  STATE=$(echo "$ST" | python3 -c 'import json,sys; d=json.load(sys.stdin); e=d.get("exitCode"); print("running" if d.get("running") else ("exit:%d" % e) if isinstance(e, int) else "")' 2>/dev/null) || STATE=
  if [ -z "$STATE" ]; then
    fails=$((fails + 1)); [ $fails -ge 8 ] && { echo "boat-build: lost the VM (is $B stopped?)" >&2; exit 1; }; continue
  fi
  fails=0
  [ "$STATE" = running ] && continue
  EXIT=${STATE#exit:}; break
done
[ -n "$EXIT" ] || { echo "boat-build: no result after an hour" >&2; exit 1; }
DONE=1
boat scp "$B:/home/user/build-$RUN.log" "$OUT/build.log" >/dev/null 2>&1 || true
if [ "$EXIT" != 0 ]; then
  echo "boat-build: build exited $EXIT" >&2
  [ -f "$OUT/build.log" ] && { grep -E '^e: |error:|FAILED|BUILD' "$OUT/build.log" | head -20 || tail -20 "$OUT/build.log"; } || true
  [ -f "$OUT/build.log" ] && echo "boat-build: full log in $OUT/build.log" >&2 || echo "boat-build: could not fetch the log" >&2
  exit 1
fi
grep -E 'BUILD SUCCESSFUL' "$OUT/build.log" || tail -1 "$OUT/build.log"
# Fetching can fail on this side too (a full disk or quota), so say why rather than guess.
if ! SCP=$(boat scp "$B:/home/user/out-$RUN.tgz" "$OUT/out.tgz" 2>&1); then
  rm -f "$OUT/out.tgz"
  if boat exec "$B" -- "test -s ~/out-$RUN.tgz" >/dev/null 2>&1; then
    echo "boat-build: could not copy the outputs into $OUT:" >&2; echo "$SCP" | grep -v '^.\[' | tail -3 >&2
  else
    echo "boat-build: the build produced no APK, test results or lab to fetch" >&2
  fi
  exit 1
fi
tar xzf "$OUT/out.tgz" -C "$OUT" && rm "$OUT/out.tgz"
