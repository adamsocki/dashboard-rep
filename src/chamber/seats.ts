import type { Legislator } from '../bills/filter';
import type { MemberFile } from '../lib/types';

export type ChamberCode = 'H' | 'S';
export const SEATS: Record<ChamberCode, number> = { H: 150, S: 31 };
export type PartyKey = 'D' | 'R' | 'other' | 'vacant';

export interface SeatMember {
  /** URL key: TLO code for the incoming legislature (bills snapshot), LRL id for past ones */
  key: string;
  name: string;
  party: string | null;
  /** Legislative Reference Library id: what committee lists use */
  lrlId: number | null;
  /** Texas Legislature Online code: what the bills page uses */
  tloId: string | null;
  start: string | null;
  end: string | null;
}

export interface Seat {
  district: number;
  /** who the dot stands for: the first sworn member of the term */
  member: SeatMember | null;
  /** everyone who held the seat during the term, in order (mid-term replacements after `member`) */
  all: SeatMember[];
  party: PartyKey;
}

const keyOf = (p: string | null): PartyKey => (p === 'D' || p === 'R' ? p : 'other');
const lrlFromUrl = (url: string | null): number | null => Number(/memberID=(\d+)/.exec(url ?? '')?.[1]) || null;

function seat(district: number, all: SeatMember[]): Seat {
  const member = all[0] ?? null;
  return { district, member, all, party: member ? keyOf(member.party) : 'vacant' };
}

/** Incoming legislature, from the bills snapshot roster (TLO codes). */
export function seatsFromSnapshot(legislators: Legislator[], chamber: ChamberCode): Seat[] {
  const byDistrict = new Map<number, SeatMember>();
  for (const l of legislators) {
    if (l.chamber !== chamber || !l.district) continue;
    byDistrict.set(l.district, { key: l.id, name: l.name, party: l.party, lrlId: lrlFromUrl(l.lrl_url), tloId: l.id, start: null, end: null });
  }
  return Array.from({ length: SEATS[chamber] }, (_, i) => {
    const m = byDistrict.get(i + 1);
    return seat(i + 1, m ? [m] : []);
  });
}

/** A past legislature, from the map's LRL roster for its election year. */
export function seatsFromRoster(file: MemberFile | null, electionYear: number, chamber: ChamberCode): Seat[] {
  const districts = file?.years[String(electionYear)]?.districts ?? {};
  return Array.from({ length: SEATS[chamber] }, (_, i) => {
    const all = (districts[String(i + 1)] ?? [])
      .filter((m) => !m.neverSworn)
      .map((m) => ({ key: String(m.lrlId ?? m.name), name: m.name, party: m.party, lrlId: m.lrlId ?? null, tloId: null, start: m.start, end: m.end }));
    return seat(i + 1, all);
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
