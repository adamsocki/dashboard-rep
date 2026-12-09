import { useEffect, useMemo, useState } from 'react';
import type { Snapshot } from '../bills/filter';
import { districtMapUrl } from '../bills/links';
import SiteNav from '../bills/SiteNav';
import { todayIso } from '../lib/members';
import { isPending } from '../lib/plans';
import type { MemberFile } from '../lib/types';
import { placeDots } from './chart';
import { blockOrder, committeesOf, isSub, roleLabel, type CommitteeFile } from './committees';
import DotChart from './DotChart';
import { parseHash, toHash, type ChamberState } from './hash';
import { block, hemicycle } from './layout';
import { convenes, currentLegislature, electionYear, LEGISLATURES, ordinal } from './legislatures';
import { rosterRows } from './roster';
import { chartOrder, partyCounts, seatsFromRoster, seatsFromSnapshot, unplaced, type ChamberCode, type SeatMember } from './seats';

const base = import.meta.env.BASE_URL;
const NAME = { H: 'House', S: 'Senate' } as const;
const SLUG = { H: 'house', S: 'senate' } as const;
const PARTY: Record<string, string> = { D: 'Democrat', R: 'Republican' };
const LRL_MEMBER = 'https://lrl.texas.gov/legeLeaders/members/memberDisplay.cfm?memberID=';
const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

const getJson = <T,>(url: string): Promise<T | null> => fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);

