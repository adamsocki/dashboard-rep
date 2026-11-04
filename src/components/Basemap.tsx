import { memo, useEffect, useMemo, useState } from 'react';
import type { GeoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { loadBasemap } from '../lib/data';

type Layers = Partial<Record<'context' | 'water' | 'places' | 'roads', Topology>>;

/** Loads basemap layers once the basemap is first switched on. */
export function useBasemap(enabled: boolean): Layers {
  const [layers, setLayers] = useState<Layers>({});
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    for (const name of ['context', 'water', 'places', 'roads'] as const) {
      loadBasemap(name)
        .then((t) => live && setLayers((l) => (l[name] ? l : { ...l, [name]: t })))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [enabled]);
  return layers;
}

function layerPath(path: GeoPath, topo: Topology | undefined, object: string): string {
  const obj = topo?.objects[object] as GeometryCollection | undefined;
  if (!topo || !obj) return '';
  return path(feature(topo, obj)) || '';
}

/** Land, neighbours, city limits and water — drawn beneath the districts. */
export const BasemapUnder = memo(function BasemapUnder({ layers, path, texas }: { layers: Layers; path: GeoPath; texas: string }) {
  const d = useMemo(
    () => ({
      states: layerPath(path, layers.context, 'states'),
      mexico: layerPath(path, layers.context, 'mexico'),
      places: layerPath(path, layers.places, 'places'),
      lakes: layerPath(path, layers.water, 'lakes'),
      rivers: layerPath(path, layers.water, 'rivers'),
    }),
    [layers, path],
  );
  return (
    <g className="basemap" aria-hidden="true">
      <path className="bm-neighbor" d={d.states} />
      <path className="bm-neighbor" d={d.mexico} />
      <path className="bm-land" d={texas} />
      <path className="bm-city" d={d.places} />
      <path className="bm-lake" d={d.lakes} />
      <path className="bm-river" d={d.rivers} />
    </g>
  );
});

/** Highways — drawn above the district fills so they stay visible at any opacity. */
export const BasemapRoads = memo(function BasemapRoads({ layers, path, k }: { layers: Layers; path: GeoPath; k: number }) {
  const d = useMemo(
    () => ({
      primary: layerPath(path, layers.roads, 'primary'),
      secondary: layerPath(path, layers.roads, 'secondary'),
    }),
    [layers, path],
  );
  return (
    <g className="basemap-roads" aria-hidden="true">
      {k >= 2.2 && <path className="bm-road-2" d={d.secondary} />}
      <path className="bm-road-1" d={d.primary} />
    </g>
  );
});

/** Neighbouring-area names at fixed positions (lon, lat). */
export const CONTEXT_LABELS: { name: string; at: [number, number]; water?: boolean }[] = [
  { name: 'MEXICO', at: [-102.6, 27.6] },
  { name: 'NEW MEXICO', at: [-105.2, 34.9] },
  { name: 'OKLAHOMA', at: [-97.6, 35.3] },
  { name: 'LOUISIANA', at: [-93.05, 31.9] },
  { name: 'ARKANSAS', at: [-93.2, 34.0] },
  { name: 'Gulf of Mexico', at: [-94.3, 27.6], water: true },
];
