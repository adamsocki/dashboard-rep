import { geoConicConformal, geoPath, type GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { countOverlap, encodeId, type Overlap } from './compare';

/** Map size in SVG user units. */
export const W = 1000;
export const H = 940;

export type DistrictFeature = Feature<Geometry, { d: number }>;

export function makeProjection(): GeoProjection {
  // Texas-centred Lambert conformal conic (similar to the TLC's own projection).
  // Fit to points sampled along Texas's lon/lat bounding box. (A Polygon would need clockwise
  // winding to mean "inside" on the sphere; points sidestep that, and sampling the edges covers
  // the curved parallels of the conic projection.)
  const pts: [number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const lon = -106.65 + (i / 20) * (106.65 - 93.5);
    pts.push([lon, 25.84], [lon, 36.5]);
  }
  const outline = { type: 'MultiPoint' as const, coordinates: pts };
  return geoConicConformal().parallels([27.5, 35]).rotate([100, 0]).fitExtent([[12, 12], [W - 12, H - 12]], outline);
}

export function districtFeatures(topo: Topology): DistrictFeature[] {
  const fc = feature(topo, topo.objects.districts as GeometryCollection<{ d: number }>) as unknown as FeatureCollection<Geometry, { d: number }>;
  return fc.features;
}

/** Canvas scale for the overlap count: 2× the map gives small urban districts enough pixels. */
const SCALE = 2;
const overlapCache = new Map<string, Overlap>();

/**
 * Land overlap between two plans: draw each plan's districts as id colors on an offscreen canvas and
 * count pixel pairs. Area is in the map projection (conformal, so close to true area across Texas).
 * Cached per plan pair, so live result updates don't redo it.
 */
export function planOverlap(key: string, fromTopo: Topology, toTopo: Topology): Overlap | null {
  const hit = overlapCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const path = geoPath(makeProjection(), ctx);
  const draw = (topo: Topology) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    for (const f of districtFeatures(topo)) {
      const [r, g, b] = encodeId(f.properties.d);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      path(f);
      ctx.fill();
    }
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const to = draw(toTopo);
  const from = draw(fromTopo);
  const out = countOverlap(to, from);
  overlapCache.set(key, out);
  return out;
}
