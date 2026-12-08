#!/usr/bin/env bash
# Builds one release APK for real devices (arm64) and x86_64 emulators, then removes bulky intermediates.
# Release builds leave out the Expo dev client and are signed with ~/.exit-window/release.keystore when it exists
# (values come from ~/.exit-window/keystore.env; nothing about the key lives in this repo).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export EXIT_RELEASE=1
if [ -f "$HOME/.exit-window/keystore.env" ]; then set -a; . "$HOME/.exit-window/keystore.env"; set +a; fi
cd "$ROOT/app"
cp package.json "$ROOT/.package.json.bak"
trap 'mv -f "$ROOT/.package.json.bak" "$ROOT/app/package.json"' EXIT
# Keep the dev client and its launcher out of the release binary.
node -e '
const fs = require("fs"); const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
p.expo = p.expo || {}; p.expo.autolinking = { ...(p.expo.autolinking || {}), exclude: ["expo-dev-client", "expo-dev-launcher", "expo-dev-menu", "expo-dev-menu-interface"] };
fs.writeFileSync("package.json", JSON.stringify(p, null, 2));'
npx expo prebuild -p android --no-install --clean
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
mkdir -p "$ROOT/dist"
cp app/build/outputs/apk/release/app-release.apk "$ROOT/dist/${1:-exit-window.apk}"
rm -rf app/build/intermediates app/build/tmp app/.cxx .gradle
cd "$ROOT/app"
find node_modules -maxdepth 4 -type d \( -name .cxx -o -name build \) -path "*android*" -prune -exec rm -rf {} + 2>/dev/null || true
echo "APK: $ROOT/dist/${1:-exit-window.apk}"
