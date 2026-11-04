#!/usr/bin/env node
// Downloads the live 2026 general-election results (AP, via the Texas Tribune's public feed)
// and writes data/members/results-2026.json into public/ and, when it exists, dist/,
// so the running dashboard picks up new numbers without a rebuild.
//
//   node scripts/fetch-results.mjs                 # once
//   node scripts/fetch-results.mjs --watch         # every 60 s until stopped
//   node scripts/fetch-results.mjs --watch --interval 120
//   node scripts/fetch-results.mjs --watch --out /some/dir   # write only there (repeatable)
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FEED_URL, normalizeResults, summarize } from './lib/results.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'results-2026.json';
const args = process.argv.slice(2);
const outDirs = args.flatMap((a, n) => (a === '--out' && args[n + 1] ? [resolve(args[n + 1])] : []));
// --out replaces the defaults (public/ always, dist/ when built); every --out dir is created.
const TARGETS = outDirs.length ? outDirs : [join(ROOT, 'public', 'data', 'members'), join(ROOT, 'dist', 'data', 'members')];
const watch = args.includes('--watch');
const i = args.indexOf('--interval');
const interval = Math.max(60, i >= 0 ? Number(args[i + 1]) || 60 : 60);

let lastModified = null;
let last = null; // last good normalized results, re-stamped on 304s
const stamp = () => new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function writeAll(results) {
  const body = JSON.stringify(results);
  const dirs = outDirs.length ? TARGETS : TARGETS.filter((d, n) => n === 0 || existsSync(d));
  for (const d of dirs) mkdirSync(d, { recursive: true });
  return dirs.map((d) => writeAtomic(d, body));
}

function writeAtomic(dir, body) {
  const path = join(dir, FILE);
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, path);
  return path;
}

async function once() {
  const headers = { 'User-Agent': 'texas-districts-dashboard (personal, local)', 'Accept-Encoding': 'gzip' };
  if (lastModified) headers['If-Modified-Since'] = lastModified;
  const res = await fetch(FEED_URL, { headers });
  if (res.status === 304 && last) {
    // Feed unchanged: refresh `checked` so the page knows the watcher is still alive.
    last.checked = new Date().toISOString();
    writeAll(last);
    console.log(`${stamp()} unchanged (feed ${new Date(lastModified).toLocaleTimeString()})`);
    return;
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from results feed`);
  const feed = await res.json();
  const lm = res.headers.get('last-modified');
  // Throws on a malformed feed, so the last good file stays in place.
  const results = normalizeResults(feed, {
    generated: new Date().toISOString(),
    sourceLastModified: lm ? new Date(lm).toISOString() : null,
  });
  results.checked = results.generated;
  const wrote = writeAll(results);
  last = results;
  lastModified = lm;
  console.log(`${stamp()} ${summarize(results)}  -> ${wrote.length} file${wrote.length > 1 ? 's' : ''}`);
}

if (!watch) {
  await once();
} else {
  console.log(`Watching ${FEED_URL} every ${interval}s (Ctrl-C to stop)`);
  for (;;) {
    try {
      await once();
    } catch (e) {
      console.error(`${stamp()} error: ${e.message} (keeping the last good file)`);
    }
    await new Promise((r) => setTimeout(r, interval * 1000));
  }
}
