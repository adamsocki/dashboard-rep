#!/usr/bin/env bash
# Builds the public copy and publishes it to https://socki.org/projects/texas/.
# socki.org is served by big-rappi-4: a Cloudflare Tunnel -> ~/project-summaries/dashboard_server.py
# (PUBLIC_MODE, port 8124), which serves anything under projects/. The local dist/ build is untouched.
#
#   npm run deploy:socki            # build + upload site + upload results watcher
#   SOCKI_HOST=user@host npm run deploy:socki
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${SOCKI_HOST:-socki@big-rappi-4}"
SITE_DIR="project-summaries/projects/texas"
WATCHER_DIR="texas-results"

# The header's back link goes to the public projects page, not the private launchpad.
BASE_PATH=/projects/texas/ OUT_DIR=dist-socki VITE_HOME_URL=/projects.html VITE_HOME_LABEL=Projects npm run build

# The Pi's watcher owns results-2026.json there; never overwrite or delete it.
rsync -az --delete --exclude 'data/members/results-2026.json' dist-socki/ "$HOST:$SITE_DIR/"

# The live-results watcher (no npm dependencies) runs on the Pi as texas-results.service.
ssh "$HOST" "mkdir -p $WATCHER_DIR/lib"
rsync -az scripts/fetch-results.mjs "$HOST:$WATCHER_DIR/"
rsync -az scripts/lib/results.mjs "$HOST:$WATCHER_DIR/lib/"

echo "Deployed to https://socki.org/projects/texas/"
