#!/usr/bin/env bash
# Installs the release APK on a connected Seeker (or any adb device) from scratch.
# Usage: ./scripts/seeker-install.sh <adb-serial> [path-to-apk]
# Removes the old package id (app.longtail.seeker) and any previous build, so the first-run flow is clean.
set -euo pipefail
S="${1:?usage: seeker-install.sh <adb-serial> [apk]}"
APK="${2:-dist/exit-window-v0.5.1.apk}"
[ -f "$APK" ] || { echo "no APK at $APK"; exit 1; }
adb -s "$S" get-state >/dev/null
adb -s "$S" shell input keyevent KEYCODE_WAKEUP
for pkg in app.longtail.seeker app.exitwindow.seeker; do
  adb -s "$S" uninstall "$pkg" >/dev/null 2>&1 && echo "removed $pkg" || true
done
adb -s "$S" install "$APK"
adb -s "$S" shell pm grant app.exitwindow.seeker android.permission.POST_NOTIFICATIONS
adb -s "$S" shell am start -n app.exitwindow.seeker/.MainActivity >/dev/null
echo "installed $(shasum -a 256 "$APK" | cut -c1-12) on $S; app launched"
