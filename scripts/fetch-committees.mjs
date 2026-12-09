#!/usr/bin/env node
// Builds public/data/committees/<legislature>.json (78th..newest) from the Texas Legislative Reference Library.
// Members are keyed by LRL member id, the same id as public/data/members/{house,senate}.json.
//   npm run data:committees                 # cached pages in data-raw/lrl-committees
//   npm run data:committees -- --refresh    # re-download the newest legislature's pages
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCommitteeList, parseCommitteeMembers } from './lib/committees.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw', 'lrl-committees');
const OUT = join(ROOT, 'public', 'data', 'committees');
const LRL = 'https://lrl.texas.gov/committees';
const UA = 'tx-districts-dashboard/0.1 (data build)';
const config = JSON.parse(readFileSync(join(ROOT, 'config', 'plans.json'), 'utf8'));
const legs = config.electionYears.map((y) => (y - 1846) / 2); // 2002 -> 78th ... 2026 -> 90th
const newest = Math.max(...legs);
const refresh = process.argv.includes('--refresh');
mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cached(file, url, force) {
  const path = join(RAW, file);
  if (!force && existsSync(path) && statSync(path).size > 1000) return readFileSync(path, 'utf8');
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      const text = await res.text();
      writeFileSync(path, text);
      await sleep(300);
      return text;
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}

for (const leg of legs) {
  const force = refresh && leg === newest;
  // LRL falls back to the latest legislature's list when asked for one with no committees yet; keep only this one's.
  const list = parseCommitteeList(await cached(`list-${leg}.html`, `${LRL}/cmtes.cfm?from=session&session=${leg}`, force))
    .filter((c) => c.session.startsWith(`${leg}-`));
  if (!list.length) {
    console.log(`${leg}: no committees listed yet, skipped`);
    continue;
  }
  const committees = [];
  for (const c of list) {
    const url = `${LRL}/cmtesDisplay.cfm?cmteID=${c.id}&session=${c.session}`;
    const members = parseCommitteeMembers(await cached(`${c.session}-${c.id}.html`, url, force));
    committees.push({ id: c.id, chamber: c.chamber, name: c.name, url, members });
  }
  writeFileSync(join(OUT, `${leg}.json`), JSON.stringify({
    legislature: leg,
    generated: new Date().toISOString(),
    source: 'Texas Legislative Reference Library, committees',
    sourceUrl: `${LRL}/cmtes.cfm?from=session&session=${leg}`,
    committees,
  }) + '\n');
  const n = (ch) => committees.filter((x) => x.chamber === ch).length;
  const empty = committees.filter((x) => !x.members.length).length;
  console.log(`${leg}: ${n('H')} House + ${n('S')} Senate committees${empty ? `, ${empty} with no members listed` : ''}`);
}
