// Parser for the Texas Legislative Reference Library "Texas Legislators: Past & Present"
// search results table (membersearch.cfm), searched by one legislature + one chamber.
import * as cheerio from 'cheerio';

const ordinal = (s) => Number(String(s).replace(/(st|nd|rd|th)\b/gi, '').trim());

/** Split an LRL cell whose values are separated by <br>, one value per service span. */
function brValues($, cell) {
  const html = $(cell).html() || '';
  return html
    .split(/<br\s*\/?>/i)
    .map((part) => cheerio.load(`<x>${part}</x>`)('x').text().replace(/\s+/g, ' ').trim())
    .filter((v) => v.length);
}

const PARTY = { D: 'D', R: 'R', I: 'I', U: 'I', L: 'L', G: 'G' };

/**
 * Parse one search result page.
 * @returns {Array<{lrlId:number,name:string,freshman:boolean,district:number|null,home:string,counties:string,
 *   spans:Array<{chamber:string,startYear:number,endYear:number,fromLeg:number,toLeg:number,party:string}>}>}
 */
export function parseMemberSearch(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('#tableToSort tbody tr').each((_, tr) => {
    const cells = $(tr).children('th,td').toArray();
    if (cells.length < 7) return;
    const link = $(cells[0]).find('a[href*="memberID="]').first();
    const href = link.attr('href') || '';
    const id = Number((href.match(/memberID=(\d+)/) || [])[1]);
    if (!id) return;
    // Name: the link text minus the image alt
    const name = link.text().replace(/\s+/g, ' ').trim();
    const notes = $(cells[1]).text().replace(/\s+/g, ' ').trim();
    const districtText = $(cells[2]).text().replace(/\s+/g, ' ').trim();
    const chambers = brValues($, cells[3]);
    const years = brValues($, cells[4]);
    const legs = brValues($, cells[5]);
    const parties = brValues($, cells[6]);
    const spans = chambers.map((chamber, i) => {
      const [startYear, endYear] = (years[i] || '').split('-').map((y) => Number(y.trim()));
      const legParts = (legs[i] || '').split('-').map((l) => ordinal(l));
      const fromLeg = legParts[0];
      const toLeg = legParts.length > 1 ? legParts[1] : legParts[0];
      const p = (parties[i] || '').trim().toUpperCase();
      return { chamber, startYear, endYear: endYear || startYear, fromLeg, toLeg, party: PARTY[p] || p || '?' };
    });
    out.push({
      lrlId: id,
      name,
      freshman: /\bF\b/.test(notes),
      district: /^\d+$/.test(districtText) ? Number(districtText) : null,
      home: cells[7] ? $(cells[7]).text().replace(/\s+/g, ' ').trim() : '',
      counties: cells[8] ? $(cells[8]).text().replace(/\s+/g, ' ').trim() : '',
      spans,
    });
  });
  return out;
}

/** The span covering legislature `leg` in `chamber` ('H' | 'S'), if any. */
export function spanFor(member, leg, chamber) {
  return member.spans.find((s) => s.chamber === chamber && s.fromLeg <= leg && leg <= s.toLeg) || null;
}

/** Best-effort party for a member in a legislature: exact span, else nearest span in any chamber. */
export function partyFor(member, leg, chamber) {
  const exact = spanFor(member, leg, chamber) || member.spans.find((s) => s.fromLeg <= leg && leg <= s.toLeg);
  if (exact) return exact.party;
  const nearest = [...member.spans].sort(
    (a, b) => Math.min(Math.abs(a.fromLeg - leg), Math.abs(a.toLeg - leg)) - Math.min(Math.abs(b.fromLeg - leg), Math.abs(b.toLeg - leg)),
  )[0];
  return nearest ? nearest.party : '?';
}

/** Legislature number convened after the general election held in `year` (2024 -> 89). */
export const legislatureForElection = (year) => (year - 1846) / 2;
export const electionForLegislature = (leg) => leg * 2 + 1846;

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "Jan 10, 2023" -> "2023-01-10" (null if unparseable) */
export function isoDate(text) {
  const m = String(text || '').match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (!m || !MONTHS[m[1].toLowerCase()]) return null;
  return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

const PARTY_WORD = { republican: 'R', democrat: 'D', democratic: 'D', independent: 'I', libertarian: 'L', green: 'G' };

/**
 * Parse the per-legislature service table on memberDisplay.cfm into
 * [{chamber, district, leg, start, end, neverSworn, party, note}].
 * A row whose Legislatures cell spans a range ("83rd - 85th") is expanded per legislature.
 */
export function parseMemberDisplay(html) {
  const $ = cheerio.load(html);
  const table = $('table')
    .filter((_, t) => $(t).find('th,td').first().closest('tr').text().includes('Dates of Service'))
    .first();
  const rows = [];
  table.find('tr').each((_, tr) => {
    const cells = $(tr).children('td').toArray().map((c) => $(c).text().replace(/ /g, ' ').replace(/\s+/g, ' ').trim());
    if (cells.length < 5 || !/^[HS]$/.test(cells[0])) return;
    const [chamber, districtText, dates, legsText, partyText, , note = ''] = cells;
    const legs = [...legsText.matchAll(/(\d+)(st|nd|rd|th)/gi)].map((m) => Number(m[1]));
    if (!legs.length) return;
    // "83rd - 85th" is a range; "90th 89th" (4-year Senate terms) lists each legislature.
    const legList = /\d(st|nd|rd|th)\s*-\s*\d/i.test(legsText) && legs.length === 2
      ? Array.from({ length: Math.abs(legs[1] - legs[0]) + 1 }, (_, k) => Math.min(...legs) + k)
      : [...new Set(legs)];
    const [startText, endText = ''] = dates.split(/\s+-\s*/);
    const neverSworn = /never sworn/i.test(dates);
    const party = PARTY_WORD[partyText.toLowerCase()] || (partyText ? partyText[0].toUpperCase() : '?');
    for (const leg of legList) {
      rows.push({
        chamber,
        district: Number(districtText) || null,
        leg,
        start: neverSworn ? null : isoDate(startText),
        end: neverSworn ? null : isoDate(endText),
        neverSworn,
        party,
        note: note.trim(),
      });
    }
  });
  return rows;
}
