#!/bin/bash
# Build the LoR Android app on the MacBook (ssh host `mac`), or on boat when the Mac does not answer.
# Usage: android/mac-build.sh <checkout-root> <out-dir> [gradle tasks...]
# The same interface, default tasks and outputs as boat-build.sh: assembleDebug testDebugUnitTest
# testReleaseUnitTest :homecore:allTests :homecore:wasmJsBrowserDistribution, and on success
# <out-dir> holds outputs/apk/debug/app-debug.apk, reports/tests, test-results, homecore/test-results,
# lab/ and build.log (task arguments and the checkout's name must not contain quotes or spaces).
# If `mac` does not answer SSH within 5 s (asleep, off the tailnet), it says so and runs
# boat-build.sh with the same arguments. A build that fails on the Mac fails here: it is not
# retried on boat. Builds on the Mac run one at a time, under a lock on /tmp/lor-build.lock.
# LOR_MAC_HOST names another ssh host with the same Homebrew JDK and Android SDK.
set -euo pipefail
[ $# -ge 2 ] || { sed -n 2,11p "$0"; exit 2; }
M=${LOR_MAC_HOST:-mac}
ROOT=$(cd "$1" && pwd); OUT=$2; shift 2
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=15 -o ServerAliveCountMax=8)
if ! "${SSH[@]}" "$M" true 2>/dev/null; then
  echo "mac-build: $M does not answer SSH; building on boat instead" >&2
  exec "$(dirname "$0")/boat-build.sh" "$ROOT" "$OUT" "$@"
fi
TASKS=${*:-assembleDebug testDebugUnitTest testReleaseUnitTest :homecore:allTests :homecore:wasmJsBrowserDistribution}
# A build directory per checkout path on the Mac; one directory of transfer files and logs per run.
NAME=$(basename "$ROOT")-$(echo "$ROOT" | sha1sum | cut -c1-8)
RUN=lor-run-$NAME-$$-$RANDOM
mkdir -p "$OUT"
rm -rf "$OUT/outputs" "$OUT/reports" "$OUT/test-results" "$OUT/homecore" "$OUT/lab" "$OUT/build.log"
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
(cd "$ROOT" && git ls-files -co --exclude-standard android | grep -v '^android/local.properties$' \
  | while IFS= read -r f; do if [ -e "$f" ]; then echo "$f"; fi; done | tar czf "$T/$RUN/src.tgz" -T -)
# What runs on the Mac (macOS bash 3.2, BSD tools). It runs twice: first to take the lock, then,
# as --locked, to build. macOS has no flock(1), so python3 holds an fcntl lock for as long as the
# build runs and the kernel drops it however the build ends. The build is python's child, not its
# replacement, so the Gradle daemon does not inherit the lock.
cat > "$T/$RUN/run.sh" <<'REMOTE'
set -uo pipefail
export PATH=/opt/homebrew/bin:$PATH COPYFILE_DISABLE=1
export JAVA_HOME=/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
if [ "$1" != --locked ]; then
  R=$(cd "$(dirname "$0")" && pwd)
  ps -o pgid= -p $$ | tr -d ' ' > "$R/pgid"
  exec python3 -c 'import fcntl, subprocess, sys
f = open("/tmp/lor-build.lock", "w")
fcntl.flock(f, fcntl.LOCK_EX)
sys.exit(subprocess.call(sys.argv[1:]))' bash "$0" --locked "$R" "$@"
fi
R=$2 NAME=$3; shift 3
D=~/w/$NAME/android; S=$R/stage
# Old sources are replaced (Gradle's caches and build dirs kept), and old outputs are deleted
# before the build.
mkdir -p "$D"
find "$D" -mindepth 1 -maxdepth 1 ! -name .gradle ! -name .kotlin ! -name build ! -name app ! -name homecore -exec rm -rf {} +
for m in app homecore; do [ -d "$D/$m" ] && find "$D/$m" -mindepth 1 -maxdepth 1 ! -name build -exec rm -rf {} +; done
rm -rf "$D/app/build/outputs/apk" "$D/app/build/reports/tests" "$D/app/build/test-results" \
  "$D/homecore/build/test-results" "$D/homecore/build/reports/tests" "$D/homecore/build/dist"
{ [ -x "$JAVA_HOME/bin/java" ] || echo "mac-build: no JDK at $JAVA_HOME"; [ -d "$ANDROID_HOME/platforms" ] || echo "mac-build: no Android SDK at $ANDROID_HOME"
  [ -x "$JAVA_HOME/bin/java" ] && [ -d "$ANDROID_HOME/platforms" ] &&
  tar xzf "$R/src.tgz" -C ~/w/"$NAME" && cd "$D" && echo "sdk.dir=$ANDROID_HOME" > local.properties &&
  ./gradlew --console=plain "$@"; } > "$R/build.log" 2>&1
rc=$?
A=$D/app/build; H=$D/homecore/build
mkdir -p "$S"
[ -f "$A/outputs/apk/debug/app-debug.apk" ] && mkdir -p "$S/outputs/apk/debug" && cp "$A/outputs/apk/debug/app-debug.apk" "$S/outputs/apk/debug/"
[ -d "$A/reports/tests" ] && mkdir -p "$S/reports" && cp -R "$A/reports/tests" "$S/reports/"
[ -d "$A/test-results" ] && cp -R "$A/test-results" "$S/"
[ -d "$H/test-results" ] && mkdir -p "$S/homecore" && cp -R "$H/test-results" "$S/homecore/"
if [ -d "$H/dist/wasmJs/productionExecutable" ]; then cp -R "$H/dist/wasmJs/productionExecutable" "$S/lab"
elif [ -d "$H/dist/wasmJs/developmentExecutable" ]; then cp -R "$H/dist/wasmJs/developmentExecutable" "$S/lab"; fi
[ -n "$(ls -A "$S")" ] && tar czf "$R/out.tgz" -C "$S" .
exit $rc
REMOTE
SENT=1
scp -rq -o BatchMode=yes -o ConnectTimeout=5 "$T/$RUN" "$M:" || { echo "mac-build: could not copy the sources to $M" >&2; exit 1; }
echo "mac-build: building on $M (waits for any build already running there)" >&2
EXIT=0
"${SSH[@]}" "$M" "bash ~/$RUN/run.sh $NAME $TASKS" </dev/null || EXIT=$?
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
