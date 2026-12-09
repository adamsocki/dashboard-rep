import { describe, expect, it } from 'vitest';
import type { Legislator } from '../bills/filter';
import type { Member, MemberFile } from '../lib/types';
import { chartOrder, partyCounts, seatsFromRoster, seatsFromSnapshot, unplaced } from './seats';

const leg = (id: string, chamber: 'H' | 'S', district: number | null, party: string | null, lrl: number | null = null): Legislator =>
  ({ id, name: id, chamber, district, party, service: [], lrl_url: lrl ? `https://lrl.texas.gov/legeLeaders/members/memberDisplay.cfm?memberID=${lrl}` : null });

const roster = [leg('A1', 'S', 1, 'R', 501), leg('A2', 'S', 2, 'D'), leg('A3', 'S', 4, 'I'), leg('A4', 'S', null, null), leg('A5', 'H', 1, 'D')];

describe('seatsFromSnapshot (incoming legislature)', () => {
  const seats = seatsFromSnapshot(roster, 'S');
  it('makes one seat per Senate district', () => expect(seats.map((s) => s.district)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1)));
  it('keys members by TLO code and keeps their LRL id when known', () => {
    expect(seats[0]).toMatchObject({ district: 1, party: 'R', member: { key: 'A1', tloId: 'A1', lrlId: 501 } });
    expect(seats[1].member!.lrlId).toBeNull();
    expect(seats[3].party).toBe('other');
  });
  it('marks districts with nobody listed as vacant', () => expect(seats[2]).toEqual({ district: 3, member: null, all: [], party: 'vacant' }));
  it('ignores the other chamber', () => expect(seatsFromSnapshot(roster, 'H').filter((s) => s.member).length).toBe(1));
});

describe('seatsFromRoster (past legislatures, LRL)', () => {
  const m = (name: string, party: string, lrlId: number, extra: Partial<Member> = {}): Member => ({ name, party, start: '2023-01-10', end: '2025-01-14', lrlId, ...extra });
  const file = {
    years: {
      '2022': {
        legislature: 88,
        districts: {
          '1': [m('First', 'R', 11, { end: '2024-01-01' }), m('Second', 'D', 12, { start: '2024-03-01' })],
          '2': [m('Electee', 'R', 21, { neverSworn: true, start: null }), m('Sworn', 'D', 22)],
        },
      },
    },
  } as unknown as MemberFile;
  const seats = seatsFromRoster(file, 2022, 'S');
  it('uses the first sworn member and keeps replacements in `all`', () => {
    expect(seats[0].member).toMatchObject({ key: '11', name: 'First', lrlId: 11 });
    expect(seats[0].all.map((x) => x.lrlId)).toEqual([11, 12]);
    expect(seats[0].party).toBe('R');
  });
  it('skips members who were never sworn in', () => expect(seats[1].all.map((x) => x.name)).toEqual(['Sworn']));
  it('has 31 empty seats when the year is missing', () => expect(seatsFromRoster(file, 2010, 'S').filter((s) => s.party === 'vacant').length).toBe(31));
});

describe('chartOrder', () => {
  it('puts D left, then other, then empty seats, then R; by district inside a party', () => {
    const order = chartOrder(seatsFromSnapshot(roster, 'S'));
    expect(order[0].party).toBe('D');
    expect(order[1].party).toBe('other');
    expect(order[2]).toMatchObject({ party: 'vacant', district: 3 });
    expect(order[order.length - 1].party).toBe('R');
  });
});

it('partyCounts adds up to the seat count', () => {
  expect(partyCounts(seatsFromSnapshot(roster, 'S'))).toEqual({ D: 1, R: 1, other: 1, vacant: 28 });
});

it('unplaced lists members with no district', () => expect(unplaced(roster, 'S').map((l) => l.id)).toEqual(['A4']));
