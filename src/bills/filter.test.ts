import { describe, expect, it } from 'vitest';
import { authoredBy, byDay, facets, shortlisted, filterBills, parseHash, subjectLabel, toHash, type Bill } from './filter';

function bill(over: Partial<Bill>): Bill {
  return {
    bill_id: 'HB 1', bill_type: 'HB', bill_number: 1, caption: 'Relating to roads.', authors: ['Bucy'], author_ids: ['A3595'],
    coauthors: [], sponsors: [], subjects: ['Roads (T1)'], companions: '', house_committee: '', senate_committee: '',
    last_action: '', last_action_date: '', filed_date: '', text_version: '', text_html_url: '', text_pdf_url: '',
    tlo_url: '', keywords: [], ...over,
  };
}

const bills = [
  bill({}),
  bill({ bill_id: 'SB 5', bill_type: 'SB', bill_number: 5, caption: 'Relating to light rail.', authors: ['Zaffirini', 'West'], author_ids: ['A1000', null], keywords: ['transit'], subjects: ['Transit (T2)'] }),
  bill({ bill_id: 'HJR 3', bill_type: 'HJR', bill_number: 3, caption: 'Proposing an amendment on tolls.', authors: ['Bucy'], author_ids: ['A3595'], subjects: ['Roads (T1)', 'Tolls (T3)'] }),
];
const none = { q: '', type: '', keyword: '', subject: '' };
const ids = (list: Bill[]) => list.map((b) => b.bill_id);

describe('filterBills', () => {
  it('returns everything with no filters', () => expect(ids(filterBills(bills, none))).toEqual(['HB 1', 'SB 5', 'HJR 3']));
  it('matches every search word in caption, id, authors, keywords or subjects', () => {
    expect(ids(filterBills(bills, { ...none, q: 'light RAIL' }))).toEqual(['SB 5']);
    expect(ids(filterBills(bills, { ...none, q: 'zaffirini transit' }))).toEqual(['SB 5']);
    expect(ids(filterBills(bills, { ...none, q: 'bucy toll' }))).toEqual(['HJR 3']);
    expect(ids(filterBills(bills, { ...none, q: 'sb 5' }))).toEqual(['SB 5']);
  });
  it('filters by type, keyword and subject together', () => {
    expect(ids(filterBills(bills, { ...none, type: 'HJR' }))).toEqual(['HJR 3']);
    expect(ids(filterBills(bills, { ...none, keyword: 'transit' }))).toEqual(['SB 5']);
    expect(ids(filterBills(bills, { ...none, subject: 'Roads (T1)' }))).toEqual(['HB 1', 'HJR 3']);
    expect(ids(filterBills(bills, { ...none, subject: 'Roads (T1)', type: 'HB' }))).toEqual(['HB 1']);
  });
});

describe('facets and helpers', () => {
  it('counts types, keywords and subjects', () => {
    const f = facets(bills);
    expect(f.types).toEqual([{ name: 'HB', count: 1 }, { name: 'SB', count: 1 }, { name: 'HJR', count: 1 }]);
    expect(f.keywords).toEqual([{ name: 'transit', count: 1 }]);
    expect(f.subjects[0]).toEqual({ name: 'Roads (T1)', count: 2 });
  });
  it('lists bills where the person is an author', () => expect(ids(authoredBy(bills, 'A3595'))).toEqual(['HB 1', 'HJR 3']));
  it('strips the code from a subject label', () => expect(subjectLabel('Roads (T1)')).toBe('Roads'));
  it('round-trips the hash and ignores unknown values', () => {
    const s = { q: 'rail', type: 'SB', keyword: '', subject: '', legislator: 'A1000', bill: 'SB 5', view: 'reader' as const, day: '2026-11-10' };
    expect(parseHash(toHash(s))).toEqual(s);
    expect(parseHash('#legislator=not-an-id&type=XX').legislator).toBe('');
    expect(toHash(parseHash(''))).toBe('');
  });
});

describe('views', () => {
  it('parses and writes the view and day', () => {
    expect(parseHash('#view=topics').view).toBe('topics');
    expect(parseHash('#view=evil').view).toBe('bills');
    expect(parseHash('#day=2026-11-10').day).toBe('2026-11-10');
    expect(parseHash('#day=x').day).toBe('');
    expect(toHash({ ...parseHash(''), view: 'docket' })).toBe('#view=docket');
    expect(toHash(parseHash(''))).toBe('');
  });
  it('orders the shortlist by priority, then saved order; skips unknown bills', () => {
    const picks = [
      { bill_id: 'HJR 3', priority: '', order: 0 },
      { bill_id: 'SB 5', priority: 'high', order: 5 },
      { bill_id: 'HB 1', priority: 'high', order: 1 },
      { bill_id: 'HB 999', priority: 'high', order: 0 },
    ];
    expect(shortlisted(bills, picks).map((x) => x.bill.bill_id)).toEqual(['HB 1', 'SB 5', 'HJR 3']);
  });
  it('groups bills by filed day, newest first, undated last', () => {
    const dated = [bill({ filed_date: '2026-11-10' }), bill({ filed_date: '2026-11-12' }), bill({ filed_date: '' }), bill({ filed_date: '2026-11-12' })];
    expect(byDay(dated)).toEqual([{ name: '2026-11-12', count: 2 }, { name: '2026-11-10', count: 1 }, { name: '', count: 1 }]);
  });
});
