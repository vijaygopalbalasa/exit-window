#!/usr/bin/env bash
# Records the device screen at 1080x2400 in 3-minute segments (the adb screenrecord limit) and pulls them to shots/rec/.
# Usage: ./scripts/seeker-record.sh <adb-serial> <name> [segments]   (stop early with Ctrl-C; finished segments are pulled)
# Before recording: ./scripts/seeker-rescan.sh to pick a live red-card token.
set -euo pipefail
S="${1:?usage: seeker-record.sh <adb-serial> <name> [segments]}"
NAME="${2:?name}"
N="${3:-1}"
OUT="shots/rec"; mkdir -p "$OUT"
pull() { for i in $(seq 1 "$N"); do adb -s "$S" pull "/sdcard/$NAME-$i.mp4" "$OUT/" >/dev/null 2>&1 || true; done; echo "pulled to $OUT/"; }
trap pull EXIT
for i in $(seq 1 "$N"); do
  echo "segment $i of $N (180 s max)"
  adb -s "$S" shell screenrecord --size 1080x2400 --bit-rate 12000000 --time-limit 180 "/sdcard/$NAME-$i.mp4"
done
