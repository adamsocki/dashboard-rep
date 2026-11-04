#!/usr/bin/env node
// Builds a self-hosted vector basemap (no tile server) into public/data/boundaries/basemap-*.json:
//   context  neighbouring states + Mexico (land around Texas)
//   water    lakes/reservoirs and rivers (Natural Earth 10m)
//   places   incorporated city/town limits (Census cartographic boundaries)
//   roads    primary (interstates/freeways) + secondary (US/state highways) roads (Census TIGER)
//   labels   city name points with population for zoom-dependent labelling (Natural Earth)
// Downloads go to data-raw/basemap/<name>/ and are only read by mapshaper.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw', 'basemap');
const OUT = join(ROOT, 'public', 'data', 'boundaries');
const TMP = join(RAW, '_work');
const MAPSHAPER = join(ROOT, 'node_modules', '.bin', 'mapshaper');
const force = process.argv.includes('--force');
const BBOX = '-107.9,24.6,-92.2,37.4'; // Texas plus a margin for context
const NE = 'https://naciscdn.org/naturalearth/10m';
const CB = 'https://www2.census.gov/geo/tiger';

const SOURCES = {
  states: `${CB}/GENZ2024/shp/cb_2024_us_state_500k.zip`,
  countries: `${NE}/cultural/ne_10m_admin_0_countries.zip`,
  lakes: `${NE}/physical/ne_10m_lakes.zip`,
  lakesNA: `${NE}/physical/ne_10m_lakes_north_america.zip`,
  rivers: `${NE}/physical/ne_10m_rivers_lake_centerlines.zip`,
  riversNA: `${NE}/physical/ne_10m_rivers_north_america.zip`,
  places: `${CB}/GENZ2024/shp/cb_2024_48_place_500k.zip`,
  roads: `${CB}/TIGER2024/PRISECROADS/tl_2024_48_prisecroads.zip`,
  populated: `${NE}/cultural/ne_10m_populated_places.zip`,
};
const POPEST = 'https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/cities/totals/sub-est2024.csv';

mkdirSync(RAW, { recursive: true });
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

async function shapefile(name) {
  const dir = join(RAW, name);
  const zip = join(dir, 'source.zip');
  mkdirSync(dir, { recursive: true });
  if (!existsSync(zip) || statSync(zip).size === 0 || force) {
    console.log(`  downloading ${SOURCES[name]}`);
    const res = await fetch(SOURCES[name], { headers: { 'User-Agent': 'tx-districts-dashboard/0.1 (data build)' } });
    if (!res.ok) throw new Error(`${res.status} for ${SOURCES[name]}`);
    writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
  }
  const ex = join(dir, 'extracted');
  rmSync(ex, { recursive: true, force: true });
  mkdirSync(ex);
  execFileSync('unzip', ['-q', '-o', zip, '-d', ex]);
  const shp = readdirSync(ex).filter((f) => f.endsWith('.shp'));
  if (shp.length !== 1) throw new Error(`${name}: expected one .shp, got ${shp.join(', ')}`);
  return join(ex, shp[0]);
}

