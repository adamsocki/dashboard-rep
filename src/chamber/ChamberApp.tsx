import { useEffect, useMemo, useState } from 'react';
import type { Snapshot } from '../bills/filter';
import { districtMapUrl } from '../bills/links';
import SiteNav from '../bills/SiteNav';
import { placeDots } from './chart';
import { blockOrder, committeesOf, isSub, ROLE_LABEL, type CommitteeFile } from './committees';
import DotChart from './DotChart';
import { parseHash, toHash, type ChamberState } from './hash';
import { block, hemicycle } from './layout';
import { buildSeats, chartOrder, partyCounts, unplaced, type ChamberCode } from './seats';

const base = import.meta.env.BASE_URL;
const NAME = { H: 'House', S: 'Senate' } as const;
const SLUG = { H: 'house', S: 'senate' } as const;
const PARTY: Record<string, string> = { D: 'Democrat', R: 'Republican' };
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

export default function ChamberApp({ chamber }: { chamber: ChamberCode }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [cmtes, setCmtes] = useState<CommitteeFile | null>(null);
  const [error, setError] = useState('');
  const [state, setState] = useState<ChamberState>(() => parseHash(location.hash));

  useEffect(() => {
    fetch(`${base}data/bills-90R.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setSnap)
      .catch((e) => setError(`Could not load the member roster (${e.message}).`));
    fetch(`${base}data/committees.json`).then((r) => (r.ok ? r.json() : null)).then(setCmtes).catch(() => setCmtes(null));
    const onHash = () => setState(parseHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (next: Partial<ChamberState>) => {
    const s = { ...state, ...next };
    history.pushState(null, '', location.pathname + location.search + toHash(s));
    setState(s);
  };

  const seats = useMemo(() => (snap ? chartOrder(buildSeats(snap.legislators, chamber)) : []), [snap, chamber]);
  const hemi = useMemo(() => hemicycle(seats.length), [seats.length]);
  // TLO lists some committees with no members yet; leave those out.
  const list = useMemo(() => cmtes?.committees.filter((c) => c.chamber === chamber && c.members.length > 0) ?? [], [cmtes, chamber]);
  const committee = list.find((c) => c.code === state.committee) ?? null;
  const places = useMemo(() => placeDots(seats, hemi, committee), [seats, hemi, committee]);
  const bottom = useMemo(() => {
    const largest = Math.max(0, ...list.map((c) => c.members.length));
    return Math.max(0, ...block(largest, hemi.dot).map((p) => p.y)) + 2 * hemi.dot;
  }, [list, hemi.dot]);
  const partyById = useMemo(() => new Map((snap?.legislators ?? []).map((l) => [l.id, l.party])), [snap]);

  const nav = <SiteNav current={SLUG[chamber]} title={`Texas ${NAME[chamber]}`} />;
  if (error) return <div className="app bills-app chamber-app">{nav}<p role="alert">{error}</p></div>;
  if (!snap) return <div className="app bills-app chamber-app">{nav}<p className="muted">Loading…</p></div>;

  const counts = partyCounts(seats);
  const missing = unplaced(snap.legislators, chamber);
  const person = snap.legislators.find((l) => l.id === state.member && l.chamber === chamber) ?? null;
  const authored = person ? snap.bills.filter((b) => b.author_ids.includes(person.id)).length : 0;
  const roles = person ? committeesOf(cmtes, person.id) : [];
  const leg = Number(snap.session.slice(0, 2));
  const away = committee ? committee.members.filter((m) => !m.id || !partyById.has(m.id)) : [];
  const split = (ids: (string | null)[]) => {
    const p = ids.map((id) => (id ? partyById.get(id) : undefined));
    return `${p.filter((x) => x === 'R').length} R · ${p.filter((x) => x === 'D').length} D`;
  };

  return (
    <div className="app bills-app chamber-app">
      {nav}
      <header className="page-head">
        <h1>Texas {NAME[chamber]}<span className="dot">.</span></h1>
        <p className="lede">
          {ordinal(leg)} Legislature (convenes January {2 * leg + 1847}) · {counts.D} Democrats · {counts.R} Republicans
          {counts.other > 0 && ` · ${counts.other} other`}
          {counts.vacant > 0 && ` · ${counts.vacant} seats with no member listed`}
        </p>
      </header>

      <div className="chamber-grid">
        <section aria-label="Seat chart">
          <DotChart seats={seats} places={places} dot={hemi.dot} bottom={bottom} picked={state.member} onPick={(id) => go({ member: id })} />
          {committee && (
            <div className="side-panel">
              <h2>{committee.name} <button className="tag" onClick={() => go({ committee: '' })}>Show all seats</button></h2>
              <div className="body">
                <p>
                  {blockOrder(committee).filter((m) => m.role !== 'member').map((m) => `${ROLE_LABEL[m.role] ?? m.role}: ${m.name}`).join(' · ')}
                  {committee.appointed && ` · Appointed ${committee.appointed}`}
                  {' · '}<a href={committee.url} target="_blank" rel="noreferrer">Texas Legislature Online</a>
                </p>
                {away.length > 0 && <p className="muted">Not on this chart: {away.map((m) => m.name).join(', ')}</p>}
              </div>
            </div>
          )}
          {missing.length > 0 && <p className="muted small">No district listed yet, not on the chart: {missing.map((l) => l.name).join(', ')}</p>}
        </section>

        <aside>
          {person && (
            <section className="side-panel" aria-label="Member">
              <h2>{person.name} <button className="tag" onClick={() => go({ member: '' })}>Close</button></h2>
              <div className="body">
                <p>{PARTY[person.party ?? ''] ?? 'Party not listed'} · District {person.district ?? 'not listed'}</p>
                <p>
                  <a href={`${base}bills/#legislator=${person.id}`}>Bills ({authored})</a>
                  {person.district && <>{' · '}<a href={districtMapUrl(SLUG[chamber], person.district)}>District on map</a></>}
                </p>
                {roles.length > 0 ? (
                  <ul className="plain">
                    {roles.map((r) => (
                      <li key={r.committee.code}>
                        <button className="tag" onClick={() => go({ committee: r.committee.code })}>{r.committee.name}</button>
                        {r.role !== 'member' && ` ${ROLE_LABEL[r.role] ?? r.role}`}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No {cmtes?.session ?? ''} committee seats.</p>
                )}
              </div>
            </section>
          )}
          {list.length > 0 && cmtes && (
            <section className="side-panel" aria-label="Committees">
              <h2>Committees, {cmtes.session}</h2>
              {cmtes.session !== snap.session && (
                <p className="body muted">The {ordinal(leg)} Legislature names its committees after it convenes in January {2 * leg + 1847}.</p>
              )}
              <ul className="cmte-list">
                {list.map((c) => (
                  <li key={c.code} className={isSub(c) ? 'sub' : undefined}>
                    <button aria-pressed={c.code === state.committee} onClick={() => go({ committee: c.code === state.committee ? '' : c.code })}>
                      <span>{c.name}</span><small>{split(c.members.map((m) => m.id))}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
      <p className="source muted">
        Members: Texas Legislature Online (bills snapshot {snap.generated_at.slice(0, 10)}).
        {cmtes && <> Committees: <a href={cmtes.sourceUrl} target="_blank" rel="noreferrer">{cmtes.source}</a>, {cmtes.generated.slice(0, 10)}.</>}
      </p>
    </div>
  );
}
