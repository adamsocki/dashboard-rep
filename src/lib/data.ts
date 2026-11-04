import type { Topology } from 'topojson-specification';
import type { ChamberId, HistoryFile, MemberFile, ResultsFile } from './types';

const base = import.meta.env.BASE_URL;
const cache = new Map<string, Promise<unknown>>();

function getJson<T>(path: string): Promise<T> {
  if (!cache.has(path)) {
    const p = fetch(base + path).then((r) => {
      if (!r.ok) throw new Error(`${r.status} loading ${path}`);
      return r.json();
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path) as Promise<T>;
}

export const loadPlan = (plan: string) => getJson<Topology>(`data/boundaries/${plan}.json`);
export const loadCounties = () => getJson<Topology>('data/boundaries/tx-counties.json');
export const loadMembers = (chamber: ChamberId) => getJson<MemberFile>(`data/members/${chamber}.json`);
/** Certified results for every past general election (scripts/fetch-history.mjs). */
export const loadHistory = (chamber: ChamberId) => getJson<HistoryFile>(`data/members/results-${chamber}.json`);
export const loadPlanMeta = () => getJson<Record<string, { portalNotes?: string }>>('data/boundaries/plans-meta.json');

export interface CityLabel {
  name: string;
  pop: number;
  lon: number;
  lat: number;
  outside?: boolean;
}
export const loadBasemap = (layer: 'context' | 'water' | 'places' | 'roads') => getJson<Topology>(`data/boundaries/basemap-${layer}.json`);
export const loadCityLabels = () => getJson<{ source: string; places: CityLabel[] }>('data/boundaries/basemap-labels.json');

/**
 * Live results file, re-read on every call (no cache) so polling sees new numbers.
 * Resolves to null when the scraper hasn't written it yet.
 */
export async function loadResults(): Promise<ResultsFile | null> {
  const r = await fetch(base + 'data/members/results-2026.json', { cache: 'no-cache' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} loading live results`);
  return r.json();
}
