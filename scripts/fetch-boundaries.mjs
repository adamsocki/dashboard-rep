#!/usr/bin/env node
// Downloads official district shapefiles for every plan in config/plans.json and
// converts them to simplified WGS84 TopoJSON in public/data/boundaries/.
//
// Each download is extracted into its own fresh directory under data-raw/ (gitignored)
// and only ever read by mapshaper; nothing from a download is executed.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
const OUT = join(ROOT, 'public', 'data', 'boundaries');
const MAPSHAPER = join(ROOT, 'node_modules', '.bin', 'mapshaper');
const config = JSON.parse(readFileSync(join(ROOT, 'config', 'plans.json'), 'utf8'));
const force = process.argv.includes('--force');
const only = process.argv.filter((a) => /^PLAN|^CD/.test(a));

mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });

async function download(url, dest) {
  if (existsSync(dest) && statSync(dest).size > 0 && !force) return;
  console.log(`  downloading ${url}`);
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'tx-districts-dashboard/0.1 (data build)' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

/** Pick the plain shapefile zip from a TLC Capitol Data Portal package. */
export function pickTlcShapefile(resources) {
  const zips = resources.filter((r) => /\.zip$/i.test(r.name) && !/blk|kml|all_files/i.test(r.name));
  return (
    zips.find((r) => /^plan[hsc]\d+\.zip$/i.test(r.name)) ||
    zips.find((r) => /_shapefile\.zip$/i.test(r.name)) ||
    null
  );
}

async function tlcInfo(pkg) {
  const res = await fetch(`https://data.capitol.texas.gov/api/3/action/package_show?id=${pkg}`);
  if (!res.ok) throw new Error(`CKAN ${res.status} for ${pkg}`);
  const body = await res.json();
  if (!body.success) throw new Error(`CKAN package ${pkg} not found`);
  const resource = pickTlcShapefile(body.result.resources);
  if (!resource) throw new Error(`No shapefile resource in ${pkg}`);
  return { url: resource.url, notes: (body.result.notes || '').trim() };
}

function findShp(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) found.push(...findShp(p));
    else if (/\.shp$/i.test(name)) found.push(p);
  }
  return found;
}

function detectField(shp) {
  const text = spawnInfo(shp);
  const fields = [...text.matchAll(/^\s([A-Za-z0-9_]+)\s+\|/gm)].map((m) => m[1]).filter((f) => f !== 'Field');
  const hit = fields.find((f) => /^district$/i.test(f)) || fields.find((f) => /^dist(rict)?_?(id|num|no)?$/i.test(f));
  if (!hit) throw new Error(`Could not find district field in ${shp}: ${fields.join(', ')}`);
  return hit;
}

// mapshaper writes -info output to stderr, so merge streams.
function spawnInfo(shp) {
  try {
    return execFileSync('sh', ['-c', '"$0" "$1" -info 2>&1', MAPSHAPER, shp], { encoding: 'utf8' });
  } catch (e) {
    return String(e.stdout || '');
  }
}

function convert({ shp, field, filter, assumeCrs, out, objectName = 'districts', extra = [] }) {
  const args = [shp];
  if (assumeCrs) args.push('-proj', `init=${assumeCrs}`);
  if (filter) args.push('-filter', filter);
  args.push(
    '-proj', 'wgs84',
    '-each', `d = Number(${field})`,
    '-filter-fields', 'd',
    '-dissolve', 'd', // merge multi-record districts (some files split islands)
    '-simplify', '6%', 'keep-shapes',
    '-clean',
    '-rename-layers', objectName,
    ...extra,
    '-o', out, 'format=topojson', 'quantization=100000', 'force',
  );
  execFileSync(MAPSHAPER, args, { stdio: ['ignore', 'inherit', 'inherit'] });
}

async function buildPlan(id, plan) {
  const out = join(OUT, `${id}.json`);
  if (existsSync(out) && !force) {
    console.log(`${id}: exists (use --force to rebuild)`);
    return { id, notes: null };
  }
  console.log(`${id}:`);
  const dir = join(RAW, id);
  let url = plan.source.url;
  let notes = null;
  if (plan.source.type === 'tlc') ({ url, notes } = await tlcInfo(plan.source.package));
  if (notes) console.log(`  portal notes: ${notes}`);
  mkdirSync(dir, { recursive: true });
  const zip = join(dir, 'source.zip');
  await download(url, zip);
  const ex = join(dir, 'extracted');
  rmSync(ex, { recursive: true, force: true });
  mkdirSync(ex);
  execFileSync('unzip', ['-q', '-o', zip, '-d', ex]);
  const shps = findShp(ex);
  if (shps.length !== 1) throw new Error(`${id}: expected 1 .shp, found ${shps.length}`);
  const field = plan.source.field || detectField(shps[0]);
  convert({ shp: shps[0], field, filter: plan.source.filter, assumeCrs: plan.source.assumeCrs, out });
  const topo = JSON.parse(readFileSync(out, 'utf8'));
  const n = topo.objects.districts.geometries.length;
  if (n !== plan.districts) throw new Error(`${id}: expected ${plan.districts} districts, got ${n}`);
  console.log(`  ✓ ${n} districts, ${(statSync(out).size / 1024).toFixed(0)} KB`);
  return { id, notes };
}

async function buildCounties() {
  const out = join(OUT, 'tx-counties.json');
  if (existsSync(out) && !force) return console.log('counties: exists');
  console.log('counties:');
  const dir = join(RAW, 'counties');
  mkdirSync(dir, { recursive: true });
  const zip = join(dir, 'source.zip');
  await download(config.counties.url, zip);
  const ex = join(dir, 'extracted');
  rmSync(ex, { recursive: true, force: true });
  mkdirSync(ex);
  execFileSync('unzip', ['-q', '-o', zip, '-d', ex]);
  const [shp] = findShp(ex);
  execFileSync(MAPSHAPER, [
    shp, '-filter', config.counties.filter, '-proj', 'wgs84',
    '-each', 'name = NAME', '-filter-fields', 'name',
    '-simplify', '8%', 'keep-shapes', '-clean', '-rename-layers', 'counties',
    '-dissolve', '+', 'name=state',
    '-o', out, 'format=topojson', 'quantization=100000', 'target=*', 'force',
  ], { stdio: ['ignore', 'inherit', 'inherit'] });
  console.log(`  ✓ ${(statSync(out).size / 1024).toFixed(0)} KB`);
}

const metaPath = join(OUT, 'plans-meta.json');
const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};
const ids = Object.keys(config.plans).filter((id) => !only.length || only.includes(id));
let failed = 0;
for (const id of ids) {
  try {
    const { notes } = await buildPlan(id, config.plans[id]);
    if (notes) meta[id] = { ...(meta[id] || {}), portalNotes: notes };
  } catch (e) {
    failed++;
    console.error(`  ✗ ${id}: ${e.message}`);
  }
}
await buildCounties();
writeFileSync(metaPath, JSON.stringify(meta, null, 2));
if (failed) {
  console.error(`${failed} plan(s) failed`);
  process.exit(1);
}
