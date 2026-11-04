import { describe, expect, it } from 'vitest';
import { congressForDate, electionForCongress, texasHouseByElection } from './lib/congress.mjs';

describe('congress helpers', () => {
  it('assigns dates to the right Congress', () => {
    expect(congressForDate('2025-01-03')).toBe(119);
    expect(congressForDate('2025-01-02')).toBe(118);
    expect(congressForDate('2026-02-02')).toBe(119);
    expect(electionForCongress(119)).toBe(2024);
  });

  it('groups TX rep terms by election, ordering special-election successors after the winner', () => {
    const people = [
      { id: { bioguide: 'A1' }, name: { official_full: 'Winner' }, terms: [
        { type: 'rep', state: 'TX', district: 18, party: 'Democrat', start: '2025-01-03', end: '2025-03-04' },
      ] },
      { id: { bioguide: 'B1' }, name: { first: 'Special', last: 'Successor' }, terms: [
        { type: 'rep', state: 'TX', district: 18, party: 'Democrat', start: '2026-02-02', end: '2027-01-03' },
      ] },
      { id: { bioguide: 'C1' }, name: { official_full: 'Switcher' }, terms: [
        { type: 'rep', state: 'TX', district: 4, party: 'Republican', start: '2003-01-07', end: '2005-01-03',
          party_affiliations: [{ start: '2003-01-07', end: '2004-01-04', party: 'Democrat' }, { start: '2004-01-05', end: '2005-01-03', party: 'Republican' }] },
      ] },
      { id: { bioguide: 'D1' }, name: { official_full: 'Senator' }, terms: [
        { type: 'sen', state: 'TX', party: 'Republican', start: '2025-01-03', end: '2031-01-03' },
      ] },
    ];
    const out = texasHouseByElection(people, [2002, 2024]);
    expect(out[2024][18].map((m) => [m.name, m.special])).toEqual([['Winner', false], ['Special Successor', true]]);
    expect(out[2002][4][0]).toMatchObject({ party: 'D', note: 'Switched to Republican during term' });
    expect(Object.keys(out[2024])).toEqual(['18']);
  });
});
