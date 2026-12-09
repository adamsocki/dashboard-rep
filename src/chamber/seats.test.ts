import { describe, expect, it } from 'vitest';
import type { Legislator } from '../bills/filter';
import { buildSeats, chartOrder, partyCounts, unplaced } from './seats';

const leg = (id: string, chamber: 'H' | 'S', district: number | null, party: string | null): Legislator =>
  ({ id, name: id, chamber, district, party, service: [], lrl_url: null });

const roster = [leg('A1', 'S', 1, 'R'), leg('A2', 'S', 2, 'D'), leg('A3', 'S', 4, 'I'), leg('A4', 'S', null, null), leg('A5', 'H', 1, 'D')];

describe('buildSeats', () => {
  const seats = buildSeats(roster, 'S');
  it('makes one seat per Senate district', () => expect(seats.map((s) => s.district)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1)));
  it('fills known members and party keys', () => {
    expect(seats[0]).toMatchObject({ district: 1, party: 'R', member: { id: 'A1' } });
    expect(seats[3].party).toBe('other');
  });
  it('marks districts with nobody listed as vacant', () => expect(seats[2]).toEqual({ district: 3, member: null, party: 'vacant' }));
  it('ignores the other chamber', () => expect(buildSeats(roster, 'H').filter((s) => s.member).length).toBe(1));
});

describe('chartOrder', () => {
  it('puts D left, then other, then empty seats, then R; by district inside a party', () => {
    const order = chartOrder(buildSeats(roster, 'S'));
    expect(order[0].party).toBe('D');
    expect(order[1].party).toBe('other');
    expect(order[2]).toMatchObject({ party: 'vacant', district: 3 });
    expect(order[order.length - 1].party).toBe('R');
  });
});

it('partyCounts adds up to the seat count', () => {
  const c = partyCounts(buildSeats(roster, 'S'));
  expect(c).toEqual({ D: 1, R: 1, other: 1, vacant: 28 });
});

it('unplaced lists members with no district', () => expect(unplaced(roster, 'S').map((l) => l.id)).toEqual(['A4']));
