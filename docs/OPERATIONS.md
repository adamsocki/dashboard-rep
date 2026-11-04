# Texas operations on big-rappi-4

## Ownership

Development/build source: `/home/socki/dev/dashboard/rep` on big-rappi-4, trusted connection `ssh socki@big-rappi-4`. Use branch `socki-org-deploy`: captured source d067ae904596a9cf8d00eccd50395b865c50f34a includes public-base support and Compare with; GitHub main d954599 does not. Do not replace this branch with main. No GitHub push is part of relocation.

Public URL: https://socki.org/projects/texas/#chamber=house&mode=current
Public static output: `/home/socki/project-summaries/projects/texas/`, served by existing public-mode dashboard_server.py on :8124 behind Cloudflare Tunnel. The web server's supervisor has not been independently established. Do not change that repository's unrelated dirty files.

Standalone watcher: `/home/socki/texas-results`, owned by `/home/socki/.config/systemd/user/texas-results.service`. It alone updates public `data/members/results-2026.json`. Never deploy a stale source result over it.

Private project inventory: https://socki-mini.asymptote-kelvin.ts.net:3000/inventory#project-texas-districts (catalog deployment is a separate gate). The Mac `/texas` route becomes a shortcut only after public browser acceptance; until then retain local serving and checkout.

## Publish from the Pi

Run these commands **on big-rappi-4**, not on the Mac. Check runtime backup and review the dry-run before applying. This is not SSH-to-self:

```sh
cd /home/socki/dev/dashboard/rep
npm ci
npm test
npm run data:validate
BASE_PATH=/projects/texas/ OUT_DIR=dist-socki VITE_HOME_URL=/projects.html VITE_HOME_LABEL=Projects npm run build
rsync -acni --delete --exclude='data/members/results-2026.json' dist-socki/ /home/socki/project-summaries/projects/texas/
# Inspect the dry-run. Only the Texas static tree may change.
rsync -a --delete --exclude='data/members/results-2026.json' dist-socki/ /home/socki/project-summaries/projects/texas/
# Future watcher-code maintenance only, after comparison and separate review:
# Keep the standalone watcher directory compatible with future restarts.
rsync -a scripts/fetch-results.mjs /home/socki/texas-results/
rsync -a scripts/lib/results.mjs /home/socki/texas-results/lib/
systemctl --user is-active texas-results.service
curl -fsS http://127.0.0.1:8124/projects/texas/ > /dev/null
```

**Watcher gate:** compare both watcher files before executing their rsync lines. If different, defer those lines and any restart pending a separately reviewed change. Updating disk files does not reload the running Node process. Initial migration publishes static files only; it does not need watcher sync or restart. Never use `--delete-excluded`.

Before publishing, back up only the Texas static directory to a dated directory under `/home/socki/dev/backup/project-archives/texas-runtime/`. This is not a transactionally consistent live-results backup. Roll back static assets while excluding `data/members/results-2026.json`. Verify all referenced first-party assets over loopback, non-decreasing live `checked`, service active, then actual public browser interactions and hash bookmarks. A loopback 200 does not prove public acceptance.

## Recovery

Preservation archive: `/home/socki/dev/backup/project-archives/texas-districts/2026-11-04_191622`.
Original source.bundle SHA-256: `13c1c38a141b08a08d9f0d9befafa788bb6565d567a7b746f4d1575033493027`.
Captured source SHA: `d067ae904596a9cf8d00eccd50395b865c50f34a`.
Evidence: that archive's `migration-evidence.md`. A later Pi documentation commit and bundle, if present, are recorded in the evidence, not assumed to be part of the original bundle.

To restore to a **new, absent, non-runtime** destination: `git clone --branch socki-org-deploy <archive>/source.bundle <destination>`, then `rsync -a <archive>/worktree/ <destination>/`. If staged.patch is nonempty apply `git -C <destination> apply --cached <archive>/staged.patch`. Compare HEAD, binary diffs and full worktree checksums; original restore-check proved the dirty tracked/untracked/raw snapshot. Never restore stale archived live results into the running public tree.

The Pi checkout and archive share one disk. No independent backup is verified. Mac source remains until separate exact-path quarantine approval; quarantine does not reclaim space. Permanent removal requires independent verified recovery and another approval. See evidence for actual public/browser and retirement status.
