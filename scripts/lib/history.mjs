// Parsers for past general-election results by district:
//   * Texas Secretary of State "Race Summary Report" pages (2002-2018, official canvass)
//   * Texas Legislative Council TED VTD files (2020+, official canvass, surnames only)
//   * the AP feed used by the Texas Tribune (2020+), only to fill in full names and incumbents
import { resultParty } from './results.mjs';

const SOS_PARTY = { REP: 'R', DEM: 'D', LIB: 'L', GRN: 'G', IND: 'I', 'W-I': 'W' };
const round1 = (n) => Math.round(n * 10) / 10;
const clean = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

/** "State Representative District 12" -> ['house', 12]; null for anything else (incl. unexpired terms). */
export function raceKey(label) {
  const s = clean(label).replace(/\s*-\s*$/, '');
  if (/unexpired/i.test(s)) return null;
  let m = s.match(/^State Representative,? District (\d+)$/i);
  if (m) return ['house', Number(m[1])];
  m = s.match(/^State Senator,? District (\d+)$/i);
  if (m) return ['senate', Number(m[1])];
  m = s.match(/^U\. ?S\. Representative,? District (\d+)$/i);
  if (m) return ['congress', Number(m[1])];
  return null;
}

/**
 * Builds a final result from [{name, party, votes, incumbent}].
 * One candidate = uncontested. `runoffRule` marks races where nobody passed 50%
 * (special elections) as going to a runoff.
 */
export function finalResult(cands, { runoffRule = false } = {}) {
  const total = cands.reduce((s, c) => s + c.votes, 0);
  const sorted = [...cands].sort((a, b) => b.votes - a.votes);
  // Write-ins don't appear on the ballot, so a race with one listed candidate counts as uncontested.
  const onBallot = sorted.filter((c) => c.party !== 'W').length;
  const status = onBallot <= 1 ? 'uncontested' : runoffRule && total && sorted[0].votes * 2 <= total ? 'runoff' : 'final';
  return {
    status,
    eevp: 100,
    totalVotes: total,
    candidates: sorted.map((c, i) => ({
      name: c.name,
      party: c.party,
      votes: c.votes,
      pct: total ? round1((100 * c.votes) / total) : 0,
      winner: i === 0 && status !== 'runoff',
      incumbent: Boolean(c.incumbent),
    })),
  };
}

/** Rows of an SOS Race Summary page as arrays of cell text (works with and without quoted attributes). */
function sosRows(html) {
  const rows = [];
  for (const tr of html.split(/<tr[^>]*>/i).slice(1)) {
    const cells = [...tr.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)].map((m) => ({ span: /colspan=["']?2/i.test(m[1]), text: clean(m[2].replace(/<[^>]+>/g, '')) }));
    if (cells.length) rows.push(cells);
  }
  return rows;
}

/** SOS Race Summary page -> { house: {d: RaceResult}, senate, congress } */
export function parseSosSummary(html, opts = {}) {
  const out = { house: {}, senate: {}, congress: {} };
  let key = null;
  let cands = [];
  const flush = () => {
    if (key && cands.length) out[key[0]][String(key[1])] = finalResult(cands, opts);
    key = null;
    cands = [];
  };
  for (const cells of sosRows(html)) {
    if (cells[0].span) {
      flush();
      key = raceKey(cells[0].text);
      continue;
    }
    if (!key || cells.length < 4) continue;
    const [, nameCell, partyCell, votesCell] = cells;
    const name = nameCell.text;
    if (!name || !/^[\d,]+$/.test(votesCell.text)) continue; // separators and "Race Total" rows
    const incumbent = /\(I\)\s*$/.test(name);
    cands.push({
      name: name.replace(/\s*\(I\)\s*$/, '').replace(/\s*-\s*$/, ''),
      party: SOS_PARTY[partyCell.text] ?? (partyCell.text ? partyCell.text[0] : 'I'),
      votes: Number(votesCell.text.replace(/,/g, '')),
      incumbent,
    });
  }
  flush();
  return out;
}

function csvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** TED VTD CSV ("CNTYVTD,VTDKEY,FletcherD_24G_U.S. Rep 7,...") -> [{surname, party, votes}] district totals. */
export function sumTed(csv) {
  const lines = csv.replace(/^﻿/, '').trim().split(/\r?\n/);
  const header = csvLine(lines[0]);
  const cols = header.slice(2).map((h) => {
    const m = h.match(/^(.*?)([A-Z])_\d{2}G_/);
    if (!m) throw new Error(`unexpected TED column "${h}"`);
    return { surname: m[1].trim(), party: m[2], votes: 0 };
  });
  for (const line of lines.slice(1)) {
    const v = csvLine(line);
    cols.forEach((c, i) => { c.votes += Number(v[i + 2]) || 0; });
  }
  return cols;
}

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

/** Full names and incumbency for TED surnames, from the matching AP contest (party + surname). */
export function matchAp(tedCands, apContest) {
  const ap = (apContest?.candidacies ?? []).map((c) => ({ name: c.name, party: resultParty(c.party), incumbent: Boolean(c.is_incumbent) }));
  return tedCands.map((t) => {
    const s = fold(t.surname);
    const hit =
      ap.find((a) => a.party === t.party && fold(a.name).endsWith(s)) ??
      ap.find((a) => a.party === t.party && fold(a.name).includes(s)) ??
      (ap.filter((a) => a.party === t.party).length === 1 ? ap.find((a) => a.party === t.party) : undefined);
    return { name: hit?.name ?? t.surname, party: t.party, votes: t.votes, incumbent: hit?.incumbent ?? false, matched: Boolean(hit) };
  });
}

/** AP feed -> { house: {d: contest}, ... } for general-election district races. */
export function apContests(feed) {
  const OFFICES = { 'Texas House': 'house', 'Texas Senate': 'senate', 'U.S. House': 'congress' };
  const out = { house: {}, senate: {}, congress: {} };
  for (const c of feed ?? []) {
    const k = OFFICES[c.office];
    if (k && c.division_type === 'district' && c.election_type === 'general') out[k][String(Number(c.office_division))] = c;
  }
  return out;
}

/** TED/CKAN resource name -> [chamber, district]. */
export function tedResourceKey(name) {
  const s = clean(name);
  if (/unexpired/i.test(s)) return null;
  let m = s.match(/^State Representative District (\d+)$/i);
  if (m) return ['house', Number(m[1])];
  m = s.match(/^State Senator District (\d+)$/i);
  if (m) return ['senate', Number(m[1])];
  m = s.match(/^U\.S\. Representative District (\d+)$/i);
  if (m) return ['congress', Number(m[1])];
  return null;
}
