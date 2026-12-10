#!/usr/bin/env bash
# Seeker day: one script, one human step. The owner unlocks the phone and approves the wallet sign-in; everything else is driven over adb.
#   ./scripts/seeker-session.sh run    <adb-serial> [wait-minutes]   pick 3 live withdrawable pools, sign-in check, watch them, record, lock, wait for a real alert (else a labelled test alert)
#   ./scripts/seeker-session.sh review <name>                        pull nothing new; cut a 1 fps contact sheet from shots/seeker/raw/<name>-*.mp4 for a person to inspect
#   ./scripts/seeker-session.sh export <name> <crop W:H:X:Y> <name-out>   crop the raw clips into shots/seeker/cut/. Refuses unless review was done (shots/seeker/raw/<name>.reviewed exists)
#
# Privacy: raw recordings can contain personal notifications on the lock screen. They stay in shots/seeker/raw/ (never committed,
# never used as-is). Only the cropped export, made after a person has looked at the contact sheet, goes into a video.
# Needs: adb, ffmpeg, node, .env with COINGECKO_API_KEY (for the pool picker). Never touches any device except the serial you pass.
set -euo pipefail
cd "$(dirname "$0")/.."
PKG=app.exitwindow.seeker
RAW=shots/seeker/raw; CUT=shots/seeker/cut; REV=shots/seeker/review
mkdir -p "$RAW" "$CUT" "$REV"

adbs() { adb -s "$SER" "$@"; }

# Center of the first UI element whose text or content-desc equals $1 (exact), or empty.
find_text() {
  adbs shell uiautomator dump /sdcard/ew-ui.xml >/dev/null 2>&1 || return 0
  adbs pull /sdcard/ew-ui.xml /tmp/ew-ui.xml >/dev/null 2>&1 || return 0
  node -e '
    const x = require("fs").readFileSync("/tmp/ew-ui.xml", "utf8"); const want = process.argv[1];
    for (const m of x.matchAll(/(?:text|content-desc)="([^"]*)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)) {
      if (m[1] === want) { console.log(Math.round((+m[2] + +m[4]) / 2) + " " + Math.round((+m[3] + +m[5]) / 2)); break; }
    }' "$1"
}
tap_text() { local p; p="$(find_text "$1")"; [ -n "$p" ] || return 1; adbs shell input swipe $p $p 120; }
wait_text() { local t=0; while [ "$t" -lt "${2:-40}" ]; do [ -n "$(find_text "$1")" ] && return 0; sleep 2; t=$((t + 2)); done; return 1; }
# Number of notifications our app currently has posted (count only, content is never printed).
ours() { adbs shell dumpsys notification 2>/dev/null | grep -c "pkg=$PKG" || true; }
# Package names ONLY (grep -o keeps just "pkg=<name>"); titles and text are never printed, logged or saved.
others() { adbs shell dumpsys notification 2>/dev/null | grep -o "pkg=[a-zA-Z0-9._]*" | sort -u | grep -v "pkg=$PKG" | grep -v "pkg=android$" | grep -v "pkg=com.android.systemui$" || true; }
# The Watch button sits under the verdict; on a card with a price chart it can be below the fold, so scroll and look again.
press_watch() { local i; for i in 1 2 3; do tap_text ", Watch this token" && return 0; tap_text "Watch this token" && return 0; adbs shell input swipe 600 1900 600 900 300; sleep 1; done; return 1; }
keyguard_up() { adbs shell dumpsys window 2>/dev/null | grep -Eq "mShowingLockscreen=true|isKeyguardShowing=true|mKeyguardShowing=true"; }

record_start() { # segments of 170 s until stopped; names $RAW-<name>-<n>.mp4 on the device
  local name="$1"
  # A screenrecord that dies at once (screen off) is retried after a pause, never in a tight loop.
  ( n=1; while :; do s=$(date +%s); adbs shell screenrecord --size 1080x2400 --bit-rate 12000000 --time-limit 170 "/sdcard/$name-$n.mp4" >/dev/null 2>&1 || true
      if [ $(( $(date +%s) - s )) -lt 5 ]; then adbs shell rm -f "/sdcard/$name-$n.mp4" >/dev/null 2>&1 || true; sleep 5; else n=$((n + 1)); fi; done ) &
  REC_PID=$!
}
record_stop() {
  local name="$1"
  [ -n "${REC_PID:-}" ] && kill "$REC_PID" >/dev/null 2>&1 || true
  adbs shell pkill -2 screenrecord >/dev/null 2>&1 || true
  sleep 2
  for f in $(adbs shell ls "/sdcard/$name-*.mp4" 2>/dev/null | tr -d '\r'); do adbs pull "$f" "$RAW/" >/dev/null 2>&1 && adbs shell rm "$f" >/dev/null 2>&1 || true; done
  echo "raw clips in $RAW/ (private; do not use as-is)"
}

