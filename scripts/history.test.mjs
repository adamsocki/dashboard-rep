import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apContests, finalResult, matchAp, parseSosSummary, raceKey, sumTed, tedResourceKey } from './lib/history.mjs';

const fixture = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

describe('SOS race summary parser', () => {
  const r2012 = parseSosSummary(fixture('sos-2012-sample.html'));
  const r2018 = parseSosSummary(fixture('sos-2018-sample.html'));

  it('keeps only district races for the three chambers', () => {
    expect(Object.keys(r2012.house).sort()).toEqual(['1', '2']);
    expect(Object.keys(r2012.senate)).toEqual(['6']);
    expect(Object.keys(r2012.congress)).toEqual(['2']);
  });

  it('reads candidates, votes, incumbents and recomputes shares', () => {
    expect(r2012.house['1']).toMatchObject({ status: 'final', totalVotes: 50919, eevp: 100 });
    expect(r2012.house['1'].candidates).toEqual([
      { name: 'George Lavender', party: 'R', votes: 42080, pct: 82.6, winner: true, incumbent: false },
      { name: 'Tim Eason', party: 'L', votes: 8839, pct: 17.4, winner: false, incumbent: false },
    ]);
    // Winner listed second on the page; incumbent marker stripped.
    expect(r2012.senate['6'].candidates[0]).toMatchObject({ name: 'Mario V. Gallegos, Jr.', party: 'D', pct: 70.9, winner: true, incumbent: true });
    expect(r2012.house['2']).toMatchObject({ status: 'uncontested', totalVotes: 46025 });
  });

  it('handles the quoted-attribute 2018 page and trailing " - " in race names', () => {
    expect(r2018.congress['7'].candidates[0]).toMatchObject({ name: 'Lizzie Pannill Fletcher', party: 'D', votes: 127959, winner: true });
    expect(r2018.congress['7'].candidates[1]).toMatchObject({ name: 'John Culberson', incumbent: true });
    expect(r2018.house['2'].candidates[0]).toMatchObject({ name: 'Dan Flynn', incumbent: true });
  });

  it('skips unexpired-term races and other offices', () => {
    expect(raceKey('State Senator, District 22 - Unexpired Term')).toBeNull();
    expect(raceKey('Member, State Board of Education, District 5')).toBeNull();
    expect(raceKey('U. S. Representative District 38 - ')).toEqual(['congress', 38]);
    expect(raceKey('U.S. Representative, District 4')).toEqual(['congress', 4]);
    const html = `<table><tr><td colspan=2>State Senator, District 22 - Unexpired Term</td><td></td><td></td><td></td></tr>
      <tr><td></td><td>Somebody</td><td>REP</td><td align=right>1,000</td><td align=right>100.00%</td></tr></table>`;
    expect(parseSosSummary(html).senate).toEqual({});
  });

  it('marks special elections without a majority as runoffs', () => {
    const r = finalResult([{ name: 'A', party: 'R', votes: 48 }, { name: 'B', party: 'D', votes: 45 }, { name: 'C', party: 'D', votes: 7 }], { runoffRule: true });
    expect(r.status).toBe('runoff');
    expect(r.candidates.some((c) => c.winner)).toBe(false);
  });

  it('treats a race with only write-in opponents as uncontested', () => {
    const r = finalResult([{ name: 'Cole Hefner', party: 'R', votes: 74381 }, { name: 'Nichols', party: 'W', votes: 905 }]);
    expect(r.status).toBe('uncontested');
    expect(r.candidates[0]).toMatchObject({ winner: true, pct: 98.8 });
  });
});

describe('TLC TED + AP names', () => {
  const csv = [
    'CNTYVTD,VTDKEY,GonzalesR_20G_U.S. Rep 23,Ortiz JonesD_20G_U.S. Rep 23,VillelaL_20G_U.S. Rep 23',
    '"0291002",255,172,289,13',
    '"0291009",262,463,669,38',
    '',
  ].join('\r\n');
  const ap = {
    office: 'U.S. House', office_division: 23, division_type: 'district', election_type: 'general',
    candidacies: [
      { name: 'Tony Gonzales', party: 'Republican', votes: 149395, is_incumbent: false },
      { name: 'Gina Ortiz Jones', party: 'Democrat', votes: 137693, is_incumbent: false },
      { name: 'Beto Villela', party: 'Libertarian', votes: 8369, is_incumbent: false },
    ],
  };

  it('sums VTD rows into district totals', () => {
    expect(sumTed(csv)).toEqual([
      { surname: 'Gonzales', party: 'R', votes: 635 },
      { surname: 'Ortiz Jones', party: 'D', votes: 958 },
      { surname: 'Villela', party: 'L', votes: 51 },
    ]);
  });

  it('joins full names from AP by party and surname, keeping TLC votes', () => {
    const joined = matchAp(sumTed(csv), apContests([ap]).congress['23']);
    expect(joined.map((c) => [c.name, c.votes, c.matched])).toEqual([
      ['Tony Gonzales', 635, true],
      ['Gina Ortiz Jones', 958, true],
      ['Beto Villela', 51, true],
    ]);
    expect(matchAp([{ surname: 'Benton', party: 'W', votes: 116 }], apContests([ap]).congress['23'])[0]).toMatchObject({ name: 'Benton', matched: false });
  });

  it('maps CKAN resource names to districts', () => {
    expect(tedResourceKey('State Representative District 108')).toEqual(['house', 108]);
    expect(tedResourceKey('State Senator District 27')).toEqual(['senate', 27]);
    expect(tedResourceKey('U.S. Representative District 34')).toEqual(['congress', 34]);
    expect(tedResourceKey('President Vice-President')).toBeNull();
  });
});
