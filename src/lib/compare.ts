import type { Seat } from './members';
import { partyName } from './party';

/**
 * Comparing two elections: who held a seat (or a piece of land) in the earlier year versus the later one.
 * With the same map in both years districts line up one to one; across a redraw the map overlays the
 * two plans, so a "flip" there means the land changed hands, which new lines alone can cause.
 */
export type Group = 'D' | 'R' | 'other';
export const GROUPS: Group[] = ['D', 'R', 'other'];
const ARM: Record<Group, string> = { D: 'dem', R: 'rep', other: 'oth' };

/** D, R or another party; null when there's nobody to compare (vacant, pending, no votes yet). */
export function partyGroup(seat: Seat | undefined | null): Group | null {
  if (!seat || seat.party === 'vacant' || seat.party === 'pending') return null;
  return seat.party === 'D' ? 'D' : seat.party === 'R' ? 'R' : 'other';
}

/** Map/legend class: f-to-dem (flipped to D), f-hold-rep (held by R), f-to-rep-lead (live: R leads, flip not called), f-nodata. */
export function flipClass(from: Group | null, to: Seat | undefined): string {
  const g = partyGroup(to);
  if (!from || !g) return 'f-nodata';
  if (from === g) return `f-hold-${ARM[g]}`;
  return `f-to-${ARM[g]}${to?.leading ? '-lead' : ''}`;
}

const groupName = (g: Group): string => (g === 'other' ? 'other party' : partyName(g));
const groupShort = (g: Group): string => (g === 'other' ? 'Other' : g);

/** "Flipped R → D", "Held by Democrat", "R → D (leading, not called)", "No comparison". */
export function flipLabel(from: Group | null, to: Seat | undefined): string {
  const g = partyGroup(to);
  if (!from || !g) return 'No comparison';
  if (from === g) return `Held by ${groupName(g)}`;
  return to?.leading ? `${groupShort(from)} → ${groupShort(g)} (leading, not called)` : `Flipped ${groupShort(from)} → ${groupShort(g)}`;
}

export interface Flip {
  district: number;
  from: Seat;
  to: Seat;
  fromGroup: Group;
  toGroup: Group;
}

/** Same map in both years: districts whose party changed. Seats without a party on either side are skipped. */
export function seatFlips(fromSeats: Seat[], toSeats: Seat[]): Flip[] {
  const before = new Map(fromSeats.map((s) => [s.district, s]));
  const out: Flip[] = [];
  for (const to of toSeats) {
    const from = before.get(to.district);
    const fromGroup = partyGroup(from);
    const toGroup = partyGroup(to);
    if (from && fromGroup && toGroup && fromGroup !== toGroup) out.push({ district: to.district, from, to, fromGroup, toGroup });
  }
  return out;
}

/** Seats per party group in each year (live leaders count for their party). */
export function netChange(fromSeats: Seat[], toSeats: Seat[]): { group: Group; from: number; to: number; leading: number }[] {
  const count = (seats: Seat[], g: Group, leadingOnly = false) =>
    seats.filter((s) => partyGroup(s) === g && (!leadingOnly || s.leading)).length;
  return GROUPS.map((g) => ({ group: g, from: count(fromSeats, g), to: count(toSeats, g), leading: count(toSeats, g, true) })).filter(
    (r) => r.from || r.to,
  );
}

// ---- land overlap across a redraw ------------------------------------------------------------

/** Nonlinear checksum byte: a blend of two ids' checksums almost never equals the blended id's own. */
function check(d: number): number {
  let x = Math.imul(d ^ (d >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) & 255;
}

/**
 * District ids are drawn into a canvas as colors. Anti-aliased edges blend two colors; r + g = 255 survives
 * a blend but the b checksum almost never does, so blended pixels are dropped instead of misread.
 */
export function encodeId(d: number): [number, number, number] {
  return [d, 255 - d, check(d)];
}

export function decodeId(r: number, g: number, b: number, a: number): number | null {
  if (a !== 255 || r === 0 || r + g !== 255 || b !== check(r)) return null;
  return r;
}

/** Pixel counts: for each later-plan district, how much of it lay in each earlier-plan district. */
export type Overlap = Map<number, Map<number, number>>;

/** Count pixel pairs from two id images of the same size (RGBA, as getImageData returns). */
export function countOverlap(toPixels: Uint8ClampedArray, fromPixels: Uint8ClampedArray): Overlap {
  const out: Overlap = new Map();
  for (let i = 0; i < toPixels.length; i += 4) {
    const t = decodeId(toPixels[i], toPixels[i + 1], toPixels[i + 2], toPixels[i + 3]);
    if (t === null) continue;
    const f = decodeId(fromPixels[i], fromPixels[i + 1], fromPixels[i + 2], fromPixels[i + 3]);
    if (f === null) continue;
    let row = out.get(t);
    if (!row) out.set(t, (row = new Map()));
    row.set(f, (row.get(f) ?? 0) + 1);
  }
  return out;
}

export interface LandShare {
  district: number;
  /** share of the district's land each party held in the earlier year (0–1); `none` = vacant or unknown */
  shares: Record<Group | 'none', number>;
  /** share held by a different party than the district's holder now */
  changed: number;
}

/** Shares of each later-plan district's land by the party that held it in the earlier year. */
export function landShares(overlap: Overlap, fromSeats: Seat[], toSeats: Seat[]): LandShare[] {
  const fromGroup = new Map(fromSeats.map((s) => [s.district, partyGroup(s)]));
  const out: LandShare[] = [];
  for (const to of toSeats) {
    const row = overlap.get(to.district);
    if (!row) continue;
    const shares: Record<Group | 'none', number> = { D: 0, R: 0, other: 0, none: 0 };
    let total = 0;
    for (const [f, n] of row) {
      shares[fromGroup.get(f) ?? 'none'] += n;
      total += n;
    }
    if (!total) continue;
    for (const k of Object.keys(shares) as (Group | 'none')[]) shares[k] /= total;
    const g = partyGroup(to);
    const changed = g ? GROUPS.filter((x) => x !== g).reduce((sum, x) => sum + shares[x], 0) : 0;
    out.push({ district: to.district, shares, changed });
  }
  return out;
}
