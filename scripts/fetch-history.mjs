#!/usr/bin/env node
// Builds public/data/members/results-{house,senate,congress}.json: district-level general-election
// results for every certified election year.
//   2002-2018  Texas Secretary of State Race Summary Reports (official canvass)
//   2020+      Texas Legislative Council TED VTD returns, summed by district (official canvass),
//              with full names and incumbency from the AP feed behind the Texas Tribune pages
// Raw downloads are cached in data-raw/results/ (--refresh re-downloads).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apContests, finalResult, matchAp, parseSosSummary, sumTed, tedResourceKey } from './lib/history.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw', 'results');
const OUT = join(ROOT, 'public', 'data', 'members');
const UA = { 'User-Agent': 'texas-districts-dashboard (personal, local)' };
const config = JSON.parse(readFileSync(join(ROOT, 'config', 'plans.json'), 'utf8'));
const refresh = process.argv.includes('--refresh');
mkdirSync(RAW, { recursive: true });

// SOS election ids (https://elections.sos.state.tx.us/index.htm). `extra` pages hold same-day
// special elections that replaced the regular race (2006: court-redrawn congressional districts).
const SOS = {
  2002: { id: 95 }, 2004: { id: 114 }, 2006: { id: 127, extra: [128] }, 2008: { id: 141 }, 2010: { id: 154 },
  2012: { id: 164 }, 2014: { id: 175 }, 2016: { id: 319 }, 2018: { id: 331 },
};
const SOS_URL = (id) => `https://elections.sos.state.tx.us/elchist${id}_state.htm`;
const CKAN = (year) => `https://data.capitol.texas.gov/api/3/action/package_show?id=${year}_general`;
const AP = (year) => `https://s3.amazonaws.com/sos-test-2.texastribune.org/${year}_general/republic_json/results_FLAT.json`;
const CHAMBERS = ['house', 'senate', 'congress'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cached(file, url, { decode = 'utf-8', optional = false } = {}) {
  const path = join(RAW, file);
  if (existsSync(path) && statSync(path).size > 0 && !refresh) return readFileSync(path, 'utf8');
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (optional && (res.status === 403 || res.status === 404)) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const text = new TextDecoder(decode).decode(await res.arrayBuffer());
      writeFileSync(path, text);
      return text;
    } catch (e) {
      if (attempt >= 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }));
  return out;
}

async function sosYear(year) {
  const { id, extra = [] } = SOS[year];
  const races = parseSosSummary(await cached(`sos-${id}.html`, SOS_URL(id), { decode: 'utf-8' }));
  for (const x of extra) {
    const special = parseSosSummary(await cached(`sos-${x}.html`, SOS_URL(x), { decode: 'utf-8' }), { runoffRule: true });
    for (const c of CHAMBERS) Object.assign(races[c], special[c]);
  }
  return races;
}

/** TED district totals for one election year; `only` limits it to some [chamber, district] keys. */
async function tedYear(year, only = null) {
  const pkg = JSON.parse(await cached(`ckan-${year}.json`, CKAN(year)));
  const feed = JSON.parse((await cached(`ap-${year}.json`, AP(year), { optional: true })) ?? 'null');
  const ap = apContests(feed);
  const jobs = pkg.result.resources
    .map((r) => ({ key: tedResourceKey(r.name), url: r.url }))
    .filter((j) => j.key && (!only || only.some(([c, d]) => c === j.key[0] && d === j.key[1])));
  const races = { house: {}, senate: {}, congress: {} };
  let unmatched = 0;
  await pool(jobs, 4, async ({ key: [chamber, d], url }) => {
    const csv = await cached(`ted-${year}-${chamber}-${d}.csv`, url);
    const cands = matchAp(sumTed(csv), ap[chamber][String(d)]);
    unmatched += cands.filter((c) => !c.matched && c.party !== 'W').length; // write-ins aren't in the AP feed
    races[chamber][String(d)] = finalResult(cands);
  });
  return { races, unmatched, apAvailable: Boolean(feed) };
}

