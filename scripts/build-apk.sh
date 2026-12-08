#!/usr/bin/env bash
# Builds a release APK for arm64 devices and the x86_64 emulator-free default, then removes bulky intermediates.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
cd "$ROOT/app"
npx expo prebuild -p android --no-install
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
mkdir -p "$ROOT/dist"
cp app/build/outputs/apk/release/app-release.apk "$ROOT/dist/${1:-lookout-dev.apk}"
rm -rf app/build/intermediates app/build/tmp app/.cxx .gradle
cd "$ROOT/app"
find node_modules -maxdepth 4 -type d \( -name .cxx -o -name build \) -path "*android*" -prune -exec rm -rf {} + 2>/dev/null || true
echo "APK: $ROOT/dist/${1:-lookout-dev.apk}"
