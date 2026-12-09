import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCommitteeList, parseCommitteeMembers } from './lib/committees.mjs';

const fx = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

describe('parseCommitteeList (LRL, 88th Legislature)', () => {
  const list = parseCommitteeList(fx('lrl-committees-88.html'));
  it('keeps House and Senate committees, drops joint ones', () => {
    expect(list.length).toBe(68);
    expect(list.filter((c) => c.chamber === 'H').length).toBe(49);
    expect(list.filter((c) => c.chamber === 'S').length).toBe(19);
  });
  it('reads id, chamber, name and session', () => {
    expect(list[0]).toEqual({ id: 12163, chamber: 'H', name: 'Agriculture and Livestock', session: '88-0' });
  });
});

describe('parseCommitteeMembers', () => {
  it('reads chair, vice chair and members with LRL ids', () => {
    const m = parseCommitteeMembers(fx('lrl-committee-12163.html'));
    expect(m.length).toBe(9);
    expect(m[0]).toEqual({ lrlId: 5808, name: 'Briscoe Cain', role: 'chair' });
    expect(m[1]).toEqual({ lrlId: 5604, name: "Charles 'Doc' Anderson", role: 'vice-chair' });
    expect(m.slice(2).every((x) => x.role === 'member')).toBe(true);
  });
  it('keeps two vice chairs (Senate Administration, 89th)', () => {
    const m = parseCommitteeMembers(fx('lrl-committee-12225.html'));
    expect(m.filter((x) => x.role === 'vice-chair').map((x) => x.name)).toEqual(['Brent Hagenbuch', 'Adam Hinojosa']);
    expect(m.length).toBe(8);
  });
});
