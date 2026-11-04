#!/usr/bin/env node
// Sanity checks for the generated data. Exits non-zero on any failure.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const config = JSON.parse(readFileSync(join(ROOT, 'config', 'plans.json'), 'utf8'));
const errors = [];
const ok = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => errors.push(msg);

console.log('Boundaries');
for (const [id, plan] of Object.entries(config.plans)) {
  const p = join(DATA, 'boundaries', `${id}.json`);
  if (!existsSync(p)) { fail(`${id}: missing boundary file`); continue; }
  const topo = JSON.parse(readFileSync(p, 'utf8'));
  const ds = topo.objects.districts.geometries.map((g) => g.properties.d).sort((a, b) => a - b);
  const expected = Array.from({ length: plan.districts }, (_, i) => i + 1);
  if (JSON.stringify(ds) !== JSON.stringify(expected)) fail(`${id}: districts are not exactly 1..${plan.districts}`);
  else ok(`${id}: districts 1..${plan.districts}`);
}

console.log('Members');
const expectedTotals = {
  // Party totals after each general election (first member seated per district).
  house: { 2002: { R: 88, D: 62 }, 2010: { R: 101, D: 49 }, 2018: { R: 83, D: 67 }, 2024: { R: 88, D: 62 } },
  senate: { 2020: { R: 18, D: 13 }, 2024: { R: 20, D: 11 } },
  congress: { 2002: { R: 15, D: 17 }, 2004: { R: 21, D: 11 }, 2012: { R: 24, D: 12 }, 2024: { R: 25, D: 13 } },
};
for (const chamber of ['house', 'senate', 'congress']) {
  const data = JSON.parse(readFileSync(join(DATA, 'members', `${chamber}.json`), 'utf8'));
  for (const year of config.electionYears) {
    const plan = config.chambers[chamber].years[year];
    const n = config.plans[plan].districts;
    const roster = data.years[year]?.districts;
    if (config.pendingElectionYears.includes(year)) {
      if (roster) fail(`${chamber} ${year}: pending year should have no roster`);
      continue;
    }
    if (!roster) { fail(`${chamber} ${year}: no roster`); continue; }
    const missing = [];
    for (let d = 1; d <= n; d++) if (!roster[d]?.length) missing.push(d);
    const extra = Object.keys(roster).filter((d) => Number(d) > n || Number(d) < 1);
    if (missing.length) fail(`${chamber} ${year}: no member for districts ${missing.join(', ')}`);
    if (extra.length) fail(`${chamber} ${year}: districts not in ${plan}: ${extra.join(', ')}`);
    const noDates = Object.values(roster).flat().filter((m) => !m.start && !m.neverSworn);
    if (noDates.length) fail(`${chamber} ${year}: ${noDates.length} members without a start date`);
    const counts = {};
    for (const list of Object.values(roster)) counts[list[0].party] = (counts[list[0].party] || 0) + 1;
    const want = expectedTotals[chamber][year];
    if (want && Object.entries(want).some(([p, c]) => counts[p] !== c)) {
      fail(`${chamber} ${year}: party totals ${JSON.stringify(counts)} != expected ${JSON.stringify(want)}`);
    }
    if (!missing.length && !extra.length) ok(`${chamber} ${year} (${plan}): ${n} seats ${JSON.stringify(counts)}${want ? ' matches known totals' : ''}`);
  }
}

console.log('Results');
// Districts the SOS archive has no race for (and TLC has no data for that year).
const KNOWN_GAPS = { house: { 2010: [36, 39, 40] } };
const surname = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/,? (jr|sr|ii|iii|iv)\.?$/g, '').replace(/[^a-z ]/g, '').trim().split(' ').pop();
const warnings = [];
for (const chamber of ['house', 'senate', 'congress']) {
  const path = join(DATA, 'members', `results-${chamber}.json`);
  if (!existsSync(path)) { fail(`results-${chamber}.json missing (run npm run data:history)`); continue; }
  const res = JSON.parse(readFileSync(path, 'utf8'));
  const roster = JSON.parse(readFileSync(join(DATA, 'members', `${chamber}.json`), 'utf8'));
  for (const year of config.electionYears) {
    if (config.pendingElectionYears.includes(year)) continue;
    const plan = config.chambers[chamber].years[year];
    const n = config.plans[plan].districts;
    const races = res.years[year]?.districts;
    if (!races) {
      // The newest certified year waits on TLC's data release; anything older is a real gap.
      if (year === config.currentElectionYear) warnings.push(`${chamber} ${year}: no results yet (run npm run data:history once TLC posts them)`);
      else fail(`${chamber} ${year}: no results`);
      continue;
    }
    const extra = Object.keys(races).filter((d) => Number(d) < 1 || Number(d) > n);
    if (extra.length) fail(`${chamber} ${year}: results for districts not in ${plan}: ${extra.join(', ')}`);
    const gaps = KNOWN_GAPS[chamber]?.[year] ?? [];
    // Every House/U.S. House seat is on the ballot; the Senate only after redistricting.
    const allUp = chamber !== 'senate' || year % 10 === 2;
    const missing = [];
    let partyMismatch = 0;
    for (let d = 1; d <= n; d++) {
      const r = races[d];
      if (!r) { if (allUp && !gaps.includes(d)) missing.push(d); continue; }
      const w = r.candidates.find((c) => c.winner);
      const m = roster.years[year]?.districts[d]?.[0];
      if (!w || !m) continue; // runoffs, vacancies
      if (w.party !== m.party) { partyMismatch++; warnings.push(`${chamber} ${year} ${d}: result ${w.name} (${w.party}) vs roster ${m.name} (${m.party})`); }
      else if (surname(w.name) !== surname(m.name) && !m.name.toLowerCase().includes(surname(w.name))) warnings.push(`${chamber} ${year} ${d}: name ${w.name} vs roster ${m.name}`);
    }
    if (missing.length) fail(`${chamber} ${year}: no result for districts ${missing.join(', ')}`);
    if (partyMismatch > 2) fail(`${chamber} ${year}: ${partyMismatch} winners' parties differ from the roster`);
    if (!missing.length && !extra.length) ok(`${chamber} ${year}: ${Object.keys(races).length} races (${res.years[year].source})${gaps.length ? `, known gaps ${gaps.join(', ')}` : ''}`);
  }
}
if (warnings.length) {
  console.log(`\n${warnings.length} result/roster difference(s) to review (party switches, special elections, name forms):`);
  for (const w of warnings) console.log(`  ! ${w}`);
}

if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log('\nAll data checks passed.');
