export interface Bill {
  bill_id: string;
  bill_type: string;
  bill_number: number;
  caption: string;
  authors: string[];
  author_ids: (string | null)[];
  coauthors: string[];
  sponsors: string[];
  subjects: string[];
  companions: string;
  house_committee: string;
  senate_committee: string;
  last_action: string;
  last_action_date: string;
  filed_date: string;
  text_version: string;
  text_html_url: string;
  text_pdf_url: string;
  tlo_url: string;
  keywords: string[];
}

export interface Term {
  legislature: number;
  chamber: 'H' | 'S';
  district: number;
  party: string;
  start: string;
  end: string | null;
}

export interface Legislator {
  id: string;
  name: string;
  chamber: 'H' | 'S';
  district: number | null;
  party: string | null;
  service: Term[];
  lrl_url: string | null;
}

export interface Snapshot {
  generated_at: string;
  session: string;
  count: number;
  source: string;
  legislators: Legislator[];
  bills: Bill[];
}

export interface Filters {
  q: string;
  type: string;
  keyword: string;
  subject: string;
}

export interface BillsState extends Filters {
  legislator: string;
  bill: string;
}

export interface Facet {
  name: string;
  count: number;
}

const TYPES = ['HB', 'SB', 'HJR', 'SJR', 'HCR', 'SCR', 'HR', 'SR'];

export const subjectLabel = (subject: string) => subject.replace(/\s*\([A-Z]\d+\)\s*$/, '');

function haystack(b: Bill): string {
  return [b.bill_id, b.caption, ...b.authors, ...b.keywords, ...b.subjects.map(subjectLabel)].join(' ').toLowerCase();
}

export function filterBills(bills: Bill[], f: Filters): Bill[] {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return bills.filter(
    (b) =>
      (!f.type || b.bill_type === f.type) &&
      (!f.keyword || b.keywords.includes(f.keyword)) &&
      (!f.subject || b.subjects.includes(f.subject)) &&
      words.every((w) => haystack(b).includes(w)),
  );
}

function count(names: string[], order?: string[]): Facet[] {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  const list = [...counts].map(([name, count]) => ({ name, count }));
  return order
    ? list.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
    : list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function facets(bills: Bill[]) {
  return {
    types: count(bills.map((b) => b.bill_type), TYPES),
    keywords: count(bills.flatMap((b) => b.keywords)),
    subjects: count(bills.flatMap((b) => b.subjects)),
  };
}

export const authoredBy = (bills: Bill[], id: string) => bills.filter((b) => b.author_ids.includes(id));

export function parseHash(hash: string): BillsState {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const type = p.get('type') ?? '';
  const legislator = p.get('legislator') ?? '';
  const bill = p.get('bill') ?? '';
  return {
    q: (p.get('q') ?? '').slice(0, 200),
    type: TYPES.includes(type) ? type : '',
    keyword: (p.get('keyword') ?? '').slice(0, 40),
    subject: (p.get('subject') ?? '').slice(0, 200),
    legislator: /^A\d{4}$/.test(legislator) ? legislator : '',
    bill: /^[A-Z]{2,4} \d{1,5}$/.test(bill) ? bill : '',
  };
}

export function toHash(s: BillsState): string {
  const p = new URLSearchParams();
  for (const key of ['q', 'type', 'keyword', 'subject', 'legislator', 'bill'] as const) if (s[key]) p.set(key, s[key]);
  const text = p.toString();
  return text ? '#' + text : '';
}
