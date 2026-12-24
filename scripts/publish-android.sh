#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${sdk:?Set ANDROID_HOME or ANDROID_SDK_ROOT.}"
: "${GITHUB_REPOSITORY:?Set the GitHub repository.}"
: "${GITHUB_SHA:?Set the release commit.}"
: "${GITHUB_RUN_NUMBER:?Set the release number.}"
apksigner="$sdk/build-tools/36.0.0/apksigner"
vault_tag="zukibox-private-signing-vault-v1"
vault_file="ZukiBox-private-signing-vault-v1.tar.gz"
version="1.0.$GITHUB_RUN_NUMBER"
tag="android-v$version"
tv_asset="Zukibox-TV-$version.apk"
mobile_asset="ZukiBox-Mobile($version).apk"
browser_asset="ZukiBox-Browser-$version.html"
windows_asset="ZukiBox-Windows-x64-$version.exe"
workspace="$(mktemp -d)"
trap 'rm -rf -- "$workspace"' EXIT
key="$workspace/keystore"
alias="zukibox"

fail() { echo "::error::$*" >&2; exit 1; }

has_asset() {
  jq -e --arg file "$1" 'any(.assets[]; (.name == $file or .label == $file) and .size > 0)' >/dev/null
}

upload_missing_assets() {
  local release="$1"
  shift
  local asset
  for asset in "${release_assets[@]}"; do
    if ! has_asset "${asset##*#}" <<< "$release"; then
      gh release upload "$tag" "$asset" "$@"
    fi
  done
}

# Use versioned filenames for the actual downloads as well as their labels.
for file in build/browser/ZukiBox.html build/windows/ZukiBox.exe; do
  [[ -s "$file" ]] || fail "Missing release file $file."
done
cp build/browser/ZukiBox.html "$workspace/$browser_asset"
cp build/windows/ZukiBox.exe "$workspace/$windows_asset"

releases="$(gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/releases?per_page=100")"
vault="$(jq -c --arg tag "$vault_tag" '.[][] | select(.tag_name == $tag)' <<< "$releases")"
published="$(jq -c '[.[][] | select(.draft == false and
  (.tag_name | startswith("android-v1.0.") or startswith("android-mobile-v1.0.")))]' <<< "$releases")"
new_vault=false

if [[ -n "$vault" ]]; then
  [[ "$(jq -r '.draft' <<< "$vault")" == true ]] || fail "The signing vault must be a private draft."
fi

if [[ -n "$vault" ]] && jq -e --arg file "$vault_file" 'any(.assets[]; .name == $file)' <<< "$vault" >/dev/null; then
  gh release download "$vault_tag" --pattern "$vault_file" --dir "$workspace"
  for file in keystore store-password key-alias key-password; do
    tar -xOzf "$workspace/$vault_file" "$file" > "$workspace/$file"
    test -s "$workspace/$file" || fail "The signing vault is incomplete."
  done
  store_password="$(cat "$workspace/store-password")"
  alias="$(cat "$workspace/key-alias")"
  key_password="$(cat "$workspace/key-password")"
else
  [[ "$(jq 'length' <<< "$published")" == 0 ]] || fail "The signing vault is missing. Restore the original key backup before publishing."
  if [[ -n "$vault" ]]; then
    jq -e '(.assets | length) == 0' <<< "$vault" >/dev/null || fail "The signing vault has an unexpected asset."
  fi
  new_vault=true
  if [[ -n "${ANDROID_KEYSTORE_BASE64:-}${ANDROID_KEYSTORE_PASSWORD:-}${ANDROID_KEY_ALIAS:-}${ANDROID_KEY_PASSWORD:-}" ]]; then
    [[ -n "${ANDROID_KEYSTORE_BASE64:-}" && -n "${ANDROID_KEYSTORE_PASSWORD:-}" && -n "${ANDROID_KEY_ALIAS:-}" && -n "${ANDROID_KEY_PASSWORD:-}" ]] ||
      fail "Configure all four Android signing secrets together."
    printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$key"
    store_password="$ANDROID_KEYSTORE_PASSWORD"
    key_password="$ANDROID_KEY_PASSWORD"
    alias="$ANDROID_KEY_ALIAS"
  else
    store_password="$(openssl rand -hex 32)"
    key_password="$store_password"
    printf '::add-mask::%s\n' "$store_password"
    ZUKIBOX_STORE_PASSWORD="$store_password" keytool -genkeypair -storetype PKCS12 \
      -keystore "$key" -alias "$alias" -storepass:env ZUKIBOX_STORE_PASSWORD \
      -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=ZukiBox' -noprompt
  fi
  printf '%s\n' "$store_password" > "$workspace/store-password"
  printf '%s\n' "$alias" > "$workspace/key-alias"
  printf '%s\n' "$key_password" > "$workspace/key-password"
fi

