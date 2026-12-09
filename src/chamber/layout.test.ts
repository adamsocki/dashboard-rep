import { describe, expect, it } from 'vitest';
import { block, hemicycle, rowsFor } from './layout';

const minGap = (pts: { x: number; y: number }[]) => {
  let m = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) m = Math.min(m, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y));
  return m;
};

describe('hemicycle', () => {
  for (const n of [31, 150]) {
    const h = hemicycle(n);
    it(`${n} seats: right count, upper half only`, () => {
      expect(h.points.length).toBe(n);
      expect(h.points.every((p) => p.y <= 1e-9)).toBe(true);
    });
    it(`${n} seats: dots never overlap`, () => expect(minGap(h.points)).toBeGreaterThanOrEqual(2 * h.dot));
    it(`${n} seats: runs left to right`, () => {
      expect(h.points[0].x).toBeCloseTo(-0.4);
      expect(h.points[n - 1].x).toBeCloseTo(1);
    });
  }
  it('uses 3 rows for the Senate and 8 for the House', () => expect([rowsFor(31), rowsFor(150)]).toEqual([3, 8]));
  it('handles zero seats', () => expect(hemicycle(0)).toEqual({ points: [], dot: 0 }));
});

describe('block', () => {
  it('is empty for no members', () => expect(block(0, 0.1)).toEqual([]));
  it('centers each row under the chart and keeps dots apart', () => {
    const pts = block(13, 0.1);
    const first = pts.filter((p) => p.y === pts[0].y);
    expect(first.reduce((a, p) => a + p.x, 0) / first.length).toBeCloseTo(0);
    expect(minGap(pts)).toBeGreaterThanOrEqual(0.2);
    expect(pts.every((p) => p.y > 0)).toBe(true);
  });
});
