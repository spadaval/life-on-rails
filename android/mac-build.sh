#!/bin/bash
# Build the LoR Android app on the MacBook (ssh host `mac`), or on boat when the Mac does not answer.
# Usage: android/mac-build.sh <checkout-root> <out-dir> [gradle tasks...]
# The same interface, default tasks and outputs as boat-build.sh: assembleDebug testDebugUnitTest
# testReleaseUnitTest :homecore:allTests :homecore:wasmJsBrowserDistribution, and on success
# <out-dir> holds outputs/apk/debug/app-debug.apk, reports/tests, test-results, homecore/test-results,
# lab/ and build.log.
# If `mac` does not answer SSH within 5 s (asleep, off the tailnet), it says so and runs
# boat-build.sh with the same arguments. A build that fails on the Mac fails here: it is not
# retried on boat. Builds on the Mac run one at a time, under a lock on /tmp/lor-build.lock.
# LOR_MAC_HOST names another ssh host with the same Homebrew JDK and Android SDK.
# Explicit :app:assembleNoteRehearsal also exports outputs/apk/noteRehearsal/ and merged manifests.
# The common Note digest vectors are transferred with the Android sources.
set -euo pipefail
[ $# -ge 2 ] || { sed -n 2,11p "$0"; exit 2; }
M=${LOR_MAC_HOST:-mac}
ROOT=$(cd "$1" && pwd); OUT=$2; shift 2
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=15 -o ServerAliveCountMax=8)
if ! "${SSH[@]}" "$M" true 2>/dev/null; then
  echo "mac-build: $M does not answer SSH; building on boat instead" >&2
  exec "$(dirname "$0")/boat-build.sh" "$ROOT" "$OUT" "$@"
