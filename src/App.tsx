import { useEffect, useMemo, useState } from 'react';
import type { Topology } from 'topojson-specification';
import Controls from './components/Controls';
import MapView from './components/MapView';
import DistrictPanel from './components/DistrictPanel';
import SeatTable from './components/SeatTable';
import { Competitiveness, SeatSummary, TrendChart } from './components/Charts';
import PartyPatterns from './components/PartyPatterns';
import FlipSummary from './components/FlipSummary';
import { loadCounties, loadHistory, loadMembers, loadPlan, loadPlanMeta, loadResults } from './lib/data';
import { BANDS, fmtTime } from './lib/results';
import { competitiveness, composition, seatsFor, trend } from './lib/members';
import {
  CURRENT_ELECTION_YEAR,
  bodyLabel,
  chamberLabel,
  chamberShort,
  isPending,
  planFor,
  planInfo,
  planSourceUrl,
  planUseLabel,
} from './lib/plans';
import { compareFrom, normalizeCompare, parseHash, toHash, type ColorBy, type ViewState } from './lib/urlState';
import type { CompareView } from './components/MapView';
import type { HistoryFile, MemberFile, ResultsFile } from './lib/types';

const POLL_MS = 60_000;
/** The watcher re-stamps the file every minute; older than this means it has probably stopped. */
const STALE_MS = 3 * 60_000;

interface LiveInfo {
  loadedAt: Date | null;
  missing: boolean;
  error: string | null;
}

