import { describe, expect, it } from 'vitest';
import { competitiveness, composition, districtHistory, electedMember, previousRace, seatsFor, servingMember, trend } from './members';
import { fmtMargin, fmtSwing, marginBand, marginClass, swing } from './results';
import type { HistoryFile, MemberFile, RaceResult, ResultsFile } from './types';

const file: MemberFile = {
  chamber: 'senate',
  label: 'Texas Senate',
  generated: '2026-11-03T00:00:00Z',
  source: 'test',
  sourceUrl: '',
  memberUrl: 'https://example.test/member?id=',
  years: {
    '2024': {
      legislature: 89,
      districts: {
        '4': [
          { name: 'Original', party: 'R', start: '2023-01-10', end: '2025-10-02', lrlId: 1 },
          { name: 'Replacement', party: 'R', start: '2026-05-19', end: '2027-01-12', lrlId: 2 },
        ],
        '9': [
          { name: 'Resigned', party: 'R', start: '2023-01-10', end: '2025-06-18' },
          { name: 'Flipped', party: 'D', start: '2026-02-13', end: '2027-01-12' },
        ],
      },
    },
  },
};

describe('member selection', () => {
  it('historical mode uses the general-election winner; current mode uses whoever serves today', () => {
    const list = file.years['2024'].districts['9'];
    expect(electedMember(list)?.name).toBe('Resigned');
    expect(servingMember(list, '2026-11-03')?.name).toBe('Flipped');
    expect(servingMember(list, '2025-12-01')).toBeNull(); // vacant between resignation and special
  });

  it('skips electees who were never sworn in for current mode', () => {
    expect(servingMember([{ name: 'X', party: 'R', start: null, end: null, neverSworn: true }], '2026-01-01')).toBeNull();
  });

  it('builds one seat per district in the plan and counts parties', () => {
    const seats = seatsFor(file, 'senate', 2024, 'current', '2026-11-03');
    expect(seats).toHaveLength(31);
    expect(seats[8]).toMatchObject({ district: 9, party: 'D' });
    expect(seats[0].party).toBe('vacant'); // not in the fixture
    const c = composition(seats, 2024);
    expect(c.counts).toEqual({ vacant: 29, R: 1, D: 1 });
  });

  it('marks pending election years without members', () => {
    const seats = seatsFor(file, 'congress', 2026, 'historical');
    expect(seats).toHaveLength(38);
    expect(seats.every((s) => s.party === 'pending')).toBe(true);
    expect(trend(null, 'congress').at(-1)?.pending).toBe(true);
  });

  it('flags redrawn plans in a district history', () => {
    const rows = districtHistory(file, 'senate', 4);
    expect(rows.find((r) => r.year === 2012)?.redrawn).toBe(true);
    expect(rows.find((r) => r.year === 2014)?.redrawn).toBe(false);
    expect(rows.find((r) => r.year === 2022)).toMatchObject({ plan: 'PLANS2168', redrawn: true });
    expect(rows.find((r) => r.year === 2024)?.members.map((m) => m.name)).toEqual(['Original', 'Replacement']);
  });

  describe('live results', () => {
    const race = (status: RaceResult['status'], cands: [string, string, number, boolean?][]): RaceResult => {
      const total = cands.reduce((t, c) => t + c[2], 0);
      return {
        status,
        eevp: 40,
        totalVotes: total,
        candidates: cands.map(([name, party, votes, winner]) => ({ name, party, votes, pct: total ? (100 * votes) / total : 0, winner: !!winner, incumbent: false })),
      };
    };
    const results: ResultsFile = {
      year: 2026,
      generated: '2026-11-04T03:00:00Z',
      sourceLastModified: null,
      source: 'test',
      sourceUrl: '',
      chambers: {
        house: {},
        congress: {},
        senate: {
          '1': race('called', [['Winner', 'R', 600, true], ['Loser', 'D', 400]]),
          '2': race('leading', [['Ahead', 'D', 510], ['Behind', 'R', 490]]),
          '3': race('no-votes', [['A', 'D', 0], ['B', 'R', 0]]),
          '5': race('uncontested', [['Solo', 'D', 0, true]]),
        },
      },
    };
    const live = { ...file, years: { ...file.years } };

    it('fills a pending year from results and keeps holdovers for seats not on the ballot', () => {
      const seats = seatsFor(live, 'senate', 2026, 'historical', '2026-11-03', results);
      expect(seats[0]).toMatchObject({ party: 'R', leading: false, member: { name: 'Winner' } });
      expect(seats[1]).toMatchObject({ party: 'D', leading: true, member: { name: 'Ahead' } });
      expect(seats[2]).toMatchObject({ party: 'pending', member: null });
      expect(seats[4]).toMatchObject({ party: 'D', leading: false });
      // SD 9 isn't up: whoever serves today (from the 2024 roster) holds it
      expect(seats[8]).toMatchObject({ party: 'D', holdover: true, member: { name: 'Flipped' } });
      expect(seats[3]).toMatchObject({ party: 'R', holdover: true, member: { name: 'Replacement' } });
      // not on the ballot and missing from the roster: unknown, not vacant
      expect(seats[10]).toMatchObject({ party: 'pending', member: null });

      const c = composition(seats, 2026);
      expect(c).toMatchObject({ pending: false, live: true, leading: { D: 1 } });
      expect(c.counts).toEqual({ R: 2, D: 2, pending: 26 }); // 1 with no votes + 25 not in the fixture
      expect(trend(live, 'senate', results).at(-1)?.live).toBe(true);
    });

    it('ignores results for other years and leaves past years alone', () => {
      expect(seatsFor(live, 'senate', 2026, 'historical', '2026-11-03', { ...results, year: 2028 }).every((s) => s.party === 'pending')).toBe(true);
      expect(seatsFor(live, 'senate', 2024, 'historical', '2026-11-03', results)[8].result).toBeUndefined();
      expect(composition(seatsFor(live, 'senate', 2026, 'historical'), 2026).pending).toBe(true);
    });
  });
});

