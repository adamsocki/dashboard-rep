import { ELECTION_YEARS, isPending, planFor, planInfo } from './plans';
import { BANDS, isDecided, leader, marginBand, type Band } from './results';
import type { ChamberId, HistoryFile, Member, MemberFile, Mode, Party, RaceResult, ResultsFile } from './types';

export const todayIso = (): string => new Date().toISOString().slice(0, 10);

/** Member who won the general election (first in the sorted list). */
export function electedMember(list: Member[] | undefined): Member | null {
  return list && list.length ? list[0] : null;
}

/** Member serving on `today`, or null when the seat is vacant. */
export function servingMember(list: Member[] | undefined, today: string): Member | null {
  if (!list) return null;
  const serving = list.filter((m) => !m.neverSworn && m.start && m.start <= today && (!m.end || m.end > today));
  return serving.length ? serving[serving.length - 1] : null;
}

export interface Seat {
  district: number;
  member: Member | null;
  /** everyone who held the seat during that term, in order */
  all: Member[];
  party: Party | 'vacant' | 'pending';
  /** live results: the leader hasn't been called the winner yet */
  leading?: boolean;
  /** live results: seat isn't on this year's ballot (staggered Senate terms) */
  holdover?: boolean;
  /** race behind this seat: live 2026 results, or the certified result of the election it was won in */
  result?: RaceResult;
  /** election year of `result` (a Senate holdover's comes from two years earlier) */
  resultYear?: number;
  /** `result` is election-night (unofficial) */
  live?: boolean;
  /** the district's previous race on the same map, for swing; `redrawn` when the map changed in between */
  prev?: PrevRace | null;
}

export type PrevRace = { year: number; result: RaceResult; redrawn?: false } | { year: number; redrawn: true; result?: undefined };

/** Certified result for the election a seat was won in: that year's race, or (Senate) the race two years earlier. */
export function historyResult(history: HistoryFile | null, chamber: ChamberId, year: number, district: number): { year: number; result: RaceResult } | null {
  if (!history) return null;
  const r = history.years[String(year)]?.districts[String(district)];
  if (r) return { year, result: r };
  if (chamber === 'senate' && planFor(chamber, year - 2) === planFor(chamber, year)) {
    const p = history.years[String(year - 2)]?.districts[String(district)];
    if (p) return { year: year - 2, result: p };
  }
  return null;
}

/** The district's most recent race before `year` on the same plan (null if none; `redrawn` if the plan changed first). */
export function previousRace(history: HistoryFile | null, chamber: ChamberId, year: number, district: number): PrevRace | null {
  if (!history) return null;
  const plan = planFor(chamber, year);
  for (const y of [...ELECTION_YEARS].reverse()) {
    if (y >= year) continue;
    if (planFor(chamber, y) !== plan) return { year: y, redrawn: true };
    const r = history.years[String(y)]?.districts[String(district)];
    if (r) return { year: y, result: r };
  }
  return null;
}

/** Live seat from election-night results; holdovers fall back to whoever serves today. */
function liveSeat(district: number, result: RaceResult | undefined, holdovers: Member[] | undefined, today: string): Seat {
  if (!result) {
    if (!holdovers) return { district, member: null, all: [], party: 'pending' };
    const member = servingMember(holdovers, today);
    return { district, member, all: holdovers, party: member ? member.party : 'vacant', holdover: true };
  }
  const top = leader(result);
  if (!top) return { district, member: null, all: [], party: 'pending', result };
  const member: Member = { name: top.name, party: top.party, start: null, end: null };
  return { district, member, all: [member], party: top.party, leading: !isDecided(result), result };
}

/**
 * Seats for a chamber/year. In `current` mode `year` must be the latest certified
 * election year; members are whoever is serving today.
 */
export function seatsFor(
  data: MemberFile | null,
  chamber: ChamberId,
  year: number,
  mode: Mode,
  today = todayIso(),
  results: ResultsFile | null = null,
  history: HistoryFile | null = null,
): Seat[] {
  const n = planInfo(planFor(chamber, year)).districts;
  const roster = data?.years[String(year)]?.districts ?? {};
  const live = isPending(year) && results?.year === year ? results.chambers[chamber] : null;
  // Seats not on the ballot are held by whoever won them in the previous election.
  const prev = data?.years[String(year - 2)]?.districts ?? {};
  return Array.from({ length: n }, (_, i) => {
    const district = i + 1;
    if (live) {
      const seat = liveSeat(district, live[String(district)], chamber === 'senate' ? prev[String(district)] : undefined, today);
      if (seat.result) return { ...seat, live: true, resultYear: year, prev: previousRace(history, chamber, year, district) };
      if (seat.holdover) return withHistory(seat, history, chamber, year - 2);
      return seat;
    }
    if (isPending(year)) return { district, member: null, all: [], party: 'pending' as const };
    const all = roster[String(district)] ?? [];
    const member = mode === 'current' ? servingMember(all, today) : electedMember(all);
    return withHistory({ district, member, all, party: member ? member.party : ('vacant' as const) }, history, chamber, year);
  });
}

