// Normalizes the AP live-results feed used by the Texas Tribune results page
// (results_FLAT.json) into one small file the dashboard can read.

export const FEED_URL = 'https://s3.amazonaws.com/sos-test-2.texastribune.org/2026_general/republic_json/results_FLAT.json';
export const PAGE_URL = 'https://apps.texastribune.org/features/2026/texas-general-election-live-results-2026/';

const OFFICES = { 'Texas House': 'house', 'Texas Senate': 'senate', 'U.S. House': 'congress' };
const PARTY = { Democrat: 'D', Republican: 'R', Libertarian: 'L', Green: 'G', Independent: 'I' };
export const resultParty = (p) => PARTY[p] || (p ? p[0].toUpperCase() : 'I');

const round1 = (n) => Math.round(n * 10) / 10;

/** One contest -> { status, eevp, totalVotes, candidates } */
export function normalizeContest(c) {
  const total = c.total_votes || c.candidacies.reduce((s, x) => s + (x.votes || 0), 0);
  const candidates = c.candidacies
    .map((x) => ({
      name: x.name,
      party: resultParty(x.party),
      votes: x.votes || 0,
      pct: total ? round1((100 * (x.votes || 0)) / total) : 0,
      winner: Boolean(x.is_winner),
      incumbent: Boolean(x.is_incumbent),
    }))
    .sort((a, b) => b.votes - a.votes || Number(b.winner) - Number(a.winner));
  const hasWinner = candidates.some((x) => x.winner);
  const status =
    c.contest_result === 'uncontested' ? 'uncontested'
      : c.is_called && hasWinner ? 'called'
        : total > 0 ? 'leading'
          : 'no-votes';
  // A called race lists its winner first even if the vote order says otherwise.
  if (status === 'called' || status === 'uncontested') candidates.sort((a, b) => Number(b.winner) - Number(a.winner));
  return { status, eevp: c.eevp ?? 0, totalVotes: total, candidates };
}

/**
 * @param feed the parsed results_FLAT.json array
 * @param meta { generated, sourceLastModified }
 */
export function normalizeResults(feed, meta = {}) {
  if (!Array.isArray(feed)) throw new Error('results feed is not an array');
  const chambers = { house: {}, senate: {}, congress: {} };
  for (const c of feed) {
    const chamber = OFFICES[c.office];
    if (!chamber || c.division_type !== 'district') continue;
    // Special elections for unexpired terms duplicate some districts; the map shows the regular seat.
    if (c.election_type !== 'general') continue;
    const d = Number(c.office_division);
    if (!Number.isInteger(d) || d < 1 || !Array.isArray(c.candidacies)) continue;
    chambers[chamber][String(d)] = normalizeContest(c);
  }
  for (const [k, v] of Object.entries(chambers)) {
    if (!Object.keys(v).length) throw new Error(`results feed has no ${k} contests`);
  }
  return {
    year: 2026,
    generated: meta.generated ?? new Date().toISOString(),
    sourceLastModified: meta.sourceLastModified ?? null,
    source: 'Associated Press via The Texas Tribune',
    sourceUrl: PAGE_URL,
    chambers,
  };
}

/** "house 34 called · 101 leading · 15 no votes" */
export function summarize(results) {
  return Object.entries(results.chambers)
    .map(([k, v]) => {
      const n = { called: 0, leading: 0, 'no-votes': 0 };
      for (const r of Object.values(v)) n[r.status === 'uncontested' ? 'called' : r.status]++;
      return `${k} ${n.called} called · ${n.leading} leading · ${n['no-votes']} no votes`;
    })
    .join(' | ');
}
