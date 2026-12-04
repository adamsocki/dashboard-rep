import { useEffect, useMemo, useState } from 'react';
import { authoredBy, facets, filterBills, parseHash, subjectLabel, toHash, type Bill, type BillsState, type Legislator, type Snapshot } from './filter';

const base = import.meta.env.BASE_URL;
const PAGE = 100;
const CHAMBER = { H: 'House', S: 'Senate' } as const;
const CHAMBER_SLUG = { H: 'house', S: 'senate' } as const;
const PARTY = { D: 'Democratic', R: 'Republican', I: 'Independent' } as Record<string, string>;

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

function useHash(): [BillsState, (next: Partial<BillsState>, replace?: boolean) => void] {
  const [state, setState] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => setState(parseHash(location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const update = (next: Partial<BillsState>, replace = false) => {
    const merged = { ...state, ...next };
    const url = location.pathname + location.search + toHash(merged);
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
    setState(merged);
  };
  return [state, update];
}

function Authors({ bill, byId, onOpen }: { bill: Bill; byId: Map<string, Legislator>; onOpen: (id: string) => void }) {
  return (
    <>
      {bill.authors.map((name, i) => {
        const id = bill.author_ids[i];
        return (
          <span key={i}>
            {i > 0 && ', '}
            {id && byId.has(id) ? (
              <a href={`#legislator=${id}`} onClick={(e) => { e.preventDefault(); onOpen(id); }}>{name}</a>
            ) : (
              name
            )}
          </span>
        );
      })}
    </>
  );
}

function BillRow({ bill, byId, open, onOpen, onToggle, onPick }: {
  bill: Bill; byId: Map<string, Legislator>; open: boolean; onOpen: (id: string) => void; onToggle: (id: string) => void; onPick: (key: 'keyword' | 'subject', value: string) => void;
}) {
  const list = (label: string, names: string[]) => (names.length ? <p><b>{label}</b> {names.join(', ')}</p> : null);
  return (
    <li className="bill" id={bill.bill_id.replace(' ', '-')}>
      <button className="bill-head" aria-expanded={open} onClick={() => onToggle(bill.bill_id)}>
        <b>{bill.bill_id}</b> <span>{bill.caption}</span>
      </button>
      <p className="bill-meta">
        <Authors bill={bill} byId={byId} onOpen={onOpen} />
        {bill.filed_date && <span> · Filed {bill.filed_date}</span>}
        {bill.keywords.map((k) => (
          <button key={k} className="tag" onClick={() => onPick('keyword', k)}>{k}</button>
        ))}
      </p>
      {open && (
        <div className="bill-detail">
          {list('Coauthors', bill.coauthors)}
          {list('Sponsors', bill.sponsors)}
          {bill.companions && <p><b>Companions</b> {bill.companions}</p>}
          {(bill.house_committee || bill.senate_committee) && <p><b>Committee</b> {[bill.house_committee, bill.senate_committee].filter(Boolean).join(' · ')}</p>}
          {bill.last_action && <p><b>Last action</b> {bill.last_action}</p>}
          {bill.subjects.length > 0 && (
            <p><b>Subjects</b>{' '}
              {bill.subjects.map((s) => <button key={s} className="tag" onClick={() => onPick('subject', s)}>{subjectLabel(s)}</button>)}
            </p>
          )}
          <p>
            <a href={bill.tlo_url} target="_blank" rel="noreferrer">Texas Legislature Online</a>
            {bill.text_html_url && <> · <a href={bill.text_html_url} target="_blank" rel="noreferrer">Text{bill.text_version && ` (${bill.text_version})`}</a></>}
            {bill.text_pdf_url && <> · <a href={bill.text_pdf_url} target="_blank" rel="noreferrer">PDF</a></>}
          </p>
        </div>
      )}
    </li>
  );
}

function Profile({ person, session, count, onClose }: { person: Legislator; session: string; count: number; onClose: () => void }) {
  const legislature = Number(session.slice(0, 2));
  const slug = CHAMBER_SLUG[person.chamber];
  const district = person.district
    ? `${base}#chamber=${slug}&mode=historical&year=2026&district=${person.district}&results=live`
    : null;
  const tlo = `https://capitol.texas.gov/Members/MemberInfo.aspx?Leg=${legislature}&Chamber=${person.chamber}&Code=${person.id}`;
  return (
    <section className="profile" aria-label="Legislator profile">
      <button className="tag close" onClick={onClose}>Close</button>
      <p className="eyebrow">Legislator profile</p>
      <h2>{person.name}</h2>
      <p>
        {CHAMBER[person.chamber]} · {person.district ? `District ${person.district}` : 'District not verified'}
        {person.party && ` · ${PARTY[person.party] ?? person.party}`}
      </p>
      <p>
        {district && <><a href={district}>District election history</a> · </>}
        <a href={tlo} target="_blank" rel="noreferrer">Texas Legislature Online</a>
        {person.lrl_url && <> · <a href={person.lrl_url} target="_blank" rel="noreferrer">Legislative Reference Library</a></>}
      </p>
      {person.service.length > 0 && (
        <>
          <h3>Earlier service</h3>
          <ul className="service">
            {person.service.map((t) => (
              <li key={t.legislature}>
                {ordinal(t.legislature)} Legislature ({2 * t.legislature + 1847}–{2 * t.legislature + 1848}) · {CHAMBER[t.chamber]} District {t.district} · {t.party}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Authored bills <span className="muted">({count} in {session})</span></h3>
    </section>
  );
}

export default function BillsApp() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [state, update] = useHash();
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${base}data/bills-90R.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then(setData)
      .catch((e) => setError(`Bills did not load (${e.message}).`));
  }, []);

  const byId = useMemo(() => new Map((data?.legislators ?? []).map((p) => [p.id, p])), [data]);
  const person = state.legislator ? byId.get(state.legislator) : undefined;
  const scope = useMemo(() => (data ? (person ? authoredBy(data.bills, person.id) : data.bills) : []), [data, person]);
  const rows = useMemo(() => filterBills(scope, state), [scope, state]);
  const f = useMemo(() => facets(scope), [scope]);
  useEffect(() => setShown(PAGE), [state]);
  useEffect(() => {
    if (state.bill) setOpen(state.bill);
  }, [state.bill]);

  const set = (next: Partial<BillsState>, replace = false) => update({ ...next, bill: '' }, replace);
  const toggle = (id: string) => setOpen((cur) => (cur === id ? null : id));

  return (
    <div className="app bills-app">
      <header className="masthead">
        <div>
          <p className="eyebrow">Texas · Legislature {data?.session ?? ''}</p>
          <h1>Bills</h1>
        </div>
        <a className="home-link" href={base}>← Districts &amp; representation</a>
      </header>

      {error && <p role="alert">{error}</p>}
      {!data && !error && <p className="muted" role="status">Loading…</p>}

      {data && (
        <>
          {state.legislator && !person && <p role="alert">Legislator not found. <a href={base + 'bills/'}>All bills</a></p>}
          {person && <Profile person={person} session={data.session} count={scope.length} onClose={() => set({ legislator: '' })} />}

          <div className="controls bills-controls">
            <label className="control grow">
              <span className="control-label">Search</span>
              <input type="search" value={state.q} placeholder="Caption, bill number, author, subject, keyword" onChange={(e) => set({ q: e.target.value }, true)} />
            </label>
            <label className="control">
              <span className="control-label">Type</span>
              <select value={state.type} onChange={(e) => set({ type: e.target.value })}>
                <option value="">All types</option>
                {f.types.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.count})</option>)}
              </select>
            </label>
            <label className="control">
              <span className="control-label">Keyword</span>
              <select value={state.keyword} onChange={(e) => set({ keyword: e.target.value })}>
                <option value="">All keywords</option>
                {f.keywords.map((k) => <option key={k.name} value={k.name}>{k.name} ({k.count})</option>)}
              </select>
            </label>
            <label className="control">
              <span className="control-label">Subject</span>
              <select value={state.subject} onChange={(e) => set({ subject: e.target.value })}>
                <option value="">All subjects</option>
                {f.subjects.map((s) => <option key={s.name} value={s.name}>{subjectLabel(s.name)} ({s.count})</option>)}
              </select>
            </label>
          </div>

          <p className="muted" role="status">
            {rows.length.toLocaleString()} of {scope.length.toLocaleString()} bills · updated {data.generated_at.slice(0, 10)}
            {(state.q || state.type || state.keyword || state.subject) && <> · <button className="tag" onClick={() => set({ q: '', type: '', keyword: '', subject: '' })}>Clear filters</button></>}
          </p>

          <ul className="bill-list">
            {rows.slice(0, shown).map((b) => (
              <BillRow key={b.bill_id} bill={b} byId={byId} open={open === b.bill_id} onToggle={toggle}
                onOpen={(id) => set({ legislator: id })} onPick={(key, value) => set({ [key]: value })} />
            ))}
          </ul>
          {rows.length > shown && <button className="more" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more</button>}
          <p className="muted source">{data.source}</p>
        </>
      )}
    </div>
  );
}
