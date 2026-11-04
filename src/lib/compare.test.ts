import { describe, expect, it } from 'vitest';
import { countOverlap, decodeId, encodeId, flipClass, flipLabel, landShares, netChange, partyGroup, seatFlips } from './compare';
import type { Seat } from './members';
import { compareFrom, normalizeCompare, parseHash, toHash } from './urlState';

const seat = (district: number, party: Seat['party'], extra: Partial<Seat> = {}): Seat => ({
  district,
  party,
  member: party === 'vacant' || party === 'pending' ? null : { name: `M${district}${party}`, party, start: null, end: null },
  all: [],
  ...extra,
});

describe('flip classes', () => {
  it('groups parties and skips seats with nobody to compare', () => {
    expect(partyGroup(seat(1, 'D'))).toBe('D');
    expect(partyGroup(seat(1, 'L'))).toBe('other');
    expect(partyGroup(seat(1, 'vacant'))).toBeNull();
    expect(partyGroup(seat(1, 'pending'))).toBeNull();
    expect(partyGroup(undefined)).toBeNull();
  });
  it('marks flips, holds, live leaders and missing data', () => {
    expect(flipClass('R', seat(1, 'D'))).toBe('f-to-dem');
    expect(flipClass('D', seat(1, 'R'))).toBe('f-to-rep');
    expect(flipClass('D', seat(1, 'I'))).toBe('f-to-oth');
    expect(flipClass('R', seat(1, 'R'))).toBe('f-hold-rep');
    expect(flipClass('R', seat(1, 'D', { leading: true }))).toBe('f-to-dem-lead');
    expect(flipClass('D', seat(1, 'D', { leading: true }))).toBe('f-hold-dem');
    expect(flipClass(null, seat(1, 'D'))).toBe('f-nodata');
    expect(flipClass('D', seat(1, 'vacant'))).toBe('f-nodata');
  });
  it('labels them', () => {
    expect(flipLabel('R', seat(1, 'D'))).toBe('Flipped R → D');
    expect(flipLabel('R', seat(1, 'D', { leading: true }))).toBe('R → D (leading, not called)');
    expect(flipLabel('D', seat(1, 'D'))).toBe('Held by Democrat');
    expect(flipLabel(null, seat(1, 'D'))).toBe('No comparison');
  });
});

describe('same-map flips', () => {
  const before = [seat(1, 'R'), seat(2, 'D'), seat(3, 'R'), seat(4, 'vacant')];
  const after = [seat(1, 'D'), seat(2, 'D'), seat(3, 'R', { holdover: true }), seat(4, 'R')];
  it('lists only seats that changed party', () => {
    expect(seatFlips(before, after).map((f) => [f.district, f.fromGroup, f.toGroup])).toEqual([[1, 'R', 'D']]);
  });
  it('nets seats per party', () => {
    expect(netChange(before, after)).toEqual([
      { group: 'D', from: 1, to: 2, leading: 0 },
      { group: 'R', from: 2, to: 2, leading: 0 },
    ]);
  });
});

describe('land overlap', () => {
  it('round-trips ids and rejects blended edge pixels', () => {
    for (const d of [1, 38, 150]) expect(decodeId(...encodeId(d), 255)).toBe(d);
    expect(decodeId(...encodeId(5), 128)).toBeNull();
    const [a, b] = [encodeId(10), encodeId(12)];
    const mid = a.map((v, i) => Math.round((v + b[i]) / 2)) as [number, number, number];
    expect(decodeId(...mid, 255)).toBeNull();
  });
  it('counts pixel pairs and turns them into party shares', () => {
    const px = (ids: number[]) => new Uint8ClampedArray(ids.flatMap((d) => (d ? [...encodeId(d), 255] : [0, 0, 0, 0])));
    // later district 1 sits on earlier districts 7 (3 px) and 8 (1 px); a transparent pixel is ignored
    const overlap = countOverlap(px([1, 1, 1, 1, 0]), px([7, 7, 7, 8, 7]));
    expect([...overlap.get(1)!]).toEqual([[7, 3], [8, 1]]);
    const [share] = landShares(overlap, [seat(7, 'R'), seat(8, 'D')], [seat(1, 'D')]);
    expect(share.shares).toMatchObject({ R: 0.75, D: 0.25 });
    expect(share.changed).toBe(0.75);
  });
});

describe('compare url state', () => {
  it('resolves the baseline year', () => {
    expect(compareFrom(2018, 'prev')).toBe(2016);
    expect(compareFrom(2018, 2010)).toBe(2010);
    expect(compareFrom(2018, 2020)).toBeNull();
    expect(compareFrom(2002, 'prev')).toBeNull();
    expect(compareFrom(2018, null)).toBeNull();
  });
  it('falls back to the previous election when the baseline is no longer earlier', () => {
    expect(normalizeCompare(2012, 2016)).toBe('prev');
    expect(normalizeCompare(2020, 2016)).toBe(2016);
  });
  it('round-trips through the hash', () => {
    const s = parseHash('#chamber=congress&mode=historical&year=2022&compare=2020');
    expect(s.compare).toBe(2020);
    expect(parseHash(toHash(s))).toEqual(s);
    expect(parseHash('#mode=historical&year=2018&compare=prev').compare).toBe('prev');
    expect(parseHash('#mode=historical&year=2018&compare=1999').compare).toBeNull();
    expect(toHash(parseHash('#chamber=house'))).not.toContain('compare');
  });
});
