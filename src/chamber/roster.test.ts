import { describe, expect, it } from 'vitest';
import { placeDots } from './chart';
import type { Committee } from './committees';
import { hemicycle } from './layout';
import { rosterRows } from './roster';
import { chartOrder, type Seat, type SeatMember } from './seats';

const sm = (lrlId: number, name: string): SeatMember => ({ key: String(lrlId), name, party: 'R', lrlId, tloId: null, start: null, end: null });
const seats = chartOrder([
  { district: 3, party: 'R', member: sm(31, 'Cole Adams'), all: [sm(31, 'Cole Adams')] },
  { district: 1, party: 'R', member: sm(11, 'Ann Baker'), all: [sm(11, 'Ann Baker'), sm(12, 'Ben Cruz')] },
  { district: 2, party: 'vacant', member: null, all: [] },
]);
const hemi = hemicycle(seats.length);
const cmte: Committee = { id: 1, chamber: 'S', name: 'X', url: '', members: [{ lrlId: 31, name: 'Cole Adams', role: 'member' }, { lrlId: 12, name: 'Ben Cruz', role: 'chair' }] };

describe('rosterRows', () => {
  it('lists every seat by district, with mid-term replacements and empty seats', () => {
    const rows = rosterRows(seats, placeDots(seats, hemi, null), false);
    expect(rows.map((r) => r.district)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({ key: '11', name: 'Ann Baker', later: ['Ben Cruz'] });
    expect(rows[1]).toMatchObject({ key: null, name: 'No member listed', party: 'vacant' });
  });
  it('with a committee, lists only its members in block order with roles', () => {
    const rows = rosterRows(seats, placeDots(seats, hemi, cmte), true);
    expect(rows.map((r) => [r.district, r.role])).toEqual([[1, 'chair'], [3, 'member']]);
  });
  it('filters by name (any holder of the seat) or exact district', () => {
    const places = placeDots(seats, hemi, null);
    expect(rosterRows(seats, places, false, 'cruz').map((r) => r.district)).toEqual([1]);
    expect(rosterRows(seats, places, false, ' 3 ').map((r) => r.district)).toEqual([3]);
    expect(rosterRows(seats, places, false, 'zzz')).toEqual([]);
  });
});