printf '::add-mask::%s\n' "$store_password" "$key_password"
export ZUKIBOX_STORE_PASSWORD="$store_password"
export ZUKIBOX_KEY_PASSWORD="$key_password"
expected="$(keytool -exportcert -keystore "$key" -alias "$alias" -storepass:env ZUKIBOX_STORE_PASSWORD |
  sha256sum | cut -d' ' -f1)"
[[ "$expected" =~ ^[a-f0-9]{64}$ ]] || fail "Could not identify the permanent APK certificate."

# Every public ZukiBox release must attest to the same signer.
jq -e --arg cert "$expected" 'all(.[]; (.body // "") | split("\n") | index("Signer SHA-256: " + $cert) != null)' \
  <<< "$published" >/dev/null || fail "The signing certificate differs from an existing ZukiBox release."

apks=("build/android/$tv_asset" "build/android/$mobile_asset")
unsigned=("build/android/ZukiBox-unsigned.apk" "build/android/ZukiBox-Mobile-unsigned.apk")
release_assets=("$workspace/$browser_asset#$browser_asset" "$workspace/$windows_asset#$windows_asset")
for i in "${!apks[@]}"; do
  apk="${apks[$i]}"
  "$apksigner" sign --ks "$key" --ks-key-alias "$alias" \
    --ks-pass env:ZUKIBOX_STORE_PASSWORD --key-pass env:ZUKIBOX_KEY_PASSWORD \
    --out "$apk" "${unsigned[$i]}"
  actual="$("$apksigner" verify --print-certs "$apk" | awk '/Signer #1 certificate SHA-256 digest:/ { print $NF }')"
  [[ "$actual" == "$expected" ]] || fail "APK signature verification failed for ${apk##*/}."
  "$sdk/build-tools/36.0.0/zipalign" -c 4 "$apk"
  release_assets+=("$apk#${apk##*/}")
done

if [[ "$new_vault" == true ]]; then
  tar -czf "$workspace/$vault_file" -C "$workspace" keystore store-password key-alias key-password
  if [[ -z "$vault" ]]; then
    gh release create "$vault_tag" "$workspace/$vault_file" --draft \
      --title 'PRIVATE ZukiBox signing vault' \
      --notes 'Contains the permanent signing key. Keep this draft private and retain it for ZukiBox updates.'
  else
    gh release upload "$vault_tag" "$workspace/$vault_file"
  fi
  draft="$(gh release view "$vault_tag" --json isDraft,assets)"
  jq -e --arg file "$vault_file" '.isDraft and any(.assets[]; .name == $file)' <<< "$draft" >/dev/null ||
    fail "The private signing backup could not be verified."
fi

existing="$(jq -c --arg tag "$tag" '.[] | select(.tag_name == $tag)' <<< "$published")"
if [[ -n "$existing" ]]; then
  jq -e --arg sha "$GITHUB_SHA" '(.body // "") | split("\n") | index("Commit: " + $sha) != null' <<< "$existing" >/dev/null ||
    fail "The release tag already points to a different commit."
  upload_missing_assets "$existing"
else
  printf '%s\n' \
    "- **Android TV and Google TV** Download $tv_asset." \
    "- **Android phones** Download $mobile_asset for portrait." \
    "- **Windows x64** Run $windows_asset. Includes .NET and WebView2. This build is self-signed, so Windows may warn about the publisher." \
    "  Verify the GitHub build with \`gh attestation verify $windows_asset --repo $GITHUB_REPOSITORY\`." \
    "- **Browser** Download $browser_asset and open it in a modern desktop browser." \
    '' 'Windows and browser builds use the web player. Android-only sources are unavailable. Streaming requires internet access.' \
    '' "Commit: $GITHUB_SHA" "Signer SHA-256: $expected" > "$workspace/release-notes.md"

  latest="--latest=false"
  main_head="$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)"
  if [[ "$main_head" == "$GITHUB_SHA" ]]; then latest="--latest"; fi

  # Retry the same draft if an earlier asset upload failed.
  existing_draft="$(jq -c --arg tag "$tag" '.[][] | select(.tag_name == $tag and .draft == true)' <<< "$releases")"
  if [[ -n "$existing_draft" ]]; then
    jq -e --arg sha "$GITHUB_SHA" '(.body // "") | split("\n") | index("Commit: " + $sha) != null' <<< "$existing_draft" >/dev/null ||
      fail "The existing release draft belongs to a different commit."
    upload_missing_assets "$existing_draft" --clobber
    gh release edit "$tag" --draft=false "$latest" --notes-file "$workspace/release-notes.md"
  else
    gh release create "$tag" "${release_assets[@]}" --target "$GITHUB_SHA" "$latest" \
      --title "ZukiBox $version" --notes-file "$workspace/release-notes.md"
  fi
fi

release="$(gh release view "$tag" --json isDraft,assets,url)"
jq -e '.isDraft == false' <<< "$release" >/dev/null || fail "Release $tag is still a draft."
for asset in "${release_assets[@]}"; do
  has_asset "${asset##*#}" <<< "$release" || fail "Release $tag is missing ${asset##*#}."
done
jq -er '.url' <<< "$release"