function withHistory(seat: Seat, history: HistoryFile | null, chamber: ChamberId, year: number): Seat {
  const h = historyResult(history, chamber, year, seat.district);
  if (!h) return seat;
  return { ...seat, result: h.result, resultYear: h.year, prev: previousRace(history, chamber, h.year, seat.district) };
}

export interface Composition {
  year: number;
  total: number;
  /** seats won, held over, vacant, or (live) with no votes yet as `pending` */
  counts: Record<string, number>;
  /** live results: uncalled seats by the leader's party */
  leading: Record<string, number>;
  /** no results to show (boundaries only) */
  pending: boolean;
  /** built from live election-night results */
  live: boolean;
}

export function composition(seats: Seat[], year: number): Composition {
  const counts: Record<string, number> = {};
  const leading: Record<string, number> = {};
  for (const s of seats) {
    const bucket = s.leading ? leading : counts;
    bucket[s.party] = (bucket[s.party] || 0) + 1;
  }
  const live = seats.some((s) => s.live || s.holdover);
  return { year, total: seats.length, counts, leading, pending: isPending(year) && !live, live };
}

/** Seat composition after every election year (historical mode); live results fill the pending year. */
export function trend(data: MemberFile | null, chamber: ChamberId, results: ResultsFile | null = null, today = todayIso()): Composition[] {
  return ELECTION_YEARS.map((y) => composition(seatsFor(data, chamber, y, 'historical', today, results), y));
}

export interface HistoryRow {
  year: number;
  plan: string;
  redrawn: boolean;
  members: Member[];
  pending: boolean;
  /** certified result of that year's race, when the district was on the ballot */
  result?: RaceResult;
}

/** Everyone who held district number `district` after each election (boundaries differ by plan). */
export function districtHistory(data: MemberFile | null, chamber: ChamberId, district: number, history: HistoryFile | null = null): HistoryRow[] {
  let prev = '';
  return ELECTION_YEARS.map((year) => {
    const plan = planFor(chamber, year);
    const redrawn = prev !== '' && prev !== plan;
    prev = plan;
    const exists = district <= planInfo(plan).districts;
    return {
      year,
      plan,
      redrawn,
      pending: isPending(year),
      members: exists ? data?.years[String(year)]?.districts[String(district)] ?? [] : [],
      result: exists ? history?.years[String(year)]?.districts[String(district)] : undefined,
    };
  });
}

export interface Competitiveness {
  /** seats by winning party (D, R, other) and margin band */
  bands: Record<'D' | 'R' | 'other', Record<Band, number>>;
  /** live results not called yet */
  uncalled: number;
  /** no result to measure (no votes yet, runoff, missing data, vacant) */
  none: number;
  total: number;
}

/** Seats by margin band, for the competitiveness summary. Uncalled live races are counted apart. */
export function competitiveness(seats: Seat[]): Competitiveness {
  const empty = () => Object.fromEntries(BANDS.map((b) => [b.id, 0])) as Record<Band, number>;
  const out: Competitiveness = { bands: { D: empty(), R: empty(), other: empty() }, uncalled: 0, none: 0, total: seats.length };
  for (const s of seats) {
    if (s.leading) { out.uncalled++; continue; }
    const r = s.result;
    const band = r ? marginBand(r) : null;
    const top = r ? leader(r) : null;
    if (!band || !top) { out.none++; continue; }
    out.bands[top.party === 'D' || top.party === 'R' ? top.party : 'other'][band]++;
  }
  return out;
}

export function memberLink(data: MemberFile | null, m: Member): string | null {
  if (!data) return null;
  if (m.lrlId) return data.memberUrl + m.lrlId;
  if (m.bioguide) return data.memberUrl + m.bioguide;
  return m.url ?? null;
}

export function serviceDates(m: Member): string {
  if (m.neverSworn) return 'Elected, never sworn in';
  const fmt = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '');
  if (!m.start) return '';
  const today = todayIso();
  if (!m.end || m.end > today) return `Since ${fmt(m.start)}`;
  return `${fmt(m.start)} – ${fmt(m.end)}`;
}
