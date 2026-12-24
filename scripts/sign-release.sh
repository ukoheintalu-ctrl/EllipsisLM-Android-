#!/usr/bin/env bash
# Requires the Android SDK build tools and the owner's private PKCS#12 key.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ELLIPSIS_KEYSTORE:?Set ELLIPSIS_KEYSTORE to the private PKCS12 path}"
: "${ELLIPSIS_KEY_PASSWORD:?Set ELLIPSIS_KEY_PASSWORD privately}"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
input=${1:-app/build/outputs/apk/debug/app-debug.apk}
output=${2:-EllipsisLM-Android.apk}
tools="$ANDROID_HOME/build-tools/35.0.0"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
"$tools/zipalign" -P 16 -f 4 "$input" "$tmp/aligned.apk"
"$tools/apksigner" sign --ks "$ELLIPSIS_KEYSTORE" --ks-type PKCS12 --ks-key-alias ellipsis-release --ks-pass env:ELLIPSIS_KEY_PASSWORD --key-pass env:ELLIPSIS_KEY_PASSWORD --out "$tmp/signed.apk" "$tmp/aligned.apk"
cert="$("$tools/apksigner" verify --verbose --print-certs "$tmp/signed.apk" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')"
test "$cert" = "$(cat release-certificate-sha256.txt)" || { echo 'Unexpected signing certificate; refusing update' >&2; exit 1; }
"$tools/zipalign" -c -P 16 4 "$tmp/signed.apk"
cp "$tmp/signed.apk" "$output"
sha256sum "$output" > "$output.sha256"
