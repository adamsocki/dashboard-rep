#!/usr/bin/env node
// Builds public/data/members/{house,senate}.json from the Texas Legislative Reference Library.
// Search pages (one per legislature + chamber) give the roster; each member's detail page
// gives exact per-legislature service dates, used to order mid-term replacements.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { electionForLegislature, parseMemberDisplay, parseMemberSearch, partyFor } from './lib/lrl.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw', 'lrl');
const OUT = join(ROOT, 'public', 'data', 'members');
const UA = 'tx-districts-dashboard/0.1 (data build)';
const BASE = 'https://lrl.texas.gov/legeLeaders/members';
const config = JSON.parse(readFileSync(join(ROOT, 'config', 'plans.json'), 'utf8'));
const refresh = process.argv.includes('--refresh'); // re-download the newest legislature
mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fresh = (p) => existsSync(p) && statSync(p).size > 1000;

async function cached(path, request, { force = false } = {}) {
  if (fresh(path) && !force) return readFileSync(path, 'utf8');
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await request();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      writeFileSync(path, text);
      await sleep(350);
      return text;
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}

const years = config.electionYears.filter((y) => !config.pendingElectionYears.includes(y));
const legs = years.map((y) => (y - 1846) / 2);
const newest = Math.max(...legs);

// 1. Rosters
const rosters = {}; // `${leg}${chamber}` -> parsed rows
for (const leg of legs) {
  for (const chamber of ['H', 'S']) {
    const html = await cached(
      join(RAW, `leg${leg}${chamber}.html`),
      () => fetch(`${BASE}/membersearch.cfm`, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `leg=${leg}&chamber=${chamber}`,
      }),
      { force: refresh && leg === newest },
    );
    rosters[`${leg}${chamber}`] = parseMemberSearch(html);
  }
}

// 2. Member detail pages
const ids = [...new Set(Object.values(rosters).flat().map((m) => m.lrlId))];
console.log(`${ids.length} unique members across legislatures ${legs[0]}-${newest}`);
const detail = {};
let n = 0;
for (const id of ids) {
  const recent = Object.entries(rosters).some(([k, rows]) => k.startsWith(String(newest)) && rows.some((r) => r.lrlId === id));
  const html = await cached(
    join(RAW, `member-${id}.html`),
    () => fetch(`${BASE}/memberDisplay.cfm?memberID=${id}`, { headers: { 'User-Agent': UA } }),
    { force: refresh && recent },
  );
  detail[id] = parseMemberDisplay(html);
  if (++n % 100 === 0) console.log(`  ${n}/${ids.length} detail pages`);
}

// 3. Assemble year -> district -> [members]
function build(chamber) {
  const out = {};
  for (const leg of legs) {
    const year = electionForLegislature(leg);
    const byDistrict = {};
    for (const m of rosters[`${leg}${chamber}`]) {
      const rows = (detail[m.lrlId] || []).filter((r) => r.leg === leg && r.chamber === chamber);
      // Some members have more than one row in a legislature (e.g. elected-never-sworn + a different seat).
      const row = rows.find((r) => r.district === m.district) || rows[0];
      const district = m.district ?? row?.district;
      if (!district) continue;
      (byDistrict[district] ||= []).push({
        name: m.name,
        party: row?.party && row.party !== '?' ? row.party : partyFor(m, leg, chamber),
        start: row?.start ?? null,
        end: row?.end ?? null,
        neverSworn: row?.neverSworn || false,
        note: row?.note || '',
        freshman: m.freshman,
        home: m.home,
        lrlId: m.lrlId,
      });
    }
    for (const list of Object.values(byDistrict)) {
      // Never-sworn electees first (they won the general election), then by start date.
      list.sort((a, b) => (b.neverSworn - a.neverSworn) || String(a.start || '9999').localeCompare(String(b.start || '9999')));
    }
    out[year] = { legislature: leg, districts: byDistrict };
  }
  return out;
}

const generated = new Date().toISOString();
for (const [chamber, file, label] of [['H', 'house', 'Texas House'], ['S', 'senate', 'Texas Senate']]) {
  const data = {
    chamber: file,
    label,
    generated,
    source: 'Texas Legislative Reference Library, Texas Legislators: Past & Present (lrl.texas.gov)',
    sourceUrl: `${BASE}/lrlhome.cfm`,
    memberUrl: `${BASE}/memberDisplay.cfm?memberID=`,
    years: build(chamber),
  };
  writeFileSync(join(OUT, `${file}.json`), JSON.stringify(data));
  const latest = data.years[electionForLegislature(newest)];
  console.log(`${file}.json: ${Object.keys(data.years).length} election years; latest has ${Object.keys(latest.districts).length} districts`);
}
