import config from '../../config/plans.json';
import type { ChamberId, PlanInfo } from './types';

export const ELECTION_YEARS: number[] = config.electionYears;
export const CURRENT_ELECTION_YEAR: number = config.currentElectionYear;
export const PENDING_YEARS: number[] = config.pendingElectionYears;
export const CHAMBERS: ChamberId[] = ['house', 'senate', 'congress'];

export const chamberLabel = (c: ChamberId): string => config.chambers[c].label;
export const chamberShort = (c: ChamberId): string => config.chambers[c].short;

export function planFor(chamber: ChamberId, year: number): string {
  const plan = (config.chambers[chamber].years as Record<string, string>)[String(year)];
  if (!plan) throw new Error(`No plan for ${chamber} ${year}`);
  return plan;
}

export const planInfo = (id: string): PlanInfo => (config.plans as Record<string, PlanInfo>)[id];

/** Election years that used the same plan, e.g. PLANH358 -> [2014, 2016, 2018]. */
export function yearsUsingPlan(chamber: ChamberId, plan: string): number[] {
  return ELECTION_YEARS.filter((y) => planFor(chamber, y) === plan);
}

export function planUseLabel(chamber: ChamberId, plan: string): string {
  const ys = yearsUsingPlan(chamber, plan);
  return ys.length === 1 ? `${ys[0]} election` : `${ys[0]}–${ys[ys.length - 1]} elections`;
}

/** Texas Legislature convened after the general election in `year` (2024 -> 89th). */
export const legislatureForElection = (year: number): number => (year - 1846) / 2;
/** U.S. Congress seated after the general election in `year` (2024 -> 119th). */
export const congressForElection = (year: number): number => (year - 1786) / 2;

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "89th Legislature (2025–26)" / "119th Congress (2025–26)" */
export function bodyLabel(chamber: ChamberId, year: number): string {
  const yrs = `${year + 1}–${String(year + 2).slice(2)}`;
  return chamber === 'congress'
    ? `${ordinal(congressForElection(year))} Congress (${yrs})`
    : `${ordinal(legislatureForElection(year))} Legislature (${yrs})`;
}

export const isPending = (year: number): boolean => PENDING_YEARS.includes(year);

export function planSourceUrl(id: string): string {
  const info = planInfo(id);
  return info.source.type === 'tlc'
    ? `https://data.capitol.texas.gov/dataset/${info.source.package}`
    : info.source.url || '';
}
