import { blockOrder, type Committee } from './committees';
import { block, type Hemicycle, type Point } from './layout';
import type { Seat } from './seats';

export interface DotPlace extends Point {
  /** seat position in the half circle */
  home: Point;
  /** slot in the committee block, -1 when the dot stays in its seat */
  order: number;
  role: string;
  dim: boolean;
}

/** Where each seat's dot goes (keyed by district). `seats` must already be in chart order. */
export function placeDots(seats: Seat[], hemi: Hemicycle, committee: Committee | null): Map<number, DotPlace> {
  const present = new Set(seats.map((s) => s.member?.id).filter(Boolean));
  const members = committee ? blockOrder(committee).filter((m) => m.id && present.has(m.id)) : [];
  const slots = block(members.length, hemi.dot);
  const places = new Map<number, DotPlace>();
  seats.forEach((seat, i) => {
    const home = hemi.points[i];
    const k = seat.member ? members.findIndex((m) => m.id === seat.member!.id) : -1;
    places.set(seat.district, k >= 0
      ? { ...slots[k], home, order: k, role: members[k].role, dim: false }
      : { ...home, home, order: -1, role: '', dim: committee !== null });
  });
  return places;
}