cmd="${1:-}"; shift || true
case "$cmd" in
run)
  SER="${1:?usage: run <adb-serial> [wait-minutes]}"; WAIT="${2:-20}"
  NAME="session-$(date +%m%d-%H%M)"
  adbs get-state >/dev/null
  adbs shell pm list packages | grep -q "$PKG" || { echo "Exit Window is not installed on $SER (run scripts/seeker-install.sh $SER)"; exit 1; }
  adbs shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
  if keyguard_up; then echo "The phone is locked. Unlock it, then run this again."; exit 1; fi

  echo "1/6 Picking 3 live pools that carry the withdraw warning (they age out fast)..."
  set -a; . ./.env; set +a
  [ -n "${EW_MINTS:-}" ] && MINTS="$(echo "$EW_MINTS" | tr ' ' '\n')" || MINTS="$(node scripts/red-candidates.mjs 2>/dev/null | node -e '
    const t = require("fs").readFileSync(0, "utf8"); const a = JSON.parse(t.slice(t.indexOf("[")));
    const seen = new Set(); for (const c of a) { if (c.flags.some((f) => f.startsWith("withdraw")) && !seen.has(c.mint)) { seen.add(c.mint); console.log(c.mint); } if (seen.size === 3) break; }')"
  [ "$(echo "$MINTS" | grep -c .)" -ge 3 ] || { echo "fewer than 3 live withdrawable pools right now; wait a few minutes and run again"; echo "$MINTS"; exit 1; }
  echo "$MINTS"

  echo "2/6 These apps have notifications on the phone (package names only). Clear or silence these before we record:"
  others; read -r -p "   Done? Press Enter. " _ || true

  echo "3/6 YOUR ONE STEP: Wallet tab, Connect, approve in your wallet, approve the sign-in message."
  adbs shell am start -n "$PKG/.MainActivity" >/dev/null; sleep 3
  tap_text "Wallet" || true
  wait_text "This phone is registered. Watched tokens will ping you here." 300 || { echo "sign-in not detected within 5 minutes"; exit 1; }
  echo "   signed in and registered."

  echo "4/6 Recording starts; watching the 3 pools..."
  record_start "$NAME"; trap 'record_stop "$NAME"' EXIT
  sleep 2
  tap_text "Check" || true; sleep 2 # a shared token opens on the Check tab only when that tab is showing
  for m in $MINTS; do
    adbs shell am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "$m" -n "$PKG/.MainActivity" >/dev/null; sleep 6
    wait_text "Check another token" 30 || true
    press_watch && echo "   watching $m" || echo "   could not press Watch for $m (already watched, or card did not load)"
    sleep 3
  done
  tap_text "Watching" || true; sleep 4

  echo "5/6 Locking the phone and waiting up to $WAIT min for a real alert (do not touch it)..."
  BASE="$(ours)"
  adbs shell input keyevent KEYCODE_SLEEP; sleep 2
  END=$(( $(date +%s) + WAIT * 60 )); GOT=0
  while [ "$(date +%s)" -lt "$END" ]; do
    N="$(ours)"; if [ "$N" -gt "$BASE" ]; then GOT=1; break; fi; sleep 3
  done
  if [ "$GOT" = 1 ]; then echo "   a real alert arrived. Recording 25 more seconds: TAP the alert now."; sleep 25
  else
    echo "   no real alert within $WAIT minutes. Fallback: our own TEST alert, labelled as a test in the cut (never passed off as real)."
    adbs shell input keyevent KEYCODE_WAKEUP; echo "   Unlock the phone now."
    t=0; while keyguard_up && [ "$t" -lt 120 ]; do sleep 2; t=$((t + 2)); done
    if keyguard_up; then echo "   still locked after 2 minutes; skipping the fallback"; else
      adbs shell am start -n "$PKG/.MainActivity" >/dev/null; sleep 2
      tap_text "Wallet" || true; sleep 2
      B2="$(ours)"
      if tap_text "Send test alert"; then
        touch "$RAW/$NAME.test-alert"
        sleep 2; adbs shell input keyevent KEYCODE_SLEEP; sleep 2
        t=0; while [ "$t" -lt 90 ]; do [ "$(ours)" -gt "$B2" ] && break; sleep 3; t=$((t + 3)); done
        echo "   test alert sent; recording 25 more seconds: TAP the alert now."; sleep 25
      else echo "   could not find the Send test alert button"; fi
    fi
  fi
  record_stop "$NAME"; trap - EXIT
  echo "6/6 Next: ./scripts/seeker-session.sh review $NAME   (then someone looks at the sheet before anything is cut)"
  echo "$NAME" > "$RAW/last-session"
  ;;
