import { useEffect, useMemo, useState } from 'react';
import { authoredBy, byDay, facets, filterBills, parseHash, shortlisted, subjectLabel, toHash, VIEWS, type Bill, type BillsState, type Legislator, type Snapshot } from './filter';

const base = import.meta.env.BASE_URL;
const PAGE = 100;
const VIEW_LABEL = { bills: 'Bills', topics: 'Topics', docket: 'Docket', shortlist: 'Shortlist', reader: 'Reader' } as const;
const PRIORITY_LABEL: Record<string, string> = { high: 'High priority', medium: 'Medium priority', low: 'Low priority', '': 'No priority set' };
const dayLabel = (d: string) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'No date');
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

function BillRow({ bill, byId, open, onOpen, onToggle, onPick, bare }: {
  bare?: boolean; bill: Bill; byId: Map<string, Legislator>; open: boolean; onOpen: (id: string) => void; onToggle: (id: string) => void; onPick: (key: 'keyword' | 'subject', value: string) => void;
}) {
  const list = (label: string, names: string[]) => (names.length ? <p><b>{label}</b> {names.join(', ')}</p> : null);
  return (
    <li className="bill" id={bill.bill_id.replace(' ', '-')}>
      {!bare && (
        <button className="bill-head" aria-expanded={open} onClick={() => onToggle(bill.bill_id)}>
          <b>{bill.bill_id}</b> <span>{bill.caption}</span>
        </button>
      )}
      {!bare && <p className="bill-meta">
        <Authors bill={bill} byId={byId} onOpen={onOpen} />
        {bill.filed_date && <span> · Filed {bill.filed_date}</span>}
        {bill.keywords.map((k) => (
          <button key={k} className="tag" onClick={() => onPick('keyword', k)}>{k}</button>
        ))}
      </p>}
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
            {!bare && <><a href={`#view=reader&bill=${encodeURIComponent(bill.bill_id)}`}>Open in Reader</a> · </>}
            <a href={bill.tlo_url} target="_blank" rel="noreferrer">Texas Legislature Online</a>
            {bill.text_html_url && <> · <a href={bill.text_html_url} target="_blank" rel="noreferrer">Text{bill.text_version && ` (${bill.text_version})`}</a></>}
            {bill.text_pdf_url && <> · <a href={bill.text_pdf_url} target="_blank" rel="noreferrer">PDF</a></>}
          </p>
        </div>
      )}
    </li>
  );
}

function Bar({ n, max }: { n: number; max: number }) {
  return <span className="bar" aria-hidden="true"><i style={{ width: `${Math.max(2, (100 * n) / max)}%` }} /></span>;
}

function Topics({ bills, onPick }: { bills: Bill[]; onPick: (subject: string) => void }) {
  const list = facets(bills).subjects;
  const max = list[0]?.count ?? 1;
  return (
    <ul className="rank" aria-label="Subjects by bill count">
      {list.map((s) => (
        <li key={s.name}>
          <button onClick={() => onPick(s.name)}><span>{subjectLabel(s.name)}</span><Bar n={s.count} max={max} /><b>{s.count}</b></button>
        </li>
      ))}
    </ul>
  );
}

function Docket({ bills, day, onDay }: { bills: Bill[]; day: string; onDay: (d: string) => void }) {
  const days = byDay(bills);
  const max = Math.max(1, ...days.map((d) => d.count));
  return (
    <ul className="rank" aria-label="Bills filed by day">
      {days.map((d) => (
        <li key={d.name}>
          <button aria-pressed={day === d.name && day !== ''} onClick={() => onDay(d.name)}><span>{dayLabel(d.name)}</span><Bar n={d.count} max={max} /><b>{d.count}</b></button>
        </li>
      ))}
    </ul>
  );
}