const ms = (args) => execFileSync(MAPSHAPER, args[0].startsWith('-') ? args : ['-i', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
const tmp = (n) => join(TMP, `${n}.json`);
const out = (n) => join(OUT, `basemap-${n}.json`);
const kb = (p) => `${(statSync(p).size / 1024).toFixed(0)} KB`;

/** Combine GeoJSON layers into one TopoJSON file with one object per layer. */
function topo(name, layers, quantization = 1e5) {
  const files = layers.map(tmp);
  ms(['-i', ...files, 'combine-files', '-o', out(name), 'format=topojson', `quantization=${quantization}`, 'target=*', 'force']);
  console.log(`  ✓ basemap-${name}.json ${kb(out(name))}`);
}

console.log('context');
ms([await shapefile('states'), '-filter', "['NM','OK','AR','LA','KS','CO'].includes(STUSPS)", '-proj', 'wgs84',
  '-clip', `bbox=${BBOX}`, '-each', 'name = NAME', '-filter-fields', 'name', '-simplify', '10%', 'keep-shapes',
  '-o', tmp('states'), 'format=geojson']);
ms([await shapefile('countries'), '-filter', "ADM0_A3 == 'MEX'", '-clip', `bbox=${BBOX}`,
  '-each', "name = 'Mexico'", '-filter-fields', 'name', '-simplify', '20%', '-o', tmp('mexico'), 'format=geojson']);
topo('context', ['states', 'mexico']);

console.log('water');
for (const [src, n] of [['lakes', 'lakes1'], ['lakesNA', 'lakes2']]) {
  ms([await shapefile(src), '-clip', `bbox=${BBOX}`, '-each', 'name = name || ""', '-filter-fields', 'name',
    '-simplify', '40%', 'keep-shapes', '-o', tmp(n), 'format=geojson']);
}
for (const [src, n] of [['rivers', 'rivers1'], ['riversNA', 'rivers2']]) {
  ms([await shapefile(src), '-filter', "featurecla != 'Lake Centerline'", '-clip', `bbox=${BBOX}`,
    '-each', 'name = name || ""', '-filter-fields', 'name', '-simplify', '40%', '-o', tmp(n), 'format=geojson']);
}
ms(['-i', tmp('lakes1'), tmp('lakes2'), 'combine-files', '-merge-layers', 'force', '-rename-layers', 'lakes', '-o', tmp('lakes'), 'format=geojson']);
ms(['-i', tmp('rivers1'), tmp('rivers2'), 'combine-files', '-merge-layers', 'force', '-rename-layers', 'rivers', '-o', tmp('rivers'), 'format=geojson']);
topo('water', ['lakes', 'rivers']);

console.log('places');
// Incorporated places only (LSAD 25 city, 43 town, 47 village); drop very small ones.
ms([await shapefile('places'), '-filter', "['25','43','47'].includes(LSAD)", '-proj', 'wgs84',
  '-each', 'name = NAME', '-filter-fields', 'name', '-filter', 'this.area > 4000000',
  '-simplify', '12%', 'keep-shapes', '-o', tmp('places'), 'format=geojson']);
topo('places', ['places']);

console.log('roads');
const roads = await shapefile('roads');
for (const [mtfcc, n, pct] of [['S1100', 'primary', '15%'], ['S1200', 'secondary', '7%']]) {
  ms([roads, '-filter', `MTFCC == '${mtfcc}'`, '-proj', 'wgs84', '-each', 'c = 1', '-filter-fields', 'c',
    '-dissolve', 'c', '-simplify', pct, '-o', tmp(n), 'format=geojson']);
}
topo('roads', ['primary', 'secondary'], 50000);

console.log('labels');
// Texas: every incorporated place, labelled at an interior point, with Census 2024 population estimates.
const csvPath = join(RAW, 'popest', 'sub-est2024.csv');
mkdirSync(dirname(csvPath), { recursive: true });
if (!existsSync(csvPath) || force) {
  console.log(`  downloading ${POPEST}`);
  const res = await fetch(POPEST);
  if (!res.ok) throw new Error(`${res.status} for ${POPEST}`);
  writeFileSync(csvPath, Buffer.from(await res.arrayBuffer()));
}
const header = [];
const popByPlace = new Map();
for (const line of readFileSync(csvPath, 'latin1').split(/\r?\n/)) {
  const cols = line.split(',');
  if (!header.length) { header.push(...cols); continue; }
  const row = Object.fromEntries(header.map((h, i) => [h, cols[i]]));
  if (row.SUMLEV === '162' && row.STATE === '48') popByPlace.set(row.PLACE, Number(row.POPESTIMATE2024));
}
ms([await shapefile('places'), '-filter', "['25','43','47'].includes(LSAD)", '-proj', 'wgs84', '-points', 'inner',
  '-each', 'name = NAME, id = PLACEFP', '-filter-fields', 'name,id', '-o', tmp('txlabels'), 'format=geojson', 'precision=0.0001']);
const tx = JSON.parse(readFileSync(tmp('txlabels'), 'utf8')).features.map((f) => ({
  name: f.properties.name,
  pop: popByPlace.get(f.properties.id) ?? 0,
  lon: f.geometry.coordinates[0],
  lat: f.geometry.coordinates[1],
}));
const unmatched = tx.filter((p) => !p.pop).length;
// Neighbouring big cities for context (Natural Earth).
ms([await shapefile('populated'), '-filter', "ADM0_A3 != 'USA' || ADM1NAME != 'Texas'", '-clip', `bbox=${BBOX}`,
  '-filter', 'POP_MAX > 300000', '-each', 'name = NAME, pop = POP_MAX', '-filter-fields', 'name,pop',
  '-o', tmp('nearby'), 'format=geojson', 'precision=0.0001']);
const nearby = JSON.parse(readFileSync(tmp('nearby'), 'utf8')).features.map((f) => ({
  name: f.properties.name, pop: f.properties.pop, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], outside: true,
}));
const points = [...tx, ...nearby].sort((a, b) => b.pop - a.pop);
writeFileSync(out('labels'), JSON.stringify({
  source: 'U.S. Census Bureau 2024 city population estimates + cartographic place boundaries; Natural Earth for nearby cities',
  places: points,
}));
console.log(`  ✓ basemap-labels.json ${points.length} places (${unmatched} without a population match) ${kb(out('labels'))}`);

rmSync(TMP, { recursive: true, force: true });
