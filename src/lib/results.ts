import type { RaceResult, ResultCandidate } from './types';

export const isDecided = (r: RaceResult): boolean => r.status === 'called' || r.status === 'uncontested' || r.status === 'final';
/** Election-night status (unofficial, still counting) rather than a certified result. */
export const isLiveStatus = (r: RaceResult): boolean => r.status === 'called' || r.status === 'leading' || r.status === 'no-votes';

/** Winner when decided, otherwise whoever has the most votes (null before any votes). */
export function leader(r: RaceResult): ResultCandidate | null {
  if (!r.candidates.length) return null;
  if (isDecided(r)) return r.candidates.find((c) => c.winner) ?? r.candidates[0];
  return r.totalVotes > 0 ? r.candidates[0] : null;
}

/** Lead over the runner-up in percentage points, or null when it isn't meaningful. */
export function marginPts(r: RaceResult): number | null {
  if (r.totalVotes <= 0 || r.candidates.length < 2) return null;
  const [a, b] = [...r.candidates].sort((x, y) => y.votes - x.votes);
  return Math.round((a.pct - b.pct) * 10) / 10;
}

export const fmtPct = (n: number): string => `${n.toFixed(n >= 99.95 || n === 0 ? 0 : 1)}%`;
export const fmtVotes = (n: number): string => n.toLocaleString('en-US');
export const fmtTime = (iso: string | Date): string =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function statusLabel(r: RaceResult): string {
  switch (r.status) {
    case 'called': return 'Winner called by AP';
    case 'uncontested': return 'Uncontested';
    case 'leading': return 'Not called yet';
    case 'final': return 'Final result';
    case 'runoff': return 'No majority: went to a December runoff';
    default: return 'No votes reported yet';
  }
}

/** Short status for tables: "Won", "Leads by 4.2 pts", "No votes yet". */
export function statusShort(r: RaceResult): string {
  if (r.status === 'uncontested') return 'Uncontested';
  if (r.status === 'runoff') return 'Runoff';
  const m = marginPts(r);
  if (r.status === 'called' || r.status === 'final') return m === null ? 'Won' : `Won by ${m} pts`;
  if (r.status === 'leading') return m === null ? 'Leading' : `Leads by ${m} pts`;
  return 'No votes yet';
}

export const countedLabel = (r: RaceResult): string => (isLiveStatus(r) ? `≈${Math.round(r.eevp)}% of expected vote counted` : '');

// ---- margins, bands and swing ------------------------------------------------------------

/** Margin bands, most competitive first. Points = winner's lead over the runner-up. */
export const BANDS = [
  { id: 'tossup', label: 'Toss-up', range: 'under 5 pts', min: 0 },
  { id: 'lean', label: 'Lean', range: '5–10 pts', min: 5 },
  { id: 'likely', label: 'Likely', range: '10–20 pts', min: 10 },
  { id: 'safe', label: 'Safe', range: '20+ pts', min: 20 },
  { id: 'uncontested', label: 'Uncontested', range: 'no opponent on the ballot', min: Infinity },
] as const;
export type Band = (typeof BANDS)[number]['id'];

/** Band for a race; null when there's nothing to measure yet (no votes, runoff). */
export function marginBand(r: RaceResult): Band | null {
  if (r.status === 'uncontested') return 'uncontested';
  if (r.status === 'runoff' || r.status === 'no-votes') return null;
  const m = marginPts(r);
  if (m === null) return r.candidates.length === 1 && r.totalVotes > 0 ? 'uncontested' : null;
  return m >= 20 ? 'safe' : m >= 10 ? 'likely' : m >= 5 ? 'lean' : 'tossup';
}

/** "R +12.4", "Uncontested", or "" when there's no margin. */
export function fmtMargin(r: RaceResult): string {
  if (r.status === 'uncontested') return 'Uncontested';
  const top = leader(r);
  const m = marginPts(r);
  return top && m !== null && r.status !== 'runoff' ? `${top.party} +${m.toFixed(1)}` : '';
}

/** D share minus R share (points) for a contested D-vs-R race, else null. */
export function demMinusRep(r: RaceResult): number | null {
  if (r.status === 'uncontested' || r.totalVotes <= 0) return null;
  const d = r.candidates.find((c) => c.party === 'D');
  const rep = r.candidates.find((c) => c.party === 'R');
  return d && rep ? d.pct - rep.pct : null;
}

/** Change in (D − R) since the previous race; positive = toward Democrats. */
export function swing(curr: RaceResult, prev: RaceResult): number | null {
  const a = demMinusRep(curr);
  const b = demMinusRep(prev);
  return a === null || b === null ? null : Math.round((a - b) * 10) / 10;
}

/** Swing (change in the D−R margin) as text: "D +3.1", "R +0.4", "No change". */
export function fmtSwing(s: number): string {
  if (s === 0) return 'No change';
  return `${s > 0 ? 'D' : 'R'} +${Math.abs(s).toFixed(1)}`;
}

const BAND_STEP: Record<Band, number> = { tossup: 1, lean: 2, likely: 3, safe: 4, uncontested: 5 };

/** Map/legend class for margin shading: m-dem-1 (toss-up) … m-dem-5 (uncontested). */
export function marginClass(party: string, band: Band): string {
  const arm = party === 'D' ? 'dem' : party === 'R' ? 'rep' : 'ind';
  return arm === 'ind' ? 'p-ind' : `m-${arm}-${BAND_STEP[band]}`;
}