export default function App() {
  const [state, setState] = useState<ViewState>(() => parseHash(window.location.hash));
  const [view, setView] = useState<'map' | 'table'>('map');
  const [topo, setTopo] = useState<Topology | null>(null);
  const [topoPlan, setTopoPlan] = useState<string | null>(null);
  const [counties, setCounties] = useState<Topology | null>(null);
  const [members, setMembers] = useState<Partial<Record<string, MemberFile>>>({});
  const [histories, setHistories] = useState<Partial<Record<string, HistoryFile | null>>>({});
  const [planMeta, setPlanMeta] = useState<Record<string, { portalNotes?: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ResultsFile | null>(null);
  const [liveInfo, setLiveInfo] = useState<LiveInfo>({ loadedAt: null, missing: false, error: null });
  const [refreshTick, setRefreshTick] = useState(0);
  const [fromTopo, setFromTopo] = useState<{ plan: string; topo: Topology } | null>(null);

  const { chamber, mode, year, colorBy, district, basemap, opacity } = state;
  const plan = planFor(chamber, year);
  const data = members[chamber] ?? null;
  const pastResults = histories[chamber] ?? null;
  const live = mode === 'historical' && isPending(year) && state.results === 'live';
  const liveResults = live ? results : null;
  const fromYear = compareFrom(year, state.compare);
  const fromPlan = fromYear ? planFor(chamber, fromYear) : null;
  /** Comparing needs results on the later side: a pending year only has them with Live on. */
  const compareBlocked = fromYear !== null && isPending(year) && !live;

  // Keep the URL hash in sync (bookmarkable views) and follow back/forward.
  useEffect(() => {
    const h = toHash(state);
    if (h !== window.location.hash) history.replaceState(null, '', h);
  }, [state]);
  useEffect(() => {
    const onHash = () => setState(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    loadCounties().then(setCounties).catch((e) => setError(String(e)));
    loadPlanMeta().then(setPlanMeta).catch(() => {});
  }, []);

  useEffect(() => {
    let live = true;
    loadPlan(plan)
      .then((t) => {
        if (live) {
          setTopo(t);
          setTopoPlan(plan);
        }
      })
      .catch((e) => setError(String(e)));
    return () => {
      live = false;
    };
  }, [plan]);

  // Compare mode across a redraw: the earlier plan's boundaries (cached by getJson, so cheap to re-request).
  useEffect(() => {
    if (!fromPlan || fromPlan === plan) return;
    let alive = true;
    loadPlan(fromPlan)
      .then((t) => alive && setFromTopo({ plan: fromPlan, topo: t }))
      .catch((e) => setError(String(e)));
    return () => {
      alive = false;
    };
  }, [fromPlan, plan]);

  // Live results: read the scraper's file now, then every minute while the tab is visible.
  useEffect(() => {
    if (!live) return;
    let alive = true;
    const pull = () =>
      loadResults()
        .then((r) => {
          if (!alive) return;
          if (r) setResults(r);
          setLiveInfo({ loadedAt: new Date(), missing: !r, error: null });
        })
        .catch((e) => alive && setLiveInfo((i) => ({ ...i, error: String(e) })));
    pull();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') pull();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') pull();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [live, refreshTick]);

  useEffect(() => {
    if (members[chamber]) return;
    loadMembers(chamber)
      .then((d) => setMembers((m) => ({ ...m, [chamber]: d })))
      .catch((e) => setError(String(e)));
  }, [chamber, members]);

  // Certified past results are optional: without the file the app still shows members.
  useEffect(() => {
    if (chamber in histories) return;
    loadHistory(chamber)
      .then((h) => setHistories((m) => ({ ...m, [chamber]: h })))
      .catch(() => setHistories((m) => ({ ...m, [chamber]: null })));
  }, [chamber, histories]);

  const seats = useMemo(() => seatsFor(data, chamber, year, mode, undefined, liveResults, pastResults), [data, chamber, year, mode, liveResults, pastResults]);
  const comp = useMemo(() => composition(seats, year), [seats, year]);
  const compet = useMemo(() => competitiveness(seats), [seats]);
  const trendData = useMemo(() => trend(data, chamber, liveResults), [data, chamber, liveResults]);
  const selectedSeat = district ? seats.find((s) => s.district === district) : undefined;
  const fromSeats = useMemo(
    () => (fromYear ? seatsFor(data, chamber, fromYear, 'historical', undefined, null, pastResults) : []),
    [data, chamber, fromYear, pastResults],
  );
  const samePlan = fromPlan === plan;
  const toLabel = mode === 'current' ? 'today' : String(year);
  const compare = useMemo<CompareView | null>(
    () =>
      fromYear && !compareBlocked
        ? { fromYear, toLabel, fromSeats, samePlan, fromTopo: !samePlan && fromTopo?.plan === fromPlan ? fromTopo.topo : null }
        : null,
    [fromYear, compareBlocked, toLabel, fromSeats, samePlan, fromTopo, fromPlan],
  );

  const update = (patch: Partial<ViewState>) =>
    setState((s) => {
      const next = { ...s, ...patch };
      if (next.mode === 'current') next.year = CURRENT_ELECTION_YEAR;
      // District numbers only exist up to the plan's seat count.
      if (next.district && next.district > planInfo(planFor(next.chamber, next.year)).districts) next.district = null;
      next.compare = normalizeCompare(next.year, next.compare);
      return next;
    });

  const pickYear = (y: number) => update({ mode: 'historical', year: y });
  const showingStale = topoPlan !== plan;
  const info = planInfo(plan);
  const notes = planMeta[plan]?.portalNotes;

  const summaryLabel =
    mode === 'current'
      ? `${chamberLabel(chamber)} today`
      : isPending(year)
        ? `${chamberLabel(chamber)} · ${year} election${comp.live ? ' · live' : ''}`
        : `${chamberLabel(chamber)} after the ${year} election`;

  return (
    <div className="app">
      <PartyPatterns />
      <header className="masthead">
        <div>
          <p className="eyebrow">Texas · districts &amp; representation</p>
          <h1>
            {chamberLabel(chamber)}{' '}
            <span className="muted">
              {mode === 'current' ? '· current members' : `· ${year} election${live ? ' · live results' : ''}`}
              {compare && ` · changes since ${compare.fromYear}`}
            </span>
          </h1>
        </div>
        <nav className="site-links" aria-label="Texas pages">
          <a className="home-link" href={`${import.meta.env.BASE_URL}house/`}>House</a>
          <a className="home-link" href={`${import.meta.env.BASE_URL}senate/`}>Senate</a>
          <a className="home-link" href={`${import.meta.env.BASE_URL}bills/`}>Bills</a>
          <a className="home-link" href={import.meta.env.VITE_HOME_URL ?? '/'}>← {import.meta.env.VITE_HOME_LABEL ?? 'Launchpad'}</a>
        </nav>
      </header>

      <Controls
        chamber={chamber}
        mode={mode}
        year={year}
        colorBy={colorBy}
        view={view}
        results={state.results}
        onResults={(r) => update({ results: r })}
        onChamber={(c) => update({ chamber: c })}
        onMode={(m) => update({ mode: m })}
        onYear={pickYear}
        onColorBy={(c) => update({ colorBy: c })}
        onView={setView}
        compare={state.compare}
        onCompare={(c) => update({ compare: c })}
      />

      {error && (
        <div className="error" role="alert">
          Couldn't load data: {error}
        </div>
      )}

      <div className="plan-badge">
        <strong>{plan}</strong>
        <span>{info.description}</span>
        <span className="muted">
          Used for the {planUseLabel(chamber, plan)}
          {notes ? ` · TLC: “${notes.toLowerCase()}”` : ''} · {bodyLabel(chamber, year)}
        </span>
        <a href={planSourceUrl(plan)} target="_blank" rel="noreferrer noopener">source</a>
      </div>

      {live && <LiveBar results={results} info={liveInfo} onRefresh={() => setRefreshTick((t) => t + 1)} />}

      <main className="layout">
        <div className="main-col">
          {view === 'map' ? (
            <MapView
              topo={topo}
              counties={counties}
              seats={seats}
              colorBy={colorBy}
              selected={district}
              onSelect={(d) => update({ district: d })}
              chamberShort={chamberShort(chamber)}
              loading={showingStale || !data}
              basemap={basemap}
              opacity={opacity}
              onBasemap={(on) => update({ basemap: on })}
              onOpacity={(v) => update({ opacity: v })}
              compare={compare}
            />
          ) : (
            <SeatTable
              seats={seats}
              year={year}
              chamberShort={chamberShort(chamber)}
              selected={district}
              onSelect={(d) => update({ district: d })}
              compare={compare?.samePlan ? compare : null}
            />
          )}
          {compare ? (
            <CompareLegend compare={compare} live={comp.live} />
          ) : compareBlocked ? (
            <p className="muted small legend-line">
              {year} results are pending, so there's nothing to compare yet. Switch {year} results to <strong>Live (AP)</strong> to see what's flipping since {fromYear}.
            </p>
          ) : (
            <MapLegend pending={isPending(year)} live={comp.live} colorBy={colorBy} hasHistory={!!pastResults} />
          )}
        </div>
        <aside className="side-col">
          {district && (
            <DistrictPanel
              chamber={chamber}
              chamberShort={chamberShort(chamber)}
              district={district}
              seat={selectedSeat}
              data={data}
              history={pastResults}
              mode={mode}
              year={year}
              onClose={() => update({ district: null })}
              onPickYear={pickYear}
            />
          )}
          {compare && (
            <FlipSummary
              compare={compare}
              seats={seats}
              chamberShort={chamberShort(chamber)}
              fromPlan={fromPlan!}
              plan={plan}
              topo={topoPlan === plan ? topo : null}
              live={comp.live}
              onSelect={(d) => update({ district: d })}
            />
          )}
          <SeatSummary comp={comp} label={summaryLabel} />
          {!comp.pending && pastResults && (
            <Competitiveness
              data={compet}
              live={comp.live}
              title={`How close were the races? · ${mode === 'current' ? 'seats held today' : `${year}${comp.live ? ' (live)' : ''}`}`}
              senate={chamber === 'senate'}
            />
          )}
          <TrendChart
            data={trendData}
            selectedYear={mode === 'historical' ? year : null}
            onPick={pickYear}
            title={`${chamberShort(chamber)} seats by election, 2002–2026`}
          />
          <DistrictPicker
            count={info.districts}
            value={district}
            onChange={(d) => update({ district: d })}
            label={chamberShort(chamber)}
          />
          <Sources data={data} />
        </aside>
      </main>
    </div>
  );
}

function LiveBar({ results, info, onRefresh }: { results: ResultsFile | null; info: LiveInfo; onRefresh: () => void }) {
  const checked = results ? new Date(results.checked ?? results.generated) : null;
  const stale = checked ? Date.now() - checked.getTime() > STALE_MS : false;
  const state = info.missing || !results ? 'missing' : stale ? 'stale' : 'ok';
  return (
    <div className={`live-bar ${state}`} role="status">
      <span className="live-dot" aria-hidden="true" />
      {state === 'missing' ? (
        <span>
          {info.loadedAt ? 'No live results file yet. ' : 'Loading live results… '}
          Run <code>npm run results:watch</code> in the dashboard folder to start scraping.
        </span>
      ) : (
        <>
          <strong>Live, unofficial</strong>
          <span>
            <a href={results!.sourceUrl} target="_blank" rel="noreferrer noopener">{results!.source}</a>
          </span>
          {results!.sourceLastModified && <span>feed updated {fmtTime(results!.sourceLastModified)}</span>}
          <span>
            checked {fmtTime(checked!)}
            {stale && ' · the scraper looks stopped; restart npm run results:watch'}
          </span>
        </>
      )}
      {info.error && <span>· couldn't read results: {info.error}</span>}
      <button type="button" className="chip" onClick={onRefresh}>Refresh</button>
      {info.loadedAt && <span className="muted small">page refreshes every minute</span>}
    </div>
  );
}

function MapLegend({ pending, live, colorBy, hasHistory }: { pending: boolean; live: boolean; colorBy: ColorBy; hasHistory: boolean }) {
  if (colorBy === 'none') return <p className="muted small legend-line">Boundaries only. Switch Color to “Party” to shade districts by who holds them.</p>;
  if (colorBy === 'margin' && !(pending && !live)) return <MarginLegend live={live} hasHistory={hasHistory} />;
  return (
    <div className="legend legend-line">
      {live ? (
        <>
          <span><span className="swatch p-dem" /> Democrat won</span>
          <span><span className="swatch p-dem-lead" /> Democrat leading</span>
          <span><span className="swatch p-rep" /> Republican won</span>
          <span><span className="swatch p-rep-lead" /> Republican leading</span>
          <span><span className="swatch p-ind" /> Other</span>
          <span><span className="swatch p-pending" /> No votes yet</span>
          <span className="muted">“Won” = called by AP, uncontested, or (TX Senate) not on the ballot</span>
        </>
      ) : pending ? (
        <span><span className="swatch p-pending" /> Results pending (2026 general election)</span>
      ) : (
        <>
          <span><span className="swatch p-dem" /> Democrat</span>
          <span><span className="swatch p-rep" /> Republican</span>
          <span><span className="swatch p-ind" /> Independent / other</span>
          <span><span className="swatch p-vacant" /> Vacant</span>
        </>
      )}
      <span className="muted">Scroll or pinch to zoom · drag to pan · click a district for its history</span>
    </div>
  );
}

function CompareLegend({ compare, live }: { compare: CompareView; live: boolean }) {
  return (
    <div className="legend legend-line compare-legend">
      <span><span className="swatch f-to-dem" /> Flipped to Democrat</span>
      <span><span className="swatch f-to-rep" /> Flipped to Republican</span>
      <span><span className="swatch f-to-oth" /> Flipped to other party</span>
      <span><span className="swatch f-hold-dem" /> Held by Democrat</span>
      <span><span className="swatch f-hold-rep" /> Held by Republican</span>
      <span><span className="swatch f-nodata" /> No comparison (vacant)</span>
      {live && <span><span className="swatch f-to-dem-lead" /><span className="swatch f-to-rep-lead" /> Would flip: leading, not called</span>}
      <span className="muted">
        {compare.samePlan
          ? `Same district map in ${compare.fromYear} and ${compare.toLabel}: each seat is compared with itself.`
          : `The map was redrawn after ${compare.fromYear}. Colors show who represented each piece of land then and ${compare.toLabel === 'today' ? 'now' : `after ${compare.toLabel}`}, so a flip can come from the new lines as well as from voters.`}
      </span>
    </div>
  );
}

function MarginLegend({ live, hasHistory }: { live: boolean; hasHistory: boolean }) {
  if (!hasHistory && !live) return <p className="muted small legend-line">Past results haven't been built yet: run <code>npm run data:history</code>.</p>;
  return (
    <div className="legend legend-line margin-legend">
      <table className="margin-key">
        <caption className="sr-only">Margin of victory key</caption>
        <thead>
          <tr>
            <th scope="col" className="sr-only">Party</th>
            {BANDS.map((b) => (
              <th key={b.id} scope="col" title={b.range}>{b.label}<span className="muted small"> {b.id === 'uncontested' ? '' : b.range.replace(' pts', '')}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['D', 'R'] as const).map((p) => (
            <tr key={p}>
              <th scope="row">{p === 'D' ? 'Democrat' : 'Republican'}</th>
              {BANDS.map((b, i) => (
                <td key={b.id}><span className={`key-chip m-${p === 'D' ? 'dem' : 'rep'}-${i + 1}`} aria-label={`${p === 'D' ? 'Democrat' : 'Republican'} ${b.label}`} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <span><span className="swatch p-ind" /> Other party</span>
      <span><span className="swatch p-nodata" /> No result data</span>
      {live && <span><span className="swatch p-dem-lead" /><span className="swatch p-rep-lead" /> Leading, not called (live)</span>}
      <span className="muted">Margin = winner's lead over the runner-up, in points. Senate seats not on a year's ballot use their last election.</span>
    </div>
  );
}

function DistrictPicker({ count, value, onChange, label }: { count: number; value: number | null; onChange: (d: number | null) => void; label: string }) {
  return (
    <section className="card">
      <label className="control-label" htmlFor="district-picker">Jump to a {label} district</label>
      <select id="district-picker" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Choose…</option>
        {Array.from({ length: count }, (_, i) => (
          <option key={i + 1} value={i + 1}>District {i + 1}</option>
        ))}
      </select>
    </section>
  );
}

function Sources({ data }: { data: MemberFile | null }) {
  return (
    <section className="card sources small muted">
      <h2 className="card-title">Sources</h2>
      <p>
        Boundaries: <a href="https://data.capitol.texas.gov/" target="_blank" rel="noreferrer noopener">Texas Legislative Council Capitol Data Portal</a> (official plans); 2002 and 2004 congressional maps from the U.S. Census Bureau. Simplified for display, so they're not suitable for address lookups.
      </p>
      <p>
        Basemap: U.S. Census Bureau (TIGER highways, city limits, 2024 city population estimates, neighbouring states) and <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer noopener">Natural Earth</a> (rivers, lakes, Mexico). Built into the page, so it loads nothing from outside servers.
      </p>
      {data && (
        <p>
          Members: <a href={data.sourceUrl} target="_blank" rel="noreferrer noopener">{data.source}</a>. Updated {new Date(data.generated).toLocaleDateString()}.
        </p>
      )}
      <p>
        Past results: <a href="https://elections.sos.state.tx.us/index.htm" target="_blank" rel="noreferrer noopener">Texas Secretary of State</a> (2002–2018) and <a href="https://data.capitol.texas.gov/" target="_blank" rel="noreferrer noopener">Texas Legislative Council</a> (2020–2024, with candidate names from AP via the Texas Tribune), both from the official canvass.
      </p>
      <p>“Current” shows who is serving today, on the maps they were elected under (the 2024 elections). Each election year shows who won that November and anyone who replaced them during the term. Texas senators serve staggered four-year terms, so a Senate year also includes senators who weren't on that year's ballot.</p>
    </section>
  );
}
