#!/usr/bin/env bash
# Lists live High-risk pools that carry a withdraw warning, right before filming. Pools age out, so run it just before.
# Needs COINGECKO_API_KEY in .env. Prints mints to paste into the app.
set -euo pipefail
set -a; . ./.env; set +a
for i in 1 2 3; do node scripts/red-candidates.mjs; sleep 20; done
