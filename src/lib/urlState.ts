import { CHAMBERS, ELECTION_YEARS, CURRENT_ELECTION_YEAR } from './plans';
import type { ChamberId, Mode } from './types';

export interface ViewState {
  chamber: ChamberId;
  mode: Mode;
  year: number;
  colorBy: ColorBy;
  district: number | null;
  basemap: boolean;
  /** district fill opacity 0–1 */
  opacity: number;
  /** pending election year: show boundaries only, or live (unofficial) results */
  results: 'pending' | 'live';
  /** compare with an earlier election: a year, or 'prev' for the election before `year`; null = off */
  compare: Compare;
}

export type Compare = number | 'prev' | null;

/** Party = who holds the seat; margin = how close the race was; none = outlines only. */
export type ColorBy = 'party' | 'margin' | 'none';

export const DEFAULT_OPACITY = 0.75;

export const DEFAULT_STATE: ViewState = {
  chamber: 'house',
  mode: 'current',
  year: CURRENT_ELECTION_YEAR,
  colorBy: 'party',
  district: null,
  basemap: true,
  opacity: 0.75,
  results: 'pending',
  compare: null,
};

/** Baseline year for a comparison, or null when there's no earlier election to compare with. */
export function compareFrom(year: number, compare: Compare): number | null {
  if (compare === null) return null;
  if (compare === 'prev') return ELECTION_YEARS[ELECTION_YEARS.indexOf(year) - 1] ?? null;
  return compare < year && ELECTION_YEARS.includes(compare) ? compare : null;
}

/** Keep a fixed baseline only while it's still earlier than the year shown; otherwise compare with the previous election. */
export function normalizeCompare(year: number, compare: Compare): Compare {
  if (compare === null || compare === 'prev') return compare;
  return compare < year ? compare : 'prev';
}

export function parseHash(hash: string): ViewState {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const chamber = CHAMBERS.includes(p.get('chamber') as ChamberId) ? (p.get('chamber') as ChamberId) : DEFAULT_STATE.chamber;
  const mode: Mode = p.get('mode') === 'historical' ? 'historical' : 'current';
  const y = Number(p.get('year'));
  const year = mode === 'current' ? CURRENT_ELECTION_YEAR : ELECTION_YEARS.includes(y) ? y : CURRENT_ELECTION_YEAR;
  const d = Number(p.get('district'));
  const op = p.get('opacity');
  const c = p.get('compare');
  const compare: Compare = c === 'prev' ? 'prev' : c && ELECTION_YEARS.includes(Number(c)) ? normalizeCompare(year, Number(c)) : null;
  const opacity = op !== null && /^\d{1,3}$/.test(op) ? Math.min(100, Number(op)) / 100 : DEFAULT_STATE.opacity;
  return {
    chamber,
    mode,
    year,
    colorBy: p.get('color') === 'none' ? 'none' : p.get('color') === 'margin' ? 'margin' : 'party',
    district: Number.isInteger(d) && d > 0 ? d : null,
    basemap: p.get('basemap') !== '0',
    opacity,
    results: p.get('results') === 'live' ? 'live' : 'pending',
    compare,
  };
}

export function toHash(s: ViewState): string {
  const p = new URLSearchParams();
  p.set('chamber', s.chamber);
  p.set('mode', s.mode);
  if (s.mode === 'historical') p.set('year', String(s.year));
  if (s.colorBy !== 'party') p.set('color', s.colorBy);
  if (s.district) p.set('district', String(s.district));
  if (!s.basemap) p.set('basemap', '0');
  if (s.opacity !== DEFAULT_STATE.opacity) p.set('opacity', String(Math.round(s.opacity * 100)));
  if (s.results === 'live') p.set('results', 'live');
  if (s.compare !== null) p.set('compare', String(s.compare));
  return '#' + p.toString();
}