export default function ChamberApp({ chamber }: { chamber: ChamberCode }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [roster, setRoster] = useState<MemberFile | null>(null);
  /** committee file per legislature: undefined = not loaded yet, null = none published */
  const [cmtes, setCmtes] = useState<Record<number, CommitteeFile | null>>({});
  const [error, setError] = useState('');
  const [state, setState] = useState<ChamberState>(() => parseHash(location.hash));
  const [query, setQuery] = useState('');

  const leg = LEGISLATURES.includes(state.leg) ? state.leg : currentLegislature(todayIso());
  const year = electionYear(leg);
  const incoming = isPending(year); // seated by an election whose results aren't in the roster files yet

  useEffect(() => {
    getJson<Snapshot>(`${base}data/bills-90R.json`).then((s) => (s ? setSnap(s) : setError('Could not load the bills roster.')));
    getJson<MemberFile>(`${base}data/members/${SLUG[chamber]}.json`).then((r) => (r ? setRoster(r) : setError('Could not load the member roster.')));
    const onHash = () => setState(parseHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [chamber]);

  useEffect(() => {
    if (leg in cmtes) return;
    getJson<CommitteeFile>(`${base}data/committees/${leg}.json`).then((f) => setCmtes((c) => ({ ...c, [leg]: f })));
  }, [leg, cmtes]);

  const go = (next: Partial<ChamberState>) => {
    const s = { ...state, ...next };
    history.pushState(null, '', location.pathname + location.search + toHash(s));
    setState(s);
  };

  const seats = useMemo(() => {
    if (incoming) return snap ? chartOrder(seatsFromSnapshot(snap.legislators, chamber)) : [];
    return roster ? chartOrder(seatsFromRoster(roster, year, chamber)) : [];
  }, [incoming, snap, roster, year, chamber]);
  const hemi = useMemo(() => hemicycle(seats.length), [seats.length]);
  const file = cmtes[leg];
  // Some committees are listed before anyone is appointed; leave those out.
  const list = useMemo(() => file?.committees.filter((c) => c.chamber === chamber && c.members.length > 0) ?? [], [file, chamber]);
  const committee = list.find((c) => String(c.id) === state.committee) ?? null;
  const places = useMemo(() => placeDots(seats, hemi, committee), [seats, hemi, committee]);
  const bottom = useMemo(() => {
    const largest = Math.max(0, ...list.map((c) => c.members.length));
    return Math.max(0, ...block(largest, hemi.dot).map((p) => p.y)) + 2 * hemi.dot;
  }, [list, hemi.dot]);
  const partyByLrl = useMemo(() => {
    const m = new Map<number, string | null>();
    for (const s of seats) for (const x of s.all) if (x.lrlId !== null) m.set(x.lrlId, x.party);
    return m;
  }, [seats]);

  const nav = <SiteNav current={SLUG[chamber]} title={`Texas ${NAME[chamber]}`} />;
  if (error) return <div className="app bills-app chamber-app">{nav}<p role="alert">{error}</p></div>;
  if (!seats.length) return <div className="app bills-app chamber-app">{nav}<p className="muted">Loading…</p></div>;

  const counts = partyCounts(seats);
  const matches = (m: SeatMember) => !!state.member && (m.key === state.member || String(m.lrlId) === state.member);
  const pickedSeat = seats.find((s) => s.all.some(matches)) ?? null;
  const person = pickedSeat?.all.find(matches) ?? null;
  const others = pickedSeat ? pickedSeat.all.filter((m) => m !== person) : [];
  const authored = person?.tloId && incoming && snap ? snap.bills.filter((b) => b.author_ids.includes(person.tloId!)).length : null;
  const roles = person?.lrlId ? committeesOf(file ?? null, [person.lrlId]) : [];
  const away = committee ? committee.members.filter((m) => m.lrlId === null || !partyByLrl.has(m.lrlId)) : [];
  const split = (ids: (number | null)[]) => {
    const p = ids.map((id) => (id === null ? undefined : partyByLrl.get(id)));
    return `${p.filter((x) => x === 'R').length} R · ${p.filter((x) => x === 'D').length} D`;
  };
  const missing = incoming && snap ? unplaced(snap.legislators, chamber) : [];
  const rows = rosterRows(seats, places, committee !== null, query);

  return (
    <div className="app bills-app chamber-app">
      {nav}
      <header className="page-head">
        <h1>Texas {NAME[chamber]}<span className="dot">.</span></h1>
        <p className="lede">
          {ordinal(leg)} Legislature · {incoming ? `convenes ${fmt(convenes(leg))}` : `${year + 1}–${year + 2}`}
          {' · '}{counts.D} Democrats · {counts.R} Republicans
          {counts.other > 0 && ` · ${counts.other} other`}
          {counts.vacant > 0 && ` · ${counts.vacant} seats with no member listed`}
        </p>
      </header>

      <nav className="tabs leg-tabs" aria-label="Legislature">
        {LEGISLATURES.map((l) => (
          <a key={l} href={toHash({ ...state, leg: l, committee: '' }) || '#'} aria-current={l === leg ? 'page' : undefined}
            title={`${ordinal(l)} Legislature, ${electionYear(l) + 1}–${electionYear(l) + 2}`}
            onClick={(e) => { e.preventDefault(); go({ leg: l, committee: '' }); }}>
            {ordinal(l)}
          </a>
        ))}
      </nav>

      <div className="chamber-grid">
        <section aria-label="Seat chart">
          <DotChart seats={seats} places={places} dot={hemi.dot} bottom={bottom} picked={pickedSeat?.district ?? 0} onPick={(key) => go({ member: key })} />
          {committee && (
            <div className="side-panel">
              <h2>{committee.name} <button className="tag" onClick={() => go({ committee: '' })}>Show all seats</button></h2>
              <div className="body">
                <p>
                  {blockOrder(committee).filter((m) => m.role !== 'member').map((m) => `${roleLabel(m.role)}: ${m.name}`).join(' · ')}
                  {' · '}<a href={committee.url} target="_blank" rel="noreferrer">Legislative Reference Library</a>
                </p>
                {away.length > 0 && <p className="muted">Not on this chart: {away.map((m) => m.name).join(', ')}</p>}
              </div>
            </div>
          )}
          <section className="side-panel" aria-label="Members">
            <h2>
              {committee ? `${committee.name}: members` : `Members, ${ordinal(leg)} Legislature`}
              <input className="roster-filter" type="search" placeholder="Name or district" aria-label="Filter members" value={query} onChange={(e) => setQuery(e.target.value)} />
            </h2>
            {rows.length === 0 && <p className="body muted">No member matches “{query}”.</p>}
            <ol className="roster-list">
              {rows.map((r) => (
                <li key={r.district}>
                  {r.key ? (
                    <button aria-pressed={pickedSeat?.district === r.district} onClick={() => go({ member: r.key! })}>
                      <i className={`swatch sw-${r.party}`} aria-hidden="true" />
                      <span className="d">{r.district}</span>
                      <span className="n">{r.name}{r.later.length > 0 && <small> → {r.later.join(' → ')}</small>}</span>
                      {r.role && r.role !== 'member' && <small className="role">{roleLabel(r.role)}</small>}
                    </button>
                  ) : (
                    <span className="empty"><i className="swatch sw-vacant" aria-hidden="true" /><span className="d">{r.district}</span><span className="n muted">{r.name}</span></span>
                  )}
                </li>
              ))}
            </ol>
          </section>
          {missing.length > 0 && <p className="muted small">No district listed yet, not on the chart: {missing.map((l) => l.name).join(', ')}</p>}
        </section>

        <aside>
          {person && pickedSeat && (
            <section className="side-panel" aria-label="Member">
              <h2>{person.name} <button className="tag" onClick={() => go({ member: '' })}>Close</button></h2>
              <div className="body">
                <p>
                  {PARTY[person.party ?? ''] ?? 'Party not listed'} · District {pickedSeat.district}
                  {person.start && ` · ${fmt(person.start)} – ${person.end && person.end <= todayIso() ? fmt(person.end) : 'present'}`}
                </p>
                {others.length > 0 && <p className="muted">Also held this seat this term: {others.map((m) => `${m.name}${m.start ? ` (from ${fmt(m.start)})` : ''}`).join(', ')}</p>}
                <p>
                  {authored !== null && <><a href={`${base}bills/#legislator=${person.tloId}`}>Bills ({authored})</a>{' · '}</>}
                  <a href={districtMapUrl(SLUG[chamber], pickedSeat.district, incoming ? 2026 : year)}>District on map</a>
                  {person.lrlId && <>{' · '}<a href={LRL_MEMBER + person.lrlId} target="_blank" rel="noreferrer">Legislative Reference Library</a></>}
                </p>
                {roles.length > 0 && (
                  <ul className="plain">
                    {roles.map((r) => (
                      <li key={r.committee.id}>
                        <button className="tag" onClick={() => go({ committee: String(r.committee.id) })}>{r.committee.name}</button>
                        {r.role !== 'member' && ` ${roleLabel(r.role)}`}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
          <section className="side-panel" aria-label="Committees">
            <h2>Committees</h2>
            {file === undefined && <p className="body muted">Loading…</p>}
            {file === null && (
              <p className="body muted">
                {incoming ? `The ${ordinal(leg)} Legislature names its committees after it convenes on ${fmt(convenes(leg))}.` : 'No committee list for this legislature.'}
              </p>
            )}
            {list.length > 0 && (
              <ul className="cmte-list">
                {list.map((c) => (
                  <li key={c.id} className={isSub(c) ? 'sub' : undefined}>
                    <button aria-pressed={String(c.id) === state.committee} onClick={() => go({ committee: String(c.id) === state.committee ? '' : String(c.id) })}>
                      <span>{c.name}</span><small>{split(c.members.map((m) => m.lrlId))}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
      <p className="source muted">
        Members: {incoming
          ? <>Texas Legislature Online (bills snapshot {snap?.generated_at.slice(0, 10)}).</>
          : <><a href={roster?.sourceUrl} target="_blank" rel="noreferrer">{roster?.source}</a>.</>}
        {file && <> Committees: <a href={file.sourceUrl} target="_blank" rel="noreferrer">{file.source}</a>.</>}
      </p>
    </div>
  );
}
