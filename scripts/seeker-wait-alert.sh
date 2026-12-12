#!/usr/bin/env bash
# Wait, with the Seeker locked, for a REAL Exit Window push on watched tokens. When one lands, capture the lock
# screen (screencap works while locked) and record 60 s so the owner can open it on camera. No tight loops, no
# recording while nothing happens. Usage: scripts/seeker-wait-alert.sh <adb-serial> [hours]
set -euo pipefail
SER="${1:?usage: seeker-wait-alert.sh <adb-serial> [hours]}"; HOURS="${2:-8}"
PKG=app.exitwindow.seeker; RAW="$(cd "$(dirname "$0")/.." && pwd)/shots/seeker/raw"; mkdir -p "$RAW"
adbs() { adb -s "$SER" "$@"; }
ours() { adbs shell dumpsys notification --noredact 2>/dev/null | grep -c "pkg=$PKG" || true; }
BASE="$(ours)"; END=$(( $(date +%s) + HOURS * 3600 ))
echo "waiting up to $HOURS h for a real Exit Window push (baseline $BASE notification records)"
while [ "$(date +%s)" -lt "$END" ]; do
  if ! adb -s "$SER" get-state >/dev/null 2>&1; then echo "$(date +%H:%M) phone not connected; waiting"; sleep 60; continue; fi
  N="$(ours)"
  if [ "$N" -gt "$BASE" ]; then
    T="$(date +%m%d-%H%M%S)"
    adbs shell input keyevent KEYCODE_WAKEUP; sleep 1
    adbs exec-out screencap -p > "$RAW/alert-$T-lock.png"
    adbs shell screenrecord --bit-rate 12000000 --time-limit 90 "/sdcard/alert-$T.mp4" >/dev/null 2>&1 || true
    adbs pull "/sdcard/alert-$T.mp4" "$RAW/" >/dev/null 2>&1 && adbs shell rm "/sdcard/alert-$T.mp4" >/dev/null 2>&1 || true
    echo "REAL ALERT at $T: $RAW/alert-$T-lock.png (+ alert-$T.mp4 if the screen was on)"
    exit 0
  fi
  sleep 20
done
echo "no real alert within $HOURS h"; exit 1
