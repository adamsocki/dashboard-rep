import type { Seat } from './members';
import { leader, marginBand, marginClass } from './results';
import type { Party } from './types';
import type { ColorBy } from './urlState';

// Party fills are CSS custom properties (see styles.css) so light/dark steps swap in one place.
// Validated with the dataviz palette checker: D/R/I clear CVD + normal-vision floors all-pairs
// (light: blue/red/yellow; dark: blue/red/aqua). Independents also get a hatch texture.
export const PARTY_NAMES: Record<string, string> = {
  D: 'Democrat',
  R: 'Republican',
  I: 'Independent',
  L: 'Libertarian',
  G: 'Green',
  vacant: 'Vacant',
  pending: 'Results pending',
  nv: 'No votes yet',
  W: 'Write-in',
};

/** CSS class for a party fill; `leading` gives the lighter hatched fill for uncalled live races. */
export function partyClass(party: Party | null | undefined, leading = false): string {
  if (party === 'vacant' || party == null) return 'p-vacant';
  if (party === 'pending') return 'p-pending';
  const base = party === 'D' ? 'p-dem' : party === 'R' ? 'p-rep' : 'p-ind';
  return leading ? `${base}-lead` : base;
}

export const partyName = (p: Party | null | undefined): string => PARTY_NAMES[p ?? 'vacant'] ?? p ?? 'Unknown';
export const partyLetter = (p: Party | null | undefined): string => (p && p.length === 1 ? p : '–');

/**
 * Fill class for a seat. Margin mode shades by how close its race was (in the winner's color);
 * uncalled live races keep the leading hatch and seats without a result go gray.
 */
export function seatFill(seat: Seat | undefined, colorBy: ColorBy): string {
  if (!seat) return 'p-vacant';
  if (colorBy !== 'margin' || seat.party === 'pending' || seat.leading) return partyClass(seat.party, seat.leading);
  const r = seat.result;
  const band = r ? marginBand(r) : null;
  const top = r ? leader(r) : null;
  return band && top ? marginClass(top.party, band) : 'p-nodata';
}
