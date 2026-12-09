import type { DotPlace } from './chart';
import type { PartyKey, Seat } from './seats';

export interface RosterRow {
  district: number;
  /** member key for selecting; null for an empty seat */
  key: string | null;
  name: string;
  party: PartyKey;
  /** committee role when a committee is shown */
  role: string;
  /** mid-term replacements, in order */
  later: string[];
}

/**
 * The member list under the chart: every seat by district, or (with a committee) only the seats
 * in its block, in block order. `query` matches any name that held the seat, or the district number.
 */
export function rosterRows(seats: Seat[], places: Map<number, DotPlace>, committee: boolean, query = ''): RosterRow[] {
  const q = query.trim().toLowerCase();
  const order = (s: Seat) => places.get(s.district)?.order ?? -1;
  return seats
    .filter((s) => !committee || order(s) >= 0)
    .sort((a, b) => (committee ? order(a) - order(b) : a.district - b.district))
    .map((s) => ({
      district: s.district,
      key: s.member?.key ?? null,
      name: s.member?.name ?? 'No member listed',
      party: s.party,
      role: places.get(s.district)?.role ?? '',
      later: s.all.slice(1).map((m) => m.name),
    }))
    .filter((r) => !q || String(r.district) === q || [r.name, ...r.later].some((n) => n.toLowerCase().includes(q)));
}