describe('certified history', () => {
  const race = (status: RaceResult['status'], cands: [string, string, number][]): RaceResult => {
    const total = cands.reduce((t, c) => t + c[2], 0);
    return {
      status,
      eevp: 100,
      totalVotes: total,
      candidates: cands.map(([name, party, votes], i) => ({ name, party, votes, pct: total ? Math.round((1000 * votes) / total) / 10 : 0, winner: i === 0 && status !== 'runoff', incumbent: false })),
    };
  };
  const history: HistoryFile = {
    chamber: 'senate',
    generated: '',
    sources: { sos: { label: '', url: '' }, tlc: { label: '', url: '' } },
    years: {
      '2018': { source: 'sos', districts: { '9': race('final', [['Old', 'R', 600], ['Opp', 'D', 400]]) } }, // PLANS172
      '2022': { source: 'tlc', districts: { '9': race('final', [['Resigned', 'R', 550], ['Opp', 'D', 450]]), '4': race('uncontested', [['Original', 'R', 0]]) } },
      '2024': { source: 'tlc', districts: { '4': race('final', [['Original', 'R', 700], ['Opp', 'D', 300]]) } },
    },
  };

  it('attaches the race each seat was won in, using the earlier race for Senate holdovers', () => {
    const seats = seatsFor(file, 'senate', 2024, 'historical', '2026-11-03', null, history);
    expect(seats[3]).toMatchObject({ resultYear: 2024, prev: { year: 2022 } });
    expect(seats[3].result?.candidates[0].name).toBe('Original');
    // SD 9 wasn't on the 2024 ballot: its result is the 2022 race
    expect(seats[8]).toMatchObject({ resultYear: 2022, prev: { year: 2020, redrawn: true } });
    expect(seats[8].live).toBeUndefined();
    expect(composition(seats, 2024).live).toBe(false);
  });

  it('compares with the previous race on the same map only', () => {
    expect(previousRace(history, 'senate', 2024, 4)).toMatchObject({ year: 2022 });
    expect(previousRace(history, 'senate', 2022, 9)).toEqual({ year: 2020, redrawn: true });
    expect(previousRace(history, 'congress', 2026, 1)).toEqual({ year: 2024, redrawn: true }); // PLANC2333 is new
    expect(previousRace(null, 'senate', 2024, 4)).toBeNull();
  });

  it('live holdovers show their 2024 result; live races compare with the last one', () => {
    const results: ResultsFile = {
      year: 2026, generated: '', sourceLastModified: null, source: '', sourceUrl: '',
      chambers: { house: {}, congress: {}, senate: { '9': { ...race('leading', [['Ahead', 'D', 520], ['Behind', 'R', 480]]), eevp: 30 } } },
    };
    const seats = seatsFor(file, 'senate', 2026, 'historical', '2026-11-03', results, history);
    expect(seats[8]).toMatchObject({ live: true, leading: true, resultYear: 2026, prev: { year: 2022 } });
    expect(swing(seats[8].result!, seats[8].prev!.result!)).toBe(14); // D+4 now vs R+10 in 2022
    expect(seats[3]).toMatchObject({ holdover: true, resultYear: 2024 });
    expect(seats[3].live).toBeUndefined();
  });

  it('bands margins and counts competitiveness', () => {
    expect(marginBand(race('final', [['A', 'R', 52], ['B', 'D', 48]]))).toBe('tossup');
    expect(marginBand(race('final', [['A', 'D', 53], ['B', 'R', 47]]))).toBe('lean');
    expect(marginBand(race('final', [['A', 'D', 56], ['B', 'R', 44]]))).toBe('likely');
    expect(marginBand(race('final', [['A', 'R', 60], ['B', 'D', 40]]))).toBe('safe');
    expect(marginBand(race('uncontested', [['A', 'R', 0]]))).toBe('uncontested');
    expect(marginBand(race('runoff', [['A', 'R', 48], ['B', 'D', 30], ['C', 'D', 22]]))).toBeNull();
    expect(fmtMargin(race('final', [['A', 'R', 60], ['B', 'D', 40]]))).toBe('R +20.0');
    expect(fmtSwing(-3.14)).toBe('R +3.1');
    expect(marginClass('D', 'tossup')).toBe('m-dem-1');
    expect(marginClass('R', 'uncontested')).toBe('m-rep-5');
    expect(marginClass('L', 'safe')).toBe('p-ind');
    // no swing when either race lacks a D-vs-R contest
    expect(swing(race('final', [['A', 'R', 60], ['B', 'L', 40]]), race('final', [['A', 'R', 60], ['B', 'D', 40]]))).toBeNull();

    const seats = seatsFor(file, 'senate', 2024, 'historical', '2026-11-03', null, history);
    const c = competitiveness(seats);
    // SD 4 (2024, R+40) is safe; SD 9 (2022 holdover, R+10) is likely; the rest have no results
    expect(c.bands.R).toEqual({ tossup: 0, lean: 0, likely: 1, safe: 1, uncontested: 0 });
    expect(c).toMatchObject({ none: 29, uncalled: 0, total: 31 });
  });

  it('adds each year\'s race to the district history', () => {
    const rows = districtHistory(file, 'senate', 9, history);
    expect(rows.find((r) => r.year === 2022)?.result?.candidates[0].name).toBe('Resigned');
    expect(rows.find((r) => r.year === 2024)?.result).toBeUndefined();
  });
});