function Reader({ bill, rows, byId, onOpen, onGo, onPick }: { bill: Bill | undefined; rows: Bill[]; byId: Map<string, Legislator>; onOpen: (id: string) => void; onGo: (id: string) => void; onPick: (key: 'keyword' | 'subject', value: string) => void }) {
  if (!bill) return <p className="muted">Pick a bill from Bills, Topics, Docket or Shortlist and choose “Open in Reader”.</p>;
  const i = rows.findIndex((b) => b.bill_id === bill.bill_id);
  const prev = i > 0 ? rows[i - 1] : undefined;
  const next = i >= 0 && i < rows.length - 1 ? rows[i + 1] : undefined;
  return (
    <article className="reader">
      <nav className="reader-nav">
        <button className="tag" disabled={!prev} onClick={() => prev && onGo(prev.bill_id)}>← {prev?.bill_id ?? 'Previous'}</button>
        <button className="tag" disabled={!next} onClick={() => next && onGo(next.bill_id)}>{next?.bill_id ?? 'Next'} →</button>
      </nav>
      <h2>{bill.bill_id}</h2>
      <p className="reader-caption">{bill.caption}</p>
      <p className="bill-meta"><span>By</span> <Authors bill={bill} byId={byId} onOpen={onOpen} />{bill.filed_date && <span> · Filed {bill.filed_date}</span>}</p>
      <BillRow bill={bill} byId={byId} open onOpen={onOpen} onToggle={() => {}} onPick={onPick} bare />
    </article>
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
    if (state.bill && state.view !== 'reader') setOpen(state.bill);
  }, [state.bill, state.view]);

  const set = (next: Partial<BillsState>, replace = false) => update({ bill: '', ...next }, replace);
  const view = state.view;
  const picks = useMemo(() => shortlisted(scope, data?.picks ?? []), [scope, data]);
  const dayRows = useMemo(() => (state.day ? rows.filter((b) => b.filed_date === state.day) : []), [rows, state.day]);
  const readerRows = rows;
  const readerBill = useMemo(() => (state.bill ? data?.bills.find((b) => b.bill_id === state.bill) : rows[0]), [data, state.bill, rows]);
  const row = (b: Bill) => <BillRow key={b.bill_id} bill={b} byId={byId} open={open === b.bill_id} onToggle={toggle} onOpen={(id) => set({ legislator: id })} onPick={(key, value) => set({ [key]: value, view: 'bills' })} />;
  const toggle = (id: string) => setOpen((cur) => (cur === id ? null : id));

  return (
    <div className="app bills-app">
      <nav className="topbar" aria-label="Page identity">
        <span><a href={base}><b className="mark">/</b> SOCKI.ORG</a> <span className="muted">/ Texas bills</span></span>
        <a className="home-link" href={base}>Districts &amp; representation →</a>
      </nav>
      <header className="page-head">
        <p className="eyebrow">Texas Legislature · Session {data?.session ?? ''}</p>
        <h1>Texas bills<span className="dot">.</span></h1>
        {data && <p className="muted lede">{data.count.toLocaleString()} bills · updated {data.generated_at.slice(0, 10)} · source Texas Legislative Council</p>}
      </header>

      {error && <p role="alert">{error}</p>}
      {!data && !error && <p className="muted" role="status">Loading…</p>}

      {data && (
        <>
          {state.legislator && !person && <p role="alert">Legislator not found. <a href={base + 'bills/'}>All bills</a></p>}
          {person && <Profile person={person} session={data.session} count={scope.length} onClose={() => set({ legislator: '' })} />}

          <nav className="tabs" aria-label="Views">
            {VIEWS.map((v) => (
              <a key={v} href={toHash({ ...state, view: v, bill: v === 'reader' ? state.bill : '' }) || '#'} aria-current={view === v ? 'page' : undefined}
                onClick={(e) => { e.preventDefault(); set({ view: v, bill: v === 'reader' ? state.bill : '' }); }}>{VIEW_LABEL[v]}</a>
            ))}
          </nav>

          {view === 'topics' && (
            <>
              <p className="muted">Official subject tags from the Texas Legislative Council. Choose one to list its bills.</p>
              <Topics bills={scope} onPick={(subject) => set({ subject, view: 'bills' })} />
            </>
          )}

          {view === 'docket' && (
            <>
              <p className="muted">Bills by the day they were filed. Choose a day to list them.</p>
              <Docket bills={scope} day={state.day} onDay={(d) => set({ day: d === state.day ? '' : d })} />
              {state.day && <ul className="bill-list day-bills">{dayRows.map(row)}</ul>}
            </>
          )}

          {view === 'shortlist' && (
            <>
              <p className="muted">Bills Adam Socki has shortlisted, by priority. {picks.length} of {scope.length.toLocaleString()} bills.</p>
              {picks.length === 0 && <p className="muted">Nothing shortlisted yet.</p>}
              {['high', 'medium', 'low', ''].map((level) => {
                const group = picks.filter((x) => x.priority === level);
                return group.length ? (
                  <section key={level || 'none'}>
                    <h2 className="group-title">{PRIORITY_LABEL[level]} <span className="muted">({group.length})</span></h2>
                    <ul className="bill-list">{group.map((x) => row(x.bill))}</ul>
                  </section>
                ) : null;
              })}
            </>
          )}

          {view === 'reader' && (
            <Reader bill={readerBill} rows={readerRows} byId={byId} onOpen={(id) => set({ legislator: id })}
              onGo={(id) => set({ bill: id, view: 'reader' })} onPick={(key, value) => set({ [key]: value, view: 'bills' })} />
          )}

          {view === 'bills' && (<>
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
            {rows.length.toLocaleString()} of {scope.length.toLocaleString()} bills
            {(state.q || state.type || state.keyword || state.subject) && <> · <button className="tag" onClick={() => set({ q: '', type: '', keyword: '', subject: '' })}>Clear filters</button></>}
          </p>

          <ul className="bill-list">
            {rows.slice(0, shown).map(row)}
          </ul>
          {rows.length > shown && <button className="more" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more</button>}
          </>)}
          <p className="muted source">{data.source}</p>
        </>
      )}
    </div>
  );
}
