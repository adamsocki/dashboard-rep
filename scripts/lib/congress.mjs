// Helpers for the unitedstates/congress-legislators dataset.

/** Congress number in session on an ISO date (a Congress begins Jan 3 of an odd year). */
export function congressForDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  let n = Math.floor((y - 1789) / 2) + 1;
  if (y % 2 === 1 && m === 1 && d < 3) n -= 1;
  return n;
}

/** General-election year that seated a Congress (119th -> 2024). */
export const electionForCongress = (n) => 1786 + 2 * n;
export const congressForElection = (year) => (year - 1786) / 2;

const PARTY = { Democrat: 'D', Republican: 'R', Independent: 'I', Libertarian: 'L' };
export const partyCode = (p) => PARTY[p] || (p ? p[0].toUpperCase() : '?');

/** Party at a given date, honoring party_affiliations on a term when present. */
function partyAt(term, iso) {
  if (Array.isArray(term.party_affiliations)) {
    const hit = term.party_affiliations.find((a) => a.start <= iso && iso <= a.end);
    if (hit) return hit.party;
  }
  return term.party;
}

/**
 * Collect Texas U.S. House terms into { [electionYear]: { [district]: [member...] } }.
 * @param legislators combined current + historical arrays
 * @param years election years to include
 */
export function texasHouseByElection(legislators, years) {
  const wanted = new Set(years.map(congressForElection));
  const out = Object.fromEntries(years.map((y) => [y, {}]));
  for (const person of legislators) {
    const name = person.name.official_full || [person.name.first, person.name.middle, person.name.last, person.name.suffix].filter(Boolean).join(' ');
    for (const term of person.terms) {
      if (term.type !== 'rep' || term.state !== 'TX') continue;
      const congress = congressForDate(term.start);
      if (!wanted.has(congress)) continue;
      const year = electionForCongress(congress);
      const district = term.district;
      const party = partyAt(term, term.start);
      const endParty = partyAt(term, term.end);
      // Seated more than ~2 months after the Congress opened => special election.
      const opened = `${year + 1}-01-03`;
      const special = daysBetween(opened, term.start) > 60;
      (out[year][district] ||= []).push({
        name,
        party: partyCode(party),
        start: term.start,
        end: term.end,
        special,
        note: endParty !== party ? `Switched to ${endParty} during term` : '',
        bioguide: person.id.bioguide,
        url: term.url || null,
      });
    }
  }
  for (const districts of Object.values(out)) {
    for (const list of Object.values(districts)) list.sort((a, b) => a.start.localeCompare(b.start));
  }
  return out;
}

function daysBetween(a, b) {
  return (Date.parse(b) - Date.parse(a)) / 86400000;
}
