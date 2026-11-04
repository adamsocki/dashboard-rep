// Zoom-dependent label placement: district numbers first, then city names by population,
// skipping anything that would overlap a label already placed (greedy, in screen pixels).

export interface View {
  x: number;
  y: number;
  k: number;
  width: number;
  height: number;
}

export interface DistrictLabelIn {
  d: number;
  x: number;
  y: number;
  /** projected area at k = 1 (viewBox units²) */
  area: number;
}

export interface CityIn {
  name: string;
  pop: number;
  x: number;
  y: number;
  outside?: boolean;
}

export interface Placed<T> {
  item: T;
  /** screen-space position */
  sx: number;
  sy: number;
}

/** Smallest city population labelled at zoom k. */
export function minPopulation(k: number): number {
  if (k < 1.6) return 400_000;
  if (k < 3) return 90_000;
  if (k < 6) return 25_000;
  if (k < 12) return 5_000;
  return 500;
}

const DISTRICT_FONT = 13;
const CITY_FONT = 12;
const charW = (font: number) => font * 0.58;

type Box = [number, number, number, number];
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

export function placeLabels(
  districts: DistrictLabelIn[],
  cities: CityIn[],
  view: View,
  { showCities = true, maxCities = 70 } = {},
): { districts: Placed<DistrictLabelIn>[]; cities: Placed<CityIn>[] } {
  const { x, y, k, width, height } = view;
  const onScreen = (sx: number, sy: number, pad = 0) => sx > -pad && sy > -pad && sx < width + pad && sy < height + pad;
  const boxes: Box[] = [];

  const outD: Placed<DistrictLabelIn>[] = [];
  for (const d of districts) {
    if (d.area * k * k <= 1400) continue;
    const sx = d.x * k + x;
    const sy = d.y * k + y;
    if (!onScreen(sx, sy, 20)) continue;
    const w = String(d.d).length * charW(DISTRICT_FONT) + 4;
    boxes.push([sx - w / 2, sy - 8, sx + w / 2, sy + 8]);
    outD.push({ item: d, sx, sy });
  }

  const outC: Placed<CityIn>[] = [];
  if (showCities) {
    const min = minPopulation(k);
    for (const c of cities) {
      if (c.pop < min) break; // cities are sorted by population, descending
      if (outC.length >= maxCities) break;
      const sx = c.x * k + x;
      const sy = c.y * k + y;
      if (!onScreen(sx, sy)) continue;
      const w = c.name.length * charW(CITY_FONT);
      // label sits to the right of its dot
      const box: Box = [sx - 4, sy - 9, sx + 8 + w, sy + 9];
      if (box[2] > width) continue;
      if (boxes.some((b) => overlaps(b, box))) continue;
      boxes.push(box);
      outC.push({ item: c, sx, sy });
    }
  }
  return { districts: outD, cities: outC };
}
