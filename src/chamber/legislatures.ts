import { ELECTION_YEARS } from '../lib/plans';

/** Election year that seats a legislature: 89th <- 2024. */
export const electionYear = (leg: number): number => 2 * leg + 1846;

/** Every legislature the map has an election for, oldest first (78th..90th). */
export const LEGISLATURES: number[] = ELECTION_YEARS.map((y) => (y - 1846) / 2);

/** The day a legislature convenes: second Tuesday of January after its election (YYYY-MM-DD). */
export function convenes(leg: number): string {
  const year = electionYear(leg) + 1;
  const jan1 = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  const firstTuesday = 1 + ((2 - jan1 + 7) % 7);
  return `${year}-01-${String(firstTuesday + 7).padStart(2, '0')}`;
}

/** Legislature in office on `today` (YYYY-MM-DD). */
export const currentLegislature = (today: string): number =>
  [...LEGISLATURES].reverse().find((l) => convenes(l) <= today) ?? LEGISLATURES[0];

export const ordinal = (n: number): string =>
  `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
