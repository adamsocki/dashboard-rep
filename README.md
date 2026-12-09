# Texas districts & representation dashboard

An interactive map of Texas House, Texas Senate and U.S. House (Texas delegation) districts for every general election from 2002 to 2026. It shows who represents each district, now or after any past election.

**Pi-first development and publishing:** source lives at `/home/socki/dev/dashboard/rep` on **big-rappi-4**, branch `socki-org-deploy`. See [operations and recovery](docs/OPERATIONS.md) for the reviewed Pi-local publish recipe and migration gates. Connect from the Mac with `ssh socki@big-rappi-4`, then run `cd /home/socki/dev/dashboard/rep` on the Pi.

**Public site:** https://socki.org/projects/texas/#chamber=house&mode=current. The Mac's `/texas` entry becomes a bookmark-preserving shortcut after public-browser acceptance, not a local-build dependency. Until that gate passes, local serving and the Mac checkout are retained. The private [project catalog](https://socki-mini.asymptote-kelvin.ts.net:3000/inventory#project-texas-districts) records actual migration status.

## What it does

- **Chamber:** TX House (150), TX Senate (31) or U.S. House (32, 36 or 38 seats, depending on the decade).
- **Representation:**
  - *Current* shows who is serving today, on the maps they were elected under (the 2024 elections).
  - *By election year* shows who won each seat in the chosen year, plus anyone who replaced them during the term.
- **Election year:** 2002–2026. A dot marks years with a new district map. 2026 is shown as pending, with boundaries only, until results are certified.
- **Basemap:** highways, city limits and names, rivers and lakes, plus the neighboring states, Mexico and the Gulf. A **Fill** slider sets how see-through the district colors are, so you can see what's underneath. With *Boundaries only*, districts are drawn as outlines over the basemap. City names appear by population as you zoom in. Both settings are saved in the URL (`basemap=0`, `opacity=40`).
- **Map:** zoom and pan, with quick zooms for the big metros. Hover a district for its member; click it for its history (everyone who held that district number, flagged where the plan was redrawn).
- **Past results:** vote counts for every TX House, TX Senate and U.S. House general election, 2002–2024, from the official canvass.
  - **Color → Margin** shades each seat by how close its race was, in the winner's color: toss-up (under 5 points), lean (5–10), likely (10–20), safe (20+) and uncontested. Lighter means closer in light mode; in dark mode, closer races sit nearer the background. Saved in the URL as `color=margin`.
  - The hover tooltip, district panel and table show the candidates, votes, shares, the margin, and the **swing**: how much the D−R margin moved since that district's previous race on the same map (none across a redraw). Tonight's live 2026 races compare with 2024.
  - The district panel's history table gets a **Margin** column and a margin-over-time sparkline (D above the line, R below, broken where the map was redrawn).
  - A **How close were the races?** card counts seats by party and margin band for the chosen year (or seats held today in *Current*).
  - TX Senate seats not on a year's ballot use the election they were last won in.
- **Compare with** an earlier election (the previous one, or any earlier year) to highlight what changed party. Flips are drawn at full strength (hatched while a live race is only leading), and seats that stayed with the same party are drawn as a pale tint. A **What changed** card shows net seats per party. The URL saves it as `compare=prev` or `compare=2018`.
  - *Same map in both years:* each district is compared with itself. The card lists the flipped seats (old member → new member), and the table gets a "Since …" column.
  - *Map redrawn in between:* district numbers don't line up, so the map lays the earlier districts under the later ones. Each piece of land is colored by who represented it then and now, and the hover tooltip names both districts. A flip here can come from the new lines as well as from voters. The card lists districts where at least 10% of the land was held by another party in the earlier year. That share is measured by land area, not by people.
- **Side panel:** seat totals with the majority line, plus a chart of seats by party after every election (click a bar to open that year). There's also a table view as an alternative to the map.
- **Bookmarkable:** views are stored in the URL hash, e.g. `#chamber=senate&mode=historical&year=2012&district=10`.