// The SOS pages lost their accented letters (they contain U+FFFD). Restore each damaged word
// from the same chamber's roster names, e.g. "Pe\uFFFDa" -> "Peña".
const rosterWords = Object.fromEntries(CHAMBERS.map((c) => {
  const words = new Set();
  const data = JSON.parse(readFileSync(join(OUT, `${c}.json`), 'utf8'));
  for (const y of Object.values(data.years)) for (const list of Object.values(y.districts)) for (const m of list) for (const w of m.name.split(/\s+/)) words.add(w);
  return [c, [...words]];
}));
let repaired = 0;
// Typos in the source pages.
const NAME_FIXES = { 'Diego Bernanl': 'Diego Bernal' };
function repairNames(chamber, races) {
  for (const r of Object.values(races)) for (const cand of r.candidates) {
    cand.name = NAME_FIXES[cand.name] ?? cand.name;
    if (!cand.name.includes('\uFFFD')) continue;
    cand.name = cand.name.split(' ').map((w) => {
      if (!w.includes('\uFFFD')) return w;
      const re = new RegExp('^' + w.split('\uFFFD').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.') + '$', 'i');
      const hit = rosterWords[chamber].find((x) => re.test(x));
      return hit ?? w.replace(/\uFFFD/g, '');
    }).join(' ');
    repaired++;
  }
}

const years = config.electionYears.filter((y) => !config.pendingElectionYears.includes(y));
const out = Object.fromEntries(CHAMBERS.map((c) => [c, {}]));
for (const year of years) {
  let races;
  let source;
  const notes = [];
  if (SOS[year]) {
    races = await sosYear(year);
    source = 'sos';
    // Fill districts the SOS page leaves out from TLC, when TLC has that year.
    const gaps = [];
    for (const c of CHAMBERS) {
      const n = config.plans[config.chambers[c].years[year]].districts;
      for (let d = 1; d <= n; d++) if (!races[c][String(d)] && (c !== 'senate' || year % 10 === 2)) gaps.push([c, d]);
    }
    if (gaps.length) {
      try {
        const ted = await tedYear(year, gaps);
        for (const [c, d] of gaps) {
          const r = ted.races[c][String(d)];
          if (r) { races[c][String(d)] = { ...r, source: 'tlc' }; notes.push(`${c} ${d} from TLC`); }
        }
      } catch (e) {
        notes.push(`no TLC fallback (${e.message})`);
      }
    }
  } else {
    let ted;
    try {
      ted = await tedYear(year);
    } catch (e) {
      // TLC posts a general election's data a few months after it; keep going without that year.
      console.warn(`${year} skipped: no TLC election data yet (${e.message})`);
      continue;
    }
    races = ted.races;
    source = 'tlc';
    if (!ted.apAvailable) notes.push('no AP names');
    if (ted.unmatched) notes.push(`${ted.unmatched} candidate names not matched to AP (surname only)`);
  }
  for (const c of CHAMBERS) {
    repairNames(c, races[c]);
    out[c][String(year)] = { source, districts: races[c] };
  }
  const counts = CHAMBERS.map((c) => `${c} ${Object.keys(races[c]).length}`).join(' · ');
  console.log(`${year} [${source}] ${counts}${notes.length ? `  (${notes.join('; ')})` : ''}`);
}

const SOURCES = {
  sos: { label: 'Texas Secretary of State, official canvass', url: 'https://elections.sos.state.tx.us/index.htm' },
  tlc: { label: 'Texas Legislative Council, official canvass by VTD (names from AP via the Texas Tribune)', url: 'https://data.capitol.texas.gov/' },
};
for (const c of CHAMBERS) {
  const file = { chamber: c, generated: new Date().toISOString(), sources: SOURCES, years: out[c] };
  writeFileSync(join(OUT, `results-${c}.json`), JSON.stringify(file));
}
if (repaired) console.log(`restored accents in ${repaired} SOS names from the rosters`);
console.log(`wrote ${CHAMBERS.map((c) => `results-${c}.json`).join(', ')}`);
