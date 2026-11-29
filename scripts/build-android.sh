#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${sdk:?Set ANDROID_HOME or ANDROID_SDK_ROOT to an installed Android SDK.}"
tools="$sdk/build-tools/36.0.0"
platform="$sdk/platforms/android-35/android.jar"
javac="${ZUKIBOX_JAVAC:-javac}"
version_code="${ZUKIBOX_VERSION_CODE:-1}"
version_name="1.0.$version_code"

case "${1:-tv}" in
  tv)
    manifest=android/AndroidManifest.xml
    apk_name=ZukiBox
    ;;
  mobile)
    manifest=android/AndroidManifest.mobile.xml
    apk_name=ZukiBox-Mobile
    ;;
  *)
    echo "Usage: bash scripts/build-android.sh [tv|mobile]" >&2
    exit 1
    ;;
esac

if [[ ! "$version_code" =~ ^[1-9][0-9]{0,8}$ ]]; then
  echo "ZUKIBOX_VERSION_CODE must be a positive decimal Android version code." >&2
  exit 1
fi
test -f "$platform"
mkdir -p build/android
intermediate="$(mktemp -d)"
trap 'rm -rf -- "$intermediate"' EXIT
mkdir -p "$intermediate/classes" "$intermediate/dex"

"$tools/aapt2" compile --dir android/res -o "$intermediate/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest "$manifest" \
  --min-sdk-version 24 --target-sdk-version 35 \
  --version-code "$version_code" --version-name "$version_name" \
  -A web -o "$intermediate/app.apk" "$intermediate/resources.zip"

mapfile -d '' -t sources < <(find android/java -type f -name '*.java' -print0)
"$javac" -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform" \
  -d "$intermediate/classes" "${sources[@]}"
mapfile -d '' -t classes < <(find "$intermediate/classes" -type f -name '*.class' -print0)
"$tools/d8" --release --min-api 24 --lib "$platform" --output "$intermediate/dex" "${classes[@]}"
zip -j -q "$intermediate/app.apk" "$intermediate/dex/classes.dex"
"$tools/zipalign" -f 4 "$intermediate/app.apk" "build/android/$apk_name-unsigned.apk"
