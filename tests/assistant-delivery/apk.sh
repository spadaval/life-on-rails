#!/usr/bin/env bash
# Export a disposable variant from committed, public Android files only.
# No editing a checkout, no Gradle changes in the product, no APK install.
set -euo pipefail
umask 077
kit=$(dirname "$(realpath -e "$0")")
cd "$(git rev-parse --show-toplevel)"
if [[ $# != 3 || ! $1 =~ ^(current|previous)$ || ! $3 =~ ^(prepare|build)$ ]]; then
  echo 'Usage: apk.sh current|previous COMMIT prepare|build' >&2
  exit 2
fi
revision=$(git rev-parse --verify --end-of-options "$2^{commit}")
dir=$(mktemp -d "${TMPDIR:-/tmp}/lor-inbox.XXXXXXXX")
src="$dir/source"
mkdir -m700 "$src"
echo "$revision in $dir"
git archive "$revision" -- android tests/note-capture/digest-vectors.json | tar xf - -C "$src"
(
  cd "$src"
  # The build host and the reviewer must hash paths in the same byte order.
  export LC_ALL=C
  [[ -z $(find . -type l -print -quit) && ! -e android/local.properties ]]
  find . -type f -print0 | sort -z | xargs -0 sha256sum >../original.sha256
  variant=android/app/src/noteRehearsal
  classes=$variant/java/com/spadaval/lor
  rm "$classes/quicksend/NoteRehearsalActivity.kt"
  mkdir -p "$classes/lor"
  cp "$kit/AndroidManifest.xml" "$variant/"
  cp "$kit/InboxTrial.kt" "$classes/lor/"
  suffix=inboxtrial
  if [[ $1 == previous ]]; then
    # Earlier AssistantActions had no start-over callback.
    suffix=inboxbefore
    sed -i 's/android:label="Fictional inbox"/android:label="Fictional inbox before"/' "$variant/AndroidManifest.xml"
    sed -i -e '/startOver = { writes.startOver() },/d' \
      -e 's/Text("Fictional inbox · delivery check".*/Text("Fictional inbox · previous version")/' "$classes/lor/InboxTrial.kt"
  fi
  gradle=android/app/build.gradle.kts
  [[ $(grep -Fc 'applicationIdSuffix = ".noterehearsal"' "$gradle") == 1 ]]
  sed -i "s/applicationIdSuffix = \"\\.noterehearsal\"/applicationIdSuffix = \".$suffix\"/" "$gradle"
  grep -Fq "applicationIdSuffix = \".$suffix\"" "$gradle"
  find . -type f -print0 | sort -z | xargs -0 sha256sum >../inputs.sha256
  # boat-build.sh enumerates the exported paths via git ls-files. Give it
  # an isolated index, including build inputs ignored by development tools.
  git init --quiet
  git add --force -- android tests/note-capture/digest-vectors.json
  git ls-files -z | tr '\0' '\n' | sort >../included
  cut -c69- ../inputs.sha256 | sort | cmp - ../included
  sha256sum --check --strict --quiet ../inputs.sha256
)
if [[ $3 == build ]]; then
  bash "$src/android/boat-build.sh" "$src" "$dir/out" :app:assembleDebug \
    :app:assembleNoteRehearsal :app:testDebugUnitTest :app:testReleaseUnitTest \
    :homecore:allTests :app:processReleaseMainManifest
  python3 -ISB "$kit/check-apk.py" "$dir/out" "$1"
fi
