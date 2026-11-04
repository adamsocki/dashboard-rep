export type ChamberId = 'house' | 'senate' | 'congress';
export type Mode = 'current' | 'historical';
export type Party = 'D' | 'R' | 'I' | 'L' | 'G' | string;

export interface Member {
  name: string;
  party: Party;
  start: string | null;
  end: string | null;
  note?: string;
  /** LRL: won the general election but resigned before taking office */
  neverSworn?: boolean;
  /** Congress: seated via special election */
  special?: boolean;
  freshman?: boolean;
  home?: string;
  lrlId?: number;
  bioguide?: string;
  url?: string | null;
}

export interface YearRoster {
  legislature?: number;
  congress?: number;
  districts: Record<string, Member[]>;
}

export interface MemberFile {
  chamber: ChamberId;
  label: string;
  generated: string;
  source: string;
  sourceUrl: string;
  memberUrl: string;
  years: Record<string, YearRoster>;
}

export interface PlanInfo {
  districts: number;
  description: string;
  source: { type: 'tlc' | 'url'; package?: string; url?: string };
}

/**
 * District race results. Live election night uses called/leading/no-votes
 * (scripts/fetch-results.mjs → data/members/results-2026.json); certified past elections use
 * final/runoff (scripts/fetch-history.mjs → data/members/results-{chamber}.json).
 */
export type RaceStatus = 'called' | 'uncontested' | 'leading' | 'no-votes' | 'final' | 'runoff';

export interface ResultCandidate {
  name: string;
  party: Party;
  votes: number;
  /** share of votes counted so far, 0–100 */
  pct: number;
  winner: boolean;
  incumbent: boolean;
}

export interface RaceResult {
  status: RaceStatus;
  /** AP estimate of the expected vote counted, 0–100 */
  eevp: number;
  totalVotes: number;
  /** winner first when called, otherwise by votes */
  candidates: ResultCandidate[];
  /** past results: set when this race came from a different source than the rest of its year */
  source?: 'sos' | 'tlc';
}

export interface ResultsFile {
  year: number;
  /** when our scraper last wrote the file */
  generated: string;
  /** when the scraper last polled the feed (updated even when nothing changed) */
  checked?: string;
  /** Last-Modified of the upstream feed */
  sourceLastModified: string | null;
  source: string;
  sourceUrl: string;
  chambers: Record<ChamberId, Record<string, RaceResult>>;
}

/** Certified general-election results for one chamber, every past election year. */
export interface HistoryFile {
  chamber: ChamberId;
  generated: string;
  sources: Record<'sos' | 'tlc', { label: string; url: string }>;
  years: Record<string, { source: 'sos' | 'tlc'; districts: Record<string, RaceResult> }>;
}
