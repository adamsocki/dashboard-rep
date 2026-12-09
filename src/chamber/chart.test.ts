import { describe, expect, it } from 'vitest';
import { placeDots } from './chart';
import type { Committee } from './committees';
import { hemicycle } from './layout';
import { chartOrder, type Seat, type SeatMember } from './seats';

const sm = (lrlId: number): SeatMember => ({ key: String(lrlId), name: `M${lrlId}`, party: 'R', lrlId, tloId: null, start: null, end: null });
const seat = (district: number, party: 'D' | 'R', ...ids: number[]): Seat => ({ district, party, member: sm(ids[0]), all: ids.map(sm) });
// District 1 was held by 11 then 12 (mid-term replacement).
const seats = chartOrder([seat(1, 'R', 11, 12), seat(2, 'D', 21), seat(3, 'R', 31)]);
const hemi = hemicycle(seats.length);
const cmte: Committee = {
  id: 1, chamber: 'S', name: 'Administration', url: '',
  members: [
    { lrlId: 31, name: 'M31', role: 'member' },
    { lrlId: 99, name: 'Gone', role: 'member' },
    { lrlId: 11, name: 'M11', role: 'chair' },
    { lrlId: 12, name: 'M12', role: 'member' },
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
    expect(places.get(1)!.y).toBeGreaterThan(0);
  });
  it("remembers each moved dot's seat for the outline left behind", () => {
    const i = seats.findIndex((s) => s.district === 1);
    expect(placeDots(seats, hemi, cmte).get(1)!.home).toEqual(hemi.points[i]);
  });
  it('gives a seat one slot even when its replacement also sat on the committee; skips unknown members', () => {
    const orders = [...placeDots(seats, hemi, cmte).values()].map((p) => p.order).filter((o) => o >= 0).sort();
    expect(orders).toEqual([0, 1]);
  });
});
