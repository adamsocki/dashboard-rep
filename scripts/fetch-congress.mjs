#!/usr/bin/env node
// Builds public/data/members/congress.json (Texas U.S. House delegation by election year)
// from the public-domain unitedstates/congress-legislators dataset.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { texasHouseByElection } from './lib/congress.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw', 'congress');
const OUT = join(ROOT, 'public', 'data', 'members');
const BASE = 'https://unitedstates.github.io/congress-legislators';
const config = JSON.parse(readFileSync(join(ROOT, 'config', 'plans.json'), 'utf8'));
const refresh = process.argv.includes('--refresh');
mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });

async function load(file) {
  const path = join(RAW, file);
  if (!existsSync(path) || statSync(path).size === 0 || refresh) {
    console.log(`downloading ${file}`);
    const res = await fetch(`${BASE}/${file}`);
    if (!res.ok) throw new Error(`${res.status} for ${file}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

const people = [...(await load('legislators-current.json')), ...(await load('legislators-historical.json'))];
const years = config.electionYears.filter((y) => !config.pendingElectionYears.includes(y));
const byYear = texasHouseByElection(people, years);
const data = {
  chamber: 'congress',
  label: 'U.S. House (Texas delegation)',
  generated: new Date().toISOString(),
  source: 'unitedstates/congress-legislators (public domain)',
  sourceUrl: 'https://github.com/unitedstates/congress-legislators',
  memberUrl: 'https://bioguide.congress.gov/search/bio/',
  years: Object.fromEntries(
    Object.entries(byYear).map(([year, districts]) => [year, { congress: (Number(year) - 1786) / 2, districts }]),
  ),
};
writeFileSync(join(OUT, 'congress.json'), JSON.stringify(data));
for (const [y, v] of Object.entries(data.years)) {
  const first = Object.values(v.districts).map((l) => l.find((m) => !m.special) || l[0]);
  const count = (p) => first.filter((m) => m.party === p).length;
  console.log(`${y} (${v.congress}th): ${Object.keys(v.districts).length} districts, ${count('R')}R ${count('D')}D`);
}
