// Parsers for Texas Legislature Online committee pages:
// CommitteesMbrs.aspx?Chamber=H|S (list) and MembershipCmte.aspx?LegSess=89R&CmteCode=C470 (members).
import * as cheerio from 'cheerio';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** "2/13/2025" -> "2025-02-13"; null when it doesn't look like a date. */
export function isoFromUs(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(clean(text));
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

/** Committee links on a chamber list page, in TLO order (subcommittees follow their parent). */
export function parseCommitteeList(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('a.CmteList').each((_, a) => {
    const href = $(a).attr('href') ?? '';
    const code = /CmteCode=(\w+)/.exec(href)?.[1];
    const session = /LegSess=(\w+)/.exec(href)?.[1];
    if (code && session) out.push({ code, name: clean($(a).text()), session });
  });
  return out;
}

/** Members of one committee: chair, vice chair, then members in TLO order. */
export function parseCommitteeMembers(html) {
  const $ = cheerio.load(html);
  const cells = $('.grid-template-two-column_membershipcmte > div').toArray().slice(2); // skip "Position" / "Member" headers
  const members = [];
  let role = 'member';
  for (let i = 0; i + 1 < cells.length; i += 2) {
    const label = clean($(cells[i]).text()).toLowerCase();
    if (label) role = label === 'members' ? 'member' : label.replace(/\s+/g, '-');
    const a = $(cells[i + 1]).find('a').first();
    if (!a.length) continue;
    members.push({
      id: /LegCode=(\w+)/.exec(a.attr('href') ?? '')?.[1] ?? null,
      name: clean(a.text()).replace(/^(Rep\.|Sen\.)\s*/, ''),
      role,
    });
  }
  return { appointed: isoFromUs($('.appointmentValue').text()), members };
}
