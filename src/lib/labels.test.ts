import { describe, expect, it } from 'vitest';
import { minPopulation, placeLabels, type CityIn } from './labels';

const view = { x: 0, y: 0, k: 1, width: 1000, height: 900 };
const cities: CityIn[] = [
  { name: 'Houston', pop: 2_390_000, x: 800, y: 600 },
  { name: 'Pasadena', pop: 150_000, x: 805, y: 602 }, // collides with Houston
  { name: 'Lubbock', pop: 266_000, x: 300, y: 300 },
  { name: 'Tiny', pop: 800, x: 500, y: 500 },
];

describe('placeLabels', () => {
  it('shows only large cities when zoomed out', () => {
    const { cities: out } = placeLabels([], cities, view);
    expect(out.map((c) => c.item.name)).toEqual(['Houston']);
    expect(minPopulation(1)).toBeGreaterThan(minPopulation(10));
  });

  it('adds smaller cities as you zoom in, skipping overlaps', () => {
    const { cities: out } = placeLabels([], cities, { ...view, k: 2, x: -300, y: -300 });
    const names = out.map((c) => c.item.name);
    expect(names).toContain('Lubbock');
    expect(names).not.toContain('Pasadena');
    expect(names).not.toContain('Tiny');
  });

  it('drops off-screen labels and keeps district numbers ahead of city names', () => {
    const districts = [{ d: 18, x: 800, y: 600, area: 5000 }];
    const r = placeLabels(districts, cities, view);
    expect(r.districts.map((d) => d.item.d)).toEqual([18]);
    expect(r.cities.map((c) => c.item.name)).not.toContain('Houston'); // blocked by the district number
    const panned = placeLabels(districts, cities, { ...view, x: -2000 });
    expect(panned.districts).toHaveLength(0);
  });

  it('can turn city labels off', () => {
    expect(placeLabels([], cities, view, { showCities: false }).cities).toHaveLength(0);
  });
});
