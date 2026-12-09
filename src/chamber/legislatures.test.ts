import { describe, expect, it } from 'vitest';
import { convenes, currentLegislature, electionYear, LEGISLATURES, ordinal } from './legislatures';

describe('legislatures', () => {
  it('covers every election year on the map: 78th (2002 election) to 90th (2026)', () => {
    expect(LEGISLATURES[0]).toBe(78);
    expect(LEGISLATURES[LEGISLATURES.length - 1]).toBe(90);
    expect(electionYear(89)).toBe(2024);
  });
  it('convenes on the second Tuesday of January', () => {
    expect(convenes(88)).toBe('2023-01-10');
    expect(convenes(89)).toBe('2025-01-14');
    expect(convenes(90)).toBe('2027-01-12');
  });
  it('picks the legislature in office on a date', () => {
    expect(currentLegislature('2026-12-08')).toBe(89);
    expect(currentLegislature('2027-01-12')).toBe(90);
    expect(currentLegislature('2000-01-01')).toBe(78);
  });
  it('writes ordinals', () => expect([78, 81, 82, 83, 90, 111].map(ordinal)).toEqual(['78th', '81st', '82nd', '83rd', '90th', '111th']));
});