review)
  NAME="${1:?usage: review <name>}"
  ls "$RAW/$NAME"-*.mp4 >/dev/null
  for f in "$RAW/$NAME"-*.mp4; do
    b="$(basename "$f" .mp4)"
    ffmpeg -y -loglevel error -i "$f" -vf "fps=1,scale=180:-1,tile=12x0" -frames:v 1 "$REV/$b-sheet.png" 2>/dev/null || ffmpeg -y -loglevel error -i "$f" -vf "fps=1,scale=180:-1,tile=12x6" -frames:v 1 "$REV/$b-sheet.png"
    ffmpeg -y -loglevel error -ss 0 -i "$f" -frames:v 1 -vf scale=540:-1 "$REV/$b-first.png"
    echo "sheet: $REV/$b-sheet.png"
  done
  echo "Look at every frame for personal notifications, names, numbers, messages. Then: touch $RAW/$NAME.reviewed and export with a crop that excludes them."
  ;;
export)
  NAME="${1:?usage: export <name> <W:H:X:Y> <out-name>}"; CROP="${2:?crop W:H:X:Y}"; OUT="${3:?out-name}"
  [ -f "$RAW/$NAME.reviewed" ] || { echo "refused: $RAW/$NAME.reviewed is missing. Inspect the review sheets first."; exit 1; }
  IFS=: read -r CW CH _ _ <<< "$CROP"
  CAP=""
  # A test alert is never passed off as real: overlay a caption on every frame of this session's cut (this ffmpeg has no drawtext, so the caption is a PNG).
  if [ -f "$RAW/$NAME.test-alert" ]; then
    CAP="$REV/$NAME-testcaption.png"
    python3 - "$CW" "$CAP" <<'PY'
import sys
from PIL import Image, ImageDraw, ImageFont
w = int(sys.argv[1]); img = Image.new("RGBA", (w, 110), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
try: f = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 46)
except Exception: f = ImageFont.load_default()
t = "Test alert (not a real alert)"; b = d.textbbox((0, 0), t, font=f); tw = b[2] - b[0]
d.rounded_rectangle(((w - tw) // 2 - 24, 10, (w + tw) // 2 + 24, 90), 16, fill=(0, 0, 0, 170)); d.text(((w - tw) // 2, 22), t, font=f, fill=(255, 255, 255, 255)); img.save(sys.argv[2])
PY
    echo "this session used a test alert: caption added to every cut"
  fi
  i=0; for f in "$RAW/$NAME"-*.mp4; do
    i=$((i + 1))
    if [ -n "$CAP" ]; then ffmpeg -y -loglevel error -i "$f" -i "$CAP" -filter_complex "[0:v]crop=$CROP[c];[c][1:v]overlay=0:$((CH - 150))" -c:v libx264 -crf 18 -pix_fmt yuv420p -an "$CUT/$OUT-$i.mp4"
    else ffmpeg -y -loglevel error -i "$f" -vf "crop=$CROP" -c:v libx264 -crf 18 -pix_fmt yuv420p -an "$CUT/$OUT-$i.mp4"; fi
    echo "$CUT/$OUT-$i.mp4"
  done
  ;;
*) sed -n 2,12p "$0"; exit 1 ;;
esac
