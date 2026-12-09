#!/bin/bash
# Publish the Texas bills page and its data to socki.org. Run this ON big-rappi-4, from anywhere.
# Steps: check repo -> test -> build -> back up the live folder -> dry run -> you type "yes" -> copy -> check -> undo on failure.
# Never touches data/members/results-2026.json (the live-results watcher owns it). See docs/OPERATIONS.md.
set -eu

SITE="${SITE:-/home/socki/project-summaries/projects/texas}"
BACKUP_ROOT="${BACKUP_ROOT:-/home/socki/dev/backup/project-archives/texas-runtime}"
PORT="${PORT:-8124}"
BRANCH=bills-page
RESULTS=data/members/results-2026.json

cd "$(dirname "$0")/.."

step() { echo; echo "== $*"; }
die() { echo "STOP: $*" >&2; exit 1; }

step "Check repo"
# The Pi checkout may use any local branch name. What matters is that it holds exactly the pushed $BRANCH commit.
git fetch -q origin "$BRANCH"
[ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$BRANCH")" ] || die "repo is not at origin/$BRANCH (run git merge --ff-only origin/$BRANCH)"
# Untracked files (like an old dist-socki build) are fine. Edited tracked files are not.
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  git status --short --untracked-files=no
  die "tracked files were edited on the Pi (listed above). Nothing was changed."
fi
[ -f public/data/bills-90R.json ] || die "public/data/bills-90R.json is missing"
git log -1 --format='commit %h  %s'
[ -d "$SITE" ] || die "site folder not found: $SITE"

step "Test and build"
npm ci --silent
npx vitest run
BASE_PATH=/projects/texas/ OUT_DIR=dist-socki VITE_HOME_URL=/projects.html VITE_HOME_LABEL=Projects npm run build
[ -f dist-socki/bills/index.html ] || die "build has no bills/index.html"
[ -f dist-socki/data/bills-90R.json ] || die "build has no data/bills-90R.json"
for f in house/index.html senate/index.html data/committees/89.json; do
  [ -f "dist-socki/$f" ] || die "build has no $f"
done

step "Back up the live folder"
BACKUP="$BACKUP_ROOT/$(date +%F_%H%M%S)-bills"
mkdir -p "$BACKUP"
cp -a "$SITE" "$BACKUP/"
echo "backup: $BACKUP/texas"

step "Dry run (nothing copied yet)"
# -c compares content. Lines starting with '.f' are time-only differences (rebuild touches every file), so hide them.
rsync -rcni --delete --exclude="$RESULTS" dist-socki/ "$SITE/" | grep -v '^\.f' | tee /tmp/publish-bills-dryrun.txt || true
# Removing old hashed files in assets/ is normal. Removing anything else is not.
if grep '^\*deleting' /tmp/publish-bills-dryrun.txt | grep -v ' assets/' > /tmp/publish-bills-bad.txt; then
  echo "Unexpected deletions:"; cat /tmp/publish-bills-bad.txt
  die "dry run would delete files outside assets/. Nothing was copied."
fi
echo "Files that change: $(grep -c . /tmp/publish-bills-dryrun.txt)"

printf '\nType yes to publish to socki.org: '
read -r answer
[ "$answer" = "yes" ] || die "not confirmed. Nothing was copied."

step "Publish"
rsync -a --delete --exclude="$RESULTS" dist-socki/ "$SITE/"

step "Check"
ok=1
for path in /projects/texas/ /projects/texas/bills/ /projects/texas/data/bills-90R.json; do
  if curl -fsS "http://127.0.0.1:$PORT$path" > /dev/null; then echo "ok   $path"; else echo "FAIL $path"; ok=0; fi
done
if command -v systemctl > /dev/null; then
  if systemctl --user is-active texas-results.service > /dev/null; then echo "ok   texas-results.service"; else echo "FAIL texas-results.service"; ok=0; fi
fi

if [ "$ok" -ne 1 ]; then
  step "Check failed: restoring the backup"
  rsync -a --delete --exclude="$RESULTS" "$BACKUP/texas/" "$SITE/"
  die "restored the previous site from $BACKUP/texas"
fi

echo
echo "Published. Open https://socki.org/projects/texas/bills/ (the page loads locally; Cloudflare may take a minute)."
