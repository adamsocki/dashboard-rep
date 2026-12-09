// Parsers for Texas Legislative Reference Library committee pages:
// cmtes.cfm?from=session&session=88 (committees of one legislature) and
// cmtesDisplay.cfm?cmteID=12163&session=88-0 (one committee's members).
// Member links carry LRL member ids, the same ids as public/data/members/{house,senate}.json.
import * as cheerio from 'cheerio';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const CHAMBER = { House: 'H', Senate: 'S' };

/** House and Senate committees of one legislature (joint committees are skipped). */
export function parseCommitteeList(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('#tableToSort tbody tr').each((_, tr) => {
    const td = $(tr).find('td');
    const chamber = CHAMBER[clean(td.eq(1).text())];
    const a = td.eq(2).find('a').first();
    const href = a.attr('href') ?? '';
    const id = /cmteID=(\d+)/.exec(href)?.[1];
    const session = /session=([\d-]+)/.exec(href)?.[1];
    if (chamber && id && session) out.push({ id: Number(id), chamber, name: clean(a.text()), session });
  });
  return out;
}

/** Members in LRL order: "Name, Chair", "Name, Vice Chair", then plain names. */
export function parseCommitteeMembers(html) {
  const $ = cheerio.load(html);
  const members = [];
  $('ul.landing li').each((_, li) => {
    const a = $(li).find('a[href*="memberID="]').first();
    if (!a.length) return;
    const lrlId = Number(/memberID=(\d+)/.exec(a.attr('href') ?? '')?.[1]) || null;
    const after = clean($(li).text()).slice(clean(a.text()).length).replace(/^,\s*/, '').toLowerCase();
    members.push({ lrlId, name: clean(a.text()), role: after ? after.replace(/[\s\-–—]+/g, '-') : 'member' });
  });
  return members;
}