## Data

| What | Source |
|---|---|
| District boundaries | Texas Legislative Council, [Capitol Data Portal](https://data.capitol.texas.gov/) (official plan shapefiles) |
| 2002 and 2004 congressional maps | U.S. Census Bureau (TIGER 108th CD; cartographic 109th CD) |
| County lines | U.S. Census Bureau cartographic boundaries, 2024 |
| Basemap: highways, city limits, city names | U.S. Census Bureau: TIGER 2024 primary and secondary roads, 2024 cartographic place boundaries, Vintage 2024 city population estimates |
| Basemap: rivers, lakes, Mexico, nearby cities | [Natural Earth](https://www.naturalearthdata.com/) 10m (public domain) |
| TX House and Senate members | Texas Legislative Reference Library, *Texas Legislators: Past & Present* (search pages plus each member's service-date page) |
| TX House and Senate committees | Texas Legislature Online committee membership pages (`npm run data:committees`) |
| U.S. House members | [unitedstates/congress-legislators](https://github.com/unitedstates/congress-legislators) (public domain) |
| Past results, 2002–2018 | Texas Secretary of State, [historical election results](https://elections.sos.state.tx.us/index.htm) (Race Summary Reports, official canvass). 2006 includes the court-ordered Nov. 7 special elections for CD 15/21/23/25/28 |
| Past results, 2020–2024 | Texas Legislative Council, [Capitol Data Portal](https://data.capitol.texas.gov/) election data (official canvass by VTD, summed by district). Candidate full names and incumbent flags come from the AP feed behind the Texas Tribune results pages; write-ins keep the surname TLC lists |

`config/plans.json` maps each election year to the plan used. Boundaries are simplified for display, so they're not suitable for looking up an address. The basemap is built into the page as files under `public/data/boundaries/basemap-*.json`, so nothing is loaded from a tile server. It shows freeways and state highways, but not local streets.

| Chamber | Plans by election year |
|---|---|
| TX House | 2002–10 PLANH100 · 2012 PLANH309 · 2014–18 PLANH358 · 2020 PLANH414 · 2022–26 PLANH2316 |
| TX Senate | 2002–10 PLANS100 · 2012–20 PLANS172 · 2022–26 PLANS2168 |
| U.S. House | 2002 CD108 · 2004 CD109 · 2006–10 PLANC100 · 2012–20 PLANC235 · 2022–24 PLANC2193 · 2026 PLANC2333 |

How seats are filled:
- **By election year:** the seat shows the general-election winner. Texas senators serve staggered four-year terms, so a Senate year also includes senators who weren't on that year's ballot.
- **Current:** a seat is *vacant* when nobody is serving today, according to the source data.

## Commands

```sh
npm ci            # on the Pi, install from the lockfile
npm run data       # fetch + convert boundaries, rosters, past results; then validate (cached in data-raw/)
npm run data:history  # just the past results (--refresh re-downloads; raw files in data-raw/results/)
npm run build      # type-check and build dist/; public publishing uses the operations recipe
npm test           # unit tests (parsers, year/plan logic, seat selection)
npm run dev        # local dev server on :5174 (http://localhost:5174/texas/)
```

To refresh the data:
- **New legislators, resignations or specials:** run `node scripts/fetch-legislature.mjs --refresh && node scripts/fetch-congress.mjs --refresh && npm run data:validate && npm run build`.
- **Rebuild a boundary file:** run `node scripts/fetch-boundaries.mjs --force PLANH2316`.

## socki.org

The public build is served at https://socki.org/projects/texas/. socki.org runs on **big-rappi-4** (user `socki`): a Cloudflare Tunnel forwards to `~/project-summaries/dashboard_server.py` in public mode (port 8124), which serves anything under `projects/`. Its projects page (`projects.html`) links to it. Build and publish locally on the Pi using [docs/OPERATIONS.md](docs/OPERATIONS.md), preserving the live results file.

```sh
npm run deploy:socki   # retained cross-machine tool, NOT the Pi-local publish recipe
```

The public base path comes from `BASE_PATH` / `OUT_DIR` in `vite.config.ts`. Follow the operations recipe after rebuilding; it avoids SSH-to-self and defers watcher changes pending review.

Live 2026 results on socki.org come from the Pi itself. The user service `texas-results.service` on big-rappi-4 runs `node ~/texas-results/fetch-results.mjs --watch --out ~/project-summaries/projects/texas/data/members`, so the public page stays live when this Mac is off. Deploys never overwrite that file. Check it with `ssh socki@big-rappi-4 systemctl --user status texas-results`.

## Election night (live 2026 results)

The 2026 year has a **2026 results** toggle: *Pending* (boundaries only) or *Live (AP)*. Live mode shades each seat by the unofficial leader: solid when AP has called the race (or it's uncontested), a lighter hatched color while it's only leading, and gray before any votes are in. TX Senate seats not on the 2026 ballot show their current holder. The seat totals read "won + leading", and the hover tooltip, the district panel and the table show candidates, votes, vote share and the % of the expected vote counted. The URL remembers the toggle (`results=live`).

The numbers come from the Associated Press feed behind the [Texas Tribune live results page](https://apps.texastribune.org/features/2026/texas-general-election-live-results-2026/). The page can't fetch that feed itself (no CORS, and the launchpad CSP allows only `'self'`), so a local script copies it:

```sh
npm run results:watch   # leave running: re-downloads every 60 s (--interval N for slower)
npm run results         # one-off update
```

Each run writes `data/members/results-2026.json` into `public/` and, if it exists, `dist/`, so the open page picks it up without a rebuild. With Live on, the page re-reads the file every minute (or when you click Refresh). It warns when the file is missing or hasn't been updated for 3 minutes, which usually means the watcher stopped. A bad download never replaces the last good file. These results are unofficial until the canvass.

**After the 2026 results are certified** (new members are seated in January 2027):
1. In `config/plans.json`, move `2026` out of `pendingElectionYears` and set `currentElectionYear` to `2026`. Stop the results watcher here and on the Pi (`ssh socki@big-rappi-4 systemctl --user disable --now texas-results`); the live toggle only appears for pending years.
2. Add `2028` to `electionYears` and to each chamber's `years`.
3. Refresh and rebuild on the Pi, then publish using `docs/OPERATIONS.md`.
4. Once TLC posts the 2026 general-election data (usually a few months later), run `npm run data:history && npm run data:validate`. The 2026 results then switch from the live AP numbers to the official canvass.

`validate-data.mjs` checks each plan's district numbers, that every seat has a member, and party totals against known results. For past results, it also checks that every seat that was up has a race and that each winner's party matches the roster. It lists name differences to review; the expected ones are party switches (Allan Ritter, 2010), winners who resigned before being sworn in (Lois Kolkhorst 2014, Carol Alvarado 2018) and spelling variants.

Notes on the past results:
- The SOS archive has no 2010 races for HD 36, 39 and 40, and TLC has no 2010 data, so those three show as "no result data".
- The SOS pages lost their accented letters. `fetch-history.mjs` restores each damaged word from the roster names (e.g. "Peña").
- From 2022 on, Texas doesn't list unopposed candidates on the ballot, so uncontested races have no vote totals.
- A race whose only opponents are write-ins counts as uncontested.

## Layout

- `config/plans.json`: election year → plan, plus plan metadata
- `scripts/`: data pipeline. `lib/lrl.mjs` and `lib/congress.mjs` are the parsers, and `lib/results.mjs` normalizes the live-results feed, and `lib/history.mjs` parses past results (SOS pages, TLC VTD files, AP names); `fixtures/` holds saved LRL pages used by the tests.
- `public/data/`: generated TopoJSON boundaries and member JSON (committed build inputs)
- `src/`: React + d3-geo app. It is self-contained (no CDN, tile server or remote images) because the launchpad's CSP only allows `'self'`.
