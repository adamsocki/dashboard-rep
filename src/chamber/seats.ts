import type { Legislator } from '../bills/filter';

export type ChamberCode = 'H' | 'S';
export const SEATS: Record<ChamberCode, number> = { H: 150, S: 31 };
export type PartyKey = 'D' | 'R' | 'other' | 'vacant';

export interface Seat {
  district: number;
  member: Legislator | null;
  party: PartyKey;
}

const keyOf = (p: string | null): PartyKey => (p === 'D' || p === 'R' ? p : 'other');

/** One seat per district, 1..N. A district nobody in the roster holds is 'vacant'. */
export function buildSeats(legislators: Legislator[], chamber: ChamberCode): Seat[] {
  const byDistrict = new Map<number, Legislator>();
  for (const l of legislators) if (l.chamber === chamber && l.district) byDistrict.set(l.district, l);
  return Array.from({ length: SEATS[chamber] }, (_, i) => {
    const member = byDistrict.get(i + 1) ?? null;
    return { district: i + 1, member, party: member ? keyOf(member.party) : 'vacant' };
  });
}

/** Members the source couldn't place in a district: listed under the chart, not drawn. */
export const unplaced = (legislators: Legislator[], chamber: ChamberCode): Legislator[] =>
  legislators.filter((l) => l.chamber === chamber && !l.district);

const RANK: Record<PartyKey, number> = { D: 0, other: 1, vacant: 2, R: 3 };

/** Chart order, left to right: Democrats, others, empty seats, Republicans; by district inside each. */
export const chartOrder = (seats: Seat[]): Seat[] =>
  [...seats].sort((a, b) => RANK[a.party] - RANK[b.party] || a.district - b.district);

export function partyCounts(seats: Seat[]): Record<PartyKey, number> {
  const out: Record<PartyKey, number> = { D: 0, R: 0, other: 0, vacant: 0 };
  for (const s of seats) out[s.party]++;
  return out;
}
