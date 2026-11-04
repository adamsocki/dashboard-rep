import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { electionForLegislature, isoDate, legislatureForElection, parseMemberDisplay, parseMemberSearch, partyFor, spanFor } from './lib/lrl.mjs';

const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

describe('parseMemberSearch (85th Legislature, House)', () => {
  const rows = parseMemberSearch(fx('lrl85H.html'));
  it('reads every row including mid-term replacements', () => {
    expect(rows.length).toBe(153);
    expect(new Set(rows.map((r) => r.district)).size).toBe(150);
  });
  it('parses a long-serving member with spans and party', () => {
    const allen = rows.find((r) => r.name === 'Alma Allen');
    expect(allen).toMatchObject({ lrlId: 5611, district: 131 });
    expect(spanFor(allen, 85, 'H')).toMatchObject({ party: 'D', fromLeg: 79, toLeg: 89 });
  });
  it('gets one party per member for the searched legislature', () => {
    const counts = {};
    rows.forEach((r) => (counts[partyFor(r, 85, 'H')] = (counts[partyFor(r, 85, 'H')] || 0) + 1));
    expect(counts).toEqual({ D: 56, R: 97 });
  });
});

describe('parseMemberDisplay', () => {
  it('flags electees who were never sworn in and keeps their district', () => {
    const rows = parseMemberDisplay(fx('lrl-member-springer.html'));
    expect(rows.find((r) => r.leg === 87 && r.chamber === 'H')).toMatchObject({ district: 68, neverSworn: true, start: null });
    expect(rows.find((r) => r.leg === 87 && r.chamber === 'S')).toMatchObject({ district: 30, start: '2021-01-06', party: 'R' });
  });
  it('expands four-year Senate terms listed as "90th 89th"', () => {
    const rows = parseMemberDisplay(fx('lrl-member-alvarado.html'));
    const s = rows.filter((r) => r.chamber === 'S' && r.start === '2025-01-14').map((r) => r.leg).sort();
    expect(s).toEqual([89, 90]);
    expect(rows.find((r) => r.chamber === 'H' && r.leg === 85)).toMatchObject({ district: 145, party: 'D' });
  });
});

describe('helpers', () => {
  it('maps election years to legislatures', () => {
    expect(legislatureForElection(2024)).toBe(89);
    expect(legislatureForElection(2002)).toBe(78);
    expect(electionForLegislature(89)).toBe(2024);
  });
  it('parses LRL dates', () => {
    expect(isoDate('Mar 3, 2015')).toBe('2015-03-03');
    expect(isoDate('Elected but never sworn')).toBeNull();
  });
});
