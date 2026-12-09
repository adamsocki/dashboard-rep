#!/usr/bin/env node
// Builds public/data/committees.json from Texas Legislature Online committee membership pages.
// Uses whatever session TLO currently lists (89R until the 90th Legislature names committees).
//   npm run data:committees            # uses cached pages in data-raw/tlo
//   npm run data:committees -- --refresh
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCommitteeList, parseCommitteeMembers } from './lib/committees.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw', 'tlo');
const OUT = join(ROOT, 'public', 'data', 'committees.json');
const ROSTER = join(ROOT, 'public', 'data', 'bills-90R.json');
const TLO = 'https://capitol.texas.gov/Committees';
const UA = 'tx-districts-dashboard/0.1 (data build)';
const refresh = process.argv.includes('--refresh');
mkdirSync(RAW, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cached(file, url) {
  const path = join(RAW, file);
  if (!refresh && existsSync(path) && statSync(path).size > 1000) return readFileSync(path, 'utf8');
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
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

const committees = [];
const sessions = new Set();
for (const chamber of ['H', 'S']) {
  const list = parseCommitteeList(await cached(`list-${chamber}.html`, `${TLO}/CommitteesMbrs.aspx?Chamber=${chamber}`));
  if (!list.length) throw new Error(`No committees found for chamber ${chamber}; TLO page layout may have changed`);
  for (const { code, name, session } of list) {
    sessions.add(session);
    const url = `${TLO}/MembershipCmte.aspx?LegSess=${session}&CmteCode=${code}`;
    const { appointed, members } = parseCommitteeMembers(await cached(`${session}-${code}.html`, url));
    committees.push({ code, chamber, name, appointed, url, members });
  }
}
if (sessions.size !== 1) throw new Error(`Expected one session, got ${[...sessions].join(', ')}`);

const roster = new Set(JSON.parse(readFileSync(ROSTER, 'utf8')).legislators.map((l) => l.id));
const seats = committees.flatMap((c) => c.members);
const away = new Set(seats.filter((m) => !roster.has(m.id)).map((m) => m.id));
const noChair = committees.filter((c) => !c.members.some((m) => m.role === 'chair')).map((c) => c.code);

writeFileSync(OUT, JSON.stringify({
  session: [...sessions][0],
  generated: new Date().toISOString(),
  source: 'Texas Legislature Online, committee membership pages',
  sourceUrl: `${TLO}/Committees.aspx`,
  committees,
}, null, 1) + '\n');

const count = (ch) => committees.filter((c) => c.chamber === ch).length;
console.log(`Wrote ${OUT.replace(ROOT + '/', '')}: ${count('H')} House + ${count('S')} Senate committees, ${seats.length} seats.`);
console.log(`${away.size} committee members are not in the bills roster (not drawn on the chart).`);
if (noChair.length) console.log(`No chair listed: ${noChair.join(', ')}`);
