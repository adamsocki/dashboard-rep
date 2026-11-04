import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeResults, resultParty, summarize } from './lib/results.mjs';

const feed = JSON.parse(readFileSync(new URL('./fixtures/results-flat-sample.json', import.meta.url), 'utf8'));
const out = normalizeResults(feed, { generated: '2026-11-04T03:36:00.000Z', sourceLastModified: '2026-11-04T03:33:21.000Z' });

describe('live results normalizer', () => {
  it('keeps only district races for the three chambers', () => {
    expect(Object.keys(out.chambers.house).sort()).toEqual(['1', '3', '60', '93']);
    expect(Object.keys(out.chambers.senate)).toEqual(['13']);
    expect(Object.keys(out.chambers.congress)).toEqual(['2']);
    expect(out).toMatchObject({ year: 2026, sourceLastModified: '2026-11-04T03:33:21.000Z' });
  });

  it('uses the general election, not the special for the unexpired term', () => {
    expect(out.chambers.house['93'].candidates[0]).toMatchObject({ name: 'Ericka Lomick', votes: 31357 });
  });

  it('assigns statuses', () => {
    expect(out.chambers.house['60'].status).toBe('called');
    expect(out.chambers.house['60'].candidates[0]).toMatchObject({ name: 'Mike Olcott', party: 'R', winner: true });
    expect(out.chambers.house['1'].status).toBe('leading');
    expect(out.chambers.house['3'].status).toBe('no-votes');
    expect(out.chambers.senate['13']).toMatchObject({ status: 'uncontested', candidates: [{ name: 'Borris L. Miles', party: 'D', winner: true, incumbent: true }] });
  });

  it('sorts by votes and computes shares', () => {
    const hd1 = out.chambers.house['1'];
    expect(hd1.candidates.map((c) => [c.name, c.party, c.pct])).toEqual([['Chris Spencer', 'R', 72.9], ['Sean Huffman', 'D', 27.1]]);
    expect(hd1).toMatchObject({ eevp: 23.64, totalVotes: 16022 });
    expect(out.chambers.house['3'].candidates.every((c) => c.pct === 0)).toBe(true);
  });

  it('maps party names and rejects bad feeds', () => {
    expect(['Democrat', 'Republican', 'Libertarian', 'Green', 'Independent'].map(resultParty)).toEqual(['D', 'R', 'L', 'G', 'I']);
    expect(() => normalizeResults({})).toThrow();
    expect(() => normalizeResults(feed.filter((c) => c.office !== 'Texas Senate'))).toThrow(/senate/);
    expect(summarize(out)).toBe('house 1 called · 2 leading · 1 no votes | senate 1 called · 0 leading · 0 no votes | congress 0 called · 1 leading · 0 no votes');
  });
});
