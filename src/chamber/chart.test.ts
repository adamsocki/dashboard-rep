import { describe, expect, it } from 'vitest';
import type { Legislator } from '../bills/filter';
import { placeDots } from './chart';
import type { Committee } from './committees';
import { hemicycle } from './layout';
import { buildSeats, chartOrder } from './seats';

const leg = (id: string, district: number, party: string): Legislator => ({ id, name: id, chamber: 'S', district, party, service: [], lrl_url: null });
const seats = chartOrder(buildSeats([leg('A1', 1, 'R'), leg('A2', 2, 'D'), leg('A3', 3, 'R')], 'S'));
const hemi = hemicycle(seats.length);
const cmte: Committee = {
  code: 'C500', chamber: 'S', name: 'Administration', appointed: null, url: '',
  members: [
    { id: 'A3', name: 'A3', role: 'member' },
    { id: 'A9', name: 'Gone', role: 'member' },
    { id: 'A1', name: 'A1', role: 'chair' },
  ],
};

describe('placeDots', () => {
  it('without a committee every dot sits in its seat, undimmed', () => {
    const places = placeDots(seats, hemi, null);
    seats.forEach((s, i) => expect(places.get(s.district)).toMatchObject({ ...hemi.points[i], dim: false, order: -1 }));
  });
  it('moves committee members to the block, chair first, and dims the rest', () => {
    const places = placeDots(seats, hemi, cmte);
    expect(places.get(1)).toMatchObject({ order: 0, role: 'chair', dim: false });
    expect(places.get(3)).toMatchObject({ order: 1, role: 'member', dim: false });
    expect(places.get(2)).toMatchObject({ order: -1, dim: true });
    expect(places.get(1)!.y).toBeGreaterThan(0); // below the half circle
  });
  it("remembers each moved dot's seat for the outline left behind", () => {
    const i = seats.findIndex((s) => s.district === 1);
    expect(placeDots(seats, hemi, cmte).get(1)!.home).toEqual(hemi.points[i]);
  });
  it('skips committee members who are not in the roster (no empty slot)', () => {
    const orders = [...placeDots(seats, hemi, cmte).values()].map((p) => p.order).filter((o) => o >= 0).sort();
    expect(orders).toEqual([0, 1]);
  });
});
