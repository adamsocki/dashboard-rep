import { describe, expect, it } from 'vitest';
import { bodyLabel, congressForElection, legislatureForElection, planFor, planInfo, planUseLabel, yearsUsingPlan } from './plans';
import { parseHash, toHash } from './urlState';

describe('plans', () => {
  it('maps election years to the plan in force', () => {
    expect(planFor('house', 2012)).toBe('PLANH309');
    expect(planFor('house', 2020)).toBe('PLANH414');
    expect(planFor('congress', 2024)).toBe('PLANC2193');
    expect(planFor('congress', 2026)).toBe('PLANC2333');
    expect(planFor('senate', 2002)).toBe('PLANS100');
  });
  it('knows seat counts and usage ranges', () => {
    expect(planInfo('PLANC235').districts).toBe(36);
    expect(yearsUsingPlan('house', 'PLANH358')).toEqual([2014, 2016, 2018]);
    expect(planUseLabel('congress', 'PLANC2333')).toBe('2026 election');
  });
  it('labels the body seated after an election', () => {
    expect(legislatureForElection(2024)).toBe(89);
    expect(congressForElection(2024)).toBe(119);
    expect(bodyLabel('congress', 2024)).toBe('119th Congress (2025–26)');
    expect(bodyLabel('house', 2002)).toBe('78th Legislature (2003–04)');
  });
});

describe('url state', () => {
  it('round-trips and pins current mode to the latest certified election', () => {
    const s = parseHash('#chamber=senate&mode=historical&year=2010&district=7');
    expect(s).toMatchObject({ chamber: 'senate', mode: 'historical', year: 2010, district: 7 });
    expect(parseHash(toHash(s))).toEqual(s);
    expect(parseHash('#mode=current&year=2010').year).toBe(2024);
    expect(parseHash('#chamber=bogus&year=1999&mode=historical')).toMatchObject({ chamber: 'house', year: 2024 });
  });
  it('keeps basemap and opacity settings, defaulting to basemap on at 75%', () => {
    expect(parseHash('')).toMatchObject({ basemap: true, opacity: 0.75 });
    const s = parseHash('#basemap=0&opacity=40');
    expect(s).toMatchObject({ basemap: false, opacity: 0.4 });
    expect(toHash(s)).toContain('basemap=0');
    expect(toHash(s)).toContain('opacity=40');
    expect(parseHash('#opacity=abc').opacity).toBe(0.75);
    expect(parseHash('').results).toBe('pending');
    expect(toHash(parseHash('#mode=historical&year=2026&results=live'))).toContain('results=live');
    expect(parseHash('#opacity=250').opacity).toBe(1);
    expect(parseHash('#color=margin').colorBy).toBe('margin');
    expect(toHash(parseHash('#color=margin'))).toContain('color=margin');
    expect(parseHash('#color=bogus').colorBy).toBe('party');
  });
});
