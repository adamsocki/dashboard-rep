import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isoFromUs, parseCommitteeList, parseCommitteeMembers } from './lib/committees.mjs';

const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

describe('parseCommitteeList', () => {
  it('reads every House committee with code, name and session', () => {
    const list = parseCommitteeList(fx('tlo-committees-H.html'));
    expect(list.length).toBe(54);
    expect(list.find((c) => c.code === 'C470')).toEqual({ code: 'C470', name: 'Transportation', session: '89R' });
  });
  it('reads the Senate list', () => {
    const list = parseCommitteeList(fx('tlo-committees-S.html'));
    expect(list.length).toBe(26);
    expect(list[0]).toEqual({ code: 'C500', name: 'Administration', session: '89R' });
  });
});

describe('parseCommitteeMembers (House Transportation, 89R)', () => {
  const c = parseCommitteeMembers(fx('tlo-committee-C470.html'));
  it('reads the appointment date', () => expect(c.appointed).toBe('2025-02-13'));
  it('reads chair and vice chair with TLO ids', () => {
    expect(c.members[0]).toEqual({ id: 'A2610', name: 'Tom Craddick', role: 'chair' });
    expect(c.members[1]).toEqual({ id: 'A2535', name: 'Mary Ann Perez', role: 'vice-chair' });
  });
  it('reads the rest as members and squeezes double spaces', () => {
    expect(c.members.length).toBe(13);
    expect(c.members.slice(2).every((m) => m.role === 'member')).toBe(true);
    expect(c.members.map((m) => m.name)).toContain('Erin Elizabeth Gámez');
  });
});

describe('isoFromUs', () => {
  it('converts M/D/YYYY', () => expect(isoFromUs('2/13/2025')).toBe('2025-02-13'));
  it('returns null for junk', () => expect(isoFromUs('')).toBeNull());
});