fi
if [ $# -gt 0 ]; then
  TASKS=("$@")
else
  TASKS=(assembleDebug testDebugUnitTest testReleaseUnitTest :homecore:allTests :homecore:wasmJsBrowserDistribution)
fi
# Shell-safe directory identifier per checkout path on the Mac; one transfer dir per run.
SAFE=$(basename "$ROOT" | tr -cd 'A-Za-z0-9._-' | cut -c1-32)
NAME=${SAFE:-repo}-$(printf '%s' "$ROOT" | sha1sum | cut -c1-8)
RUN=lor-run-$NAME-$$-$RANDOM
mkdir -p "$OUT"
rm -rf "$OUT/merged_manifests" "$OUT/outputs" "$OUT/reports" "$OUT/test-results" "$OUT/homecore" "$OUT/lab" "$OUT/build.log"
T=$(mktemp -d)
SENT=
# On any exit: stop the remote job if it may still run, and remove this run's files on the Mac.
cleanup() {
  rm -rf "$T"
  [ -n "$SENT" ] || return 0
  "${SSH[@]}" "$M" "[ -f ~/$RUN/pgid ] && kill -- -\$(cat ~/$RUN/pgid) 2>/dev/null; rm -rf ~/$RUN" >/dev/null 2>&1 || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
mkdir "$T/$RUN"
# Preserve exact task argument boundaries without remote shell interpolation.
printf '%s\0' "${TASKS[@]}" > "$T/$RUN/tasks.nul"
(cd "$ROOT" && git ls-files -co --exclude-standard android tests/note-capture/digest-vectors.json | grep -v '^android/local.properties$' \
  | while IFS= read -r f; do if [ -e "$f" ]; then echo "$f"; fi; done | tar czf "$T/$RUN/src.tgz" -T -)
# What runs on the Mac (macOS bash 3.2, BSD tools). It runs twice: first to take the lock, then,
# as --locked, to build. macOS has no flock(1), so python3 holds an fcntl lock for as long as the
# build runs and the kernel drops it however the build ends. The build is python's child, not its
# replacement, so the Gradle daemon does not inherit the lock.
cat > "$T/$RUN/run.sh" <<'REMOTE'
set -euo pipefail
export PATH=/opt/homebrew/bin:$PATH COPYFILE_DISABLE=1
export JAVA_HOME=/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
if [ "${1:-}" != --locked ]; then
  R=$(cd "$(dirname "$0")" && pwd)
  NAME=$1
  ps -o pgid= -p $$ | tr -d ' ' > "$R/pgid"
  exec python3 -c 'import fcntl, os, subprocess, sys
r, script, name = sys.argv[1], sys.argv[2], sys.argv[3]
raw = open(os.path.join(r, "tasks.nul"), "rb").read()
tasks = [os.fsdecode(t) for t in (raw[:-1].split(b"\0") if raw.endswith(b"\0") else raw.split(b"\0"))]
f = open("/tmp/lor-build.lock", "w")
fcntl.flock(f, fcntl.LOCK_EX)
sys.exit(subprocess.call(["bash", script, "--locked", r, name] + tasks))' "$R" "$0" "$NAME"
fi
R=$2 NAME=$3; shift 3
D=~/w/$NAME/android; S=$R/stage
# Old sources are replaced (Gradle's caches and build dirs kept), and old outputs are deleted
# before the build. Any prep failure propagates immediately.
mkdir -p "$D"
find "$D" -mindepth 1 -maxdepth 1 ! -name .gradle ! -name .kotlin ! -name build ! -name app ! -name homecore -exec rm -rf {} +
for m in app homecore; do
  if [ -d "$D/$m" ]; then
    find "$D/$m" -mindepth 1 -maxdepth 1 ! -name build -exec rm -rf {} +
  fi
done
rm -rf "$D/app/build/intermediates/merged_manifests" "$D/app/build/outputs/apk" "$D/app/build/reports/tests" "$D/app/build/test-results" \
  "$D/homecore/build/test-results" "$D/homecore/build/reports/tests" "$D/homecore/build/dist"
set +e
(
  set -euo pipefail
  [ -x "$JAVA_HOME/bin/java" ] || { echo "mac-build: no JDK at $JAVA_HOME"; exit 1; }
  [ -d "$ANDROID_HOME/platforms" ] || { echo "mac-build: no Android SDK at $ANDROID_HOME"; exit 1; }
  tar xzf "$R/src.tgz" -C ~/w/"$NAME"
  cd "$D"
  echo "sdk.dir=$ANDROID_HOME" > local.properties
  ./gradlew --console=plain "$@"
) > "$R/build.log" 2>&1
rc=$?
set -e
if [ "$rc" != 0 ]; then
  exit "$rc"
fi
# Optional outputs are skipped only when absent; any copy or archive failure propagates.
A=$D/app/build; H=$D/homecore/build
mkdir -p "$S"
for variant in debug noteRehearsal; do
  if [ -d "$A/outputs/apk/$variant" ]; then
    mkdir -p "$S/outputs/apk/$variant"
    cp -R "$A/outputs/apk/$variant/." "$S/outputs/apk/$variant/"
  fi
done
if [ -d "$A/intermediates/merged_manifests" ]; then
  cp -R "$A/intermediates/merged_manifests" "$S/"
fi
if [ -d "$A/reports/tests" ]; then
  mkdir -p "$S/reports"
  cp -R "$A/reports/tests" "$S/reports/"
fi
if [ -d "$A/test-results" ]; then
  cp -R "$A/test-results" "$S/"
fi
if [ -d "$H/test-results" ]; then
  mkdir -p "$S/homecore"
  cp -R "$H/test-results" "$S/homecore/"
fi
if [ -d "$H/dist/wasmJs/productionExecutable" ]; then
  cp -R "$H/dist/wasmJs/productionExecutable" "$S/lab"
elif [ -d "$H/dist/wasmJs/developmentExecutable" ]; then
  cp -R "$H/dist/wasmJs/developmentExecutable" "$S/lab"
fi
if [ -n "$(ls -A "$S")" ]; then
  tar czf "$R/out.tgz" -C "$S" .
fi
REMOTE
SENT=1
scp -rq -o BatchMode=yes -o ConnectTimeout=5 "$T/$RUN" "$M:" || { echo "mac-build: could not copy the sources to $M" >&2; exit 1; }
echo "mac-build: building on $M (waits for any build already running there)" >&2
EXIT=0
"${SSH[@]}" "$M" "bash ~/$RUN/run.sh $NAME" </dev/null || EXIT=$?
scp -q -o BatchMode=yes -o ConnectTimeout=5 "$M:$RUN/build.log" "$OUT/build.log" 2>/dev/null || true
if [ "$EXIT" != 0 ]; then
  if [ "$EXIT" = 255 ]; then echo "mac-build: lost the connection to $M during the build" >&2
  else echo "mac-build: build exited $EXIT" >&2; fi
  [ -f "$OUT/build.log" ] && { grep -E '^e: |error:|FAILED|BUILD|^mac-build:' "$OUT/build.log" | head -20 || tail -20 "$OUT/build.log"; } || true
  [ -f "$OUT/build.log" ] && echo "mac-build: full log in $OUT/build.log" >&2 || echo "mac-build: could not fetch the log" >&2
  exit 1
fi
grep -E 'BUILD SUCCESSFUL' "$OUT/build.log" || tail -1 "$OUT/build.log"
# Fetching can fail on this side too (a full disk or quota), so say why rather than guess.
if ! SCP=$(scp -q -o BatchMode=yes -o ConnectTimeout=5 "$M:$RUN/out.tgz" "$OUT/out.tgz" 2>&1); then
  rm -f "$OUT/out.tgz"
  if "${SSH[@]}" "$M" "test -s ~/$RUN/out.tgz" >/dev/null 2>&1; then
    echo "mac-build: could not copy the outputs into $OUT:" >&2; echo "$SCP" | tail -3 >&2
  else
    echo "mac-build: the build produced no APK, test results or lab to fetch" >&2
  fi
  exit 1
fi
tar xzf "$OUT/out.tgz" -C "$OUT" && rm "$OUT/out.tgz"
