export interface Point { x: number; y: number }
export interface Hemicycle { points: Point[]; dot: number }

/** Rows of seats: 3 for the Senate (31), 8 for the House (150). */
export const rowsFor = (n: number): number => (n <= 40 ? 3 : n <= 100 ? 5 : 8);

/**
 * Parliament-style half circle in unit coordinates: center (0, 0), outer row radius 1,
 * negative y is up (SVG). Points come back left to right (inner row first on ties), so filling
 * them in party order gives one wedge per party. `dot` is a radius that never overlaps.
 */
export function hemicycle(n: number, rows = rowsFor(n), inner = 0.4): Hemicycle {
  if (n <= 0) return { points: [], dot: 0 };
  const radii = Array.from({ length: rows }, (_, i) => (rows === 1 ? 1 : inner + ((1 - inner) * i) / (rows - 1)));
  const total = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.floor((n * r) / total));
  // Leftover seats go to the outer rows first.
  for (let left = n - counts.reduce((a, b) => a + b, 0), i = rows - 1; left > 0; left--, i = (i - 1 + rows) % rows) counts[i]++;

  const seats: { x: number; y: number; angle: number; r: number }[] = [];
  let spacing = rows === 1 ? Infinity : (1 - inner) / (rows - 1);
  radii.forEach((r, i) => {
    const c = counts[i];
    if (c > 1) spacing = Math.min(spacing, 2 * r * Math.sin(Math.PI / (2 * (c - 1)))); // chord between neighbours
    for (let k = 0; k < c; k++) {
      const angle = c === 1 ? Math.PI / 2 : (Math.PI * k) / (c - 1);
      seats.push({ x: -r * Math.cos(angle), y: -r * Math.sin(angle), angle, r });
    }
  });
  seats.sort((a, b) => a.angle - b.angle || a.r - b.r);
  return { points: seats.map(({ x, y }) => ({ x, y })), dot: 0.42 * spacing };
}

/** Committee block under the half circle: centered rows, filled in order (chair first). */
export function block(n: number, dot: number, top = 0.3, width = 1.8): Point[] {
  if (n <= 0) return [];
  const step = dot * 2.6;
  const cols = Math.max(1, Math.min(n, Math.floor(width / step) + 1));
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    return { x: ((i % cols) - (inRow - 1) / 2) * step, y: top + row * step };
  });
}
