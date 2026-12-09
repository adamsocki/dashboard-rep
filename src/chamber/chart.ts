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

/**
 * Where each seat's dot goes (keyed by district). `seats` must already be in chart order.
 * A seat joins the committee block when anyone who held it that term sat on the committee.
 */
export function placeDots(seats: Seat[], hemi: Hemicycle, committee: Committee | null): Map<number, DotPlace> {
  const districtOf = new Map<number, number>();
  for (const s of seats) for (const m of s.all) if (m.lrlId !== null) districtOf.set(m.lrlId, s.district);
  const slotOf = new Map<number, { order: number; role: string }>();
  for (const m of committee ? blockOrder(committee) : []) {
    const d = m.lrlId !== null ? districtOf.get(m.lrlId) : undefined;
    if (d !== undefined && !slotOf.has(d)) slotOf.set(d, { order: slotOf.size, role: m.role });
  }
  const slots = block(slotOf.size, hemi.dot);
  const places = new Map<number, DotPlace>();
  seats.forEach((seat, i) => {
    const home = hemi.points[i];
    const slot = slotOf.get(seat.district);
    places.set(seat.district, slot
      ? { ...slots[slot.order], home, order: slot.order, role: slot.role, dim: false }
      : { ...home, home, order: -1, role: '', dim: committee !== null });
  });
  return places;
}
