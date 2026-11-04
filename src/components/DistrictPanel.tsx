import { useState } from 'react';
import { districtHistory, memberLink, serviceDates, type HistoryRow, type PrevRace, type Seat } from '../lib/members';
import { partyClass, partyName } from '../lib/party';
import { ELECTION_YEARS } from '../lib/plans';
import { countedLabel, fmtMargin, fmtPct, fmtSwing, fmtVotes, isDecided, leader, marginPts, statusLabel, swing } from '../lib/results';
import type { ChamberId, HistoryFile, Member, MemberFile, Mode, RaceResult } from '../lib/types';

interface Props {
  chamber: ChamberId;
  chamberShort: string;
  district: number;
  seat: Seat | undefined;
  data: MemberFile | null;
  history: HistoryFile | null;
  mode: Mode;
  year: number;
  onClose: () => void;
  onPickYear: (y: number) => void;
}

const SOURCE_SHORT = { sos: 'Texas SOS', tlc: 'Texas Legislative Council' } as const;

export default function DistrictPanel({ chamber, chamberShort, district, seat, data, history: results, mode, year, onClose, onPickYear }: Props) {
  const history = districtHistory(data, chamber, district, results);
  const sourceOf = (y: number, r: RaceResult) => SOURCE_SHORT[r.source ?? results?.years[String(y)]?.source ?? 'sos'];
  return (
    <section className="card district-card" aria-labelledby="district-title">
      <div className="card-head">
        <h2 id="district-title" className="card-title">
          {chamberShort} District {district}
        </h2>
        <button type="button" className="chip icon" aria-label="Close district details" onClick={onClose}>
          ×
        </button>
      </div>

      {seat?.live && seat.result ? (
        <RaceCard result={seat.result} year={year} live prev={seat.prev} />
      ) : seat?.holdover ? (
        <div className="member-list">
          <p className="eyebrow">Not on the {year} ballot · serving now</p>
          {seat.member ? <MemberRow m={seat.member} data={data} /> : <p className="muted">Vacant</p>}
          {seat.result && seat.resultYear && <RaceCard result={seat.result} year={seat.resultYear} source={sourceOf(seat.resultYear, seat.result)} prev={seat.prev} compact />}
        </div>
      ) : seat?.party === 'pending' ? (
        <p className="pending-note">The {year} results for this district aren't certified yet.</p>
      ) : seat?.member ? (
        <div className="member-list">
          <p className="eyebrow">{mode === 'current' ? 'Serving now' : `After the ${year} election`}</p>
          <MemberRow m={seat.member} data={data} />
          {seat.all.length > 1 && (
            <>
              <p className="eyebrow">Everyone who held the seat this term</p>
              {seat.all.map((m, i) => (
                <MemberRow key={i} m={m} data={data} compact />
              ))}
            </>
          )}
          {seat.result && seat.resultYear && (
            <RaceCard result={seat.result} year={seat.resultYear} source={sourceOf(seat.resultYear, seat.result)} prev={seat.prev} compact note={seat.resultYear !== year ? `Not on the ${year} ballot; last elected ${seat.resultYear}` : undefined} />
          )}
        </div>
      ) : (
        <p className="muted">Vacant</p>
      )}

      <h3 className="sub-title">District {district} over time</h3>
      <p className="muted small">The number stays the same, but the area it covers changes when a new plan is adopted (rows marked “redrawn”).</p>
      {results && <MarginSparkline rows={history} live={seat?.live ? seat.result : undefined} selectedYear={year} onPick={onPickYear} />}
      <table className="history">
        <thead>
          <tr>
            <th scope="col">Election</th>
            <th scope="col">Member</th>
            {results && <th scope="col" className="num-col">Margin</th>}
            <th scope="col">Plan</th>
          </tr>
        </thead>
        <tbody>
          {history.map((row) => (
            <tr key={row.year} className={row.year === year ? 'row-selected' : ''}>
              <th scope="row">
                <button type="button" className="link" onClick={() => onPickYear(row.year)}>
                  {row.year}
                </button>
              </th>
              <td>
                {row.pending ? (
                  <PendingRow seat={row.year === year ? seat : undefined} />
                ) : row.members.length ? (
                  row.members.map((m, i) => (
                    <div key={i} className="hist-member">
                      <span className={`swatch ${partyClass(m.party)}`} />
                      {m.name} <span className="muted">({m.party})</span>
                      {i > 0 && <span className="muted small"> · replaced</span>}
                    </div>
                  ))
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              {results && (
                <td className="num num-col small">
                  <HistoryMargin row={row} live={row.year === year && seat?.live ? seat.result : undefined} chamber={chamber} />
                </td>
              )}
              <td className="small">
                {row.plan}
                {row.redrawn && <span className="tag">redrawn</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function MemberRow({ m, data, compact }: { m: Member; data: MemberFile | null; compact?: boolean }) {
  const link = memberLink(data, m);
  return (
    <div className={`member ${compact ? 'compact' : ''}`}>
      <span className={`swatch ${compact ? '' : 'lg'} ${partyClass(m.party)}`} />
      <div>
        <div className="member-name">
          {link ? (
            <a href={link} target="_blank" rel="noreferrer noopener">
              {m.name}
            </a>
          ) : (
            m.name
          )}
        </div>
        <div className="muted small">
          {partyName(m.party)}
          {m.home ? ` · ${m.home}` : ''}
          {' · '}
          {serviceDates(m)}
          {m.special ? ' · special election' : ''}
          {m.freshman && !compact ? ' · first term' : ''}
          {m.note ? ` · ${m.note}` : ''}
        </div>
      </div>
    </div>
  );
}

function PendingRow({ seat }: { seat: Seat | undefined }) {
  const top = seat?.result ? leader(seat.result) : null;
  if (seat?.holdover) return <span className="muted">Not on the ballot</span>;
  if (!seat?.result || !top) return <span className="muted">Pending</span>;
  return (
    <div className="hist-member">
      <span className={`swatch ${partyClass(top.party, !isDecided(seat.result))}`} />
      {top.name} <span className="muted">({top.party})</span>
      <span className="muted small"> · {isDecided(seat.result) ? 'won (unofficial)' : 'leading'}</span>
    </div>
  );
}

/** Candidates, votes and shares for one race: live on election night, or a certified result. */
function RaceCard({ result, year, live, source, prev, compact, note }: {
  result: RaceResult;
  year: number;
  live?: boolean;
  source?: string;
  prev?: PrevRace | null;
  compact?: boolean;
  note?: string;
}) {
  const margin = fmtMargin(result);
  const sw = prev?.result ? swing(result, prev.result) : null;
  const noVotes = result.status === 'uncontested' && result.totalVotes === 0;
  return (
    <div className={`live-result ${compact ? 'compact' : ''}`}>
      <p className="eyebrow">{live ? `${year} results · unofficial · AP` : `${year} election · official canvass · ${source}`}</p>
      {note && <p className="muted small">{note}</p>}
      <p className="live-status">
        <strong>{statusLabel(result)}</strong>
        {!live && margin && result.status !== 'uncontested' && <span> · {margin}</span>}
        {countedLabel(result) && <span className="muted"> · {countedLabel(result)}</span>}
      </p>
      <table className="cands">
        <thead>
          <tr>
            <th scope="col">Candidate</th>
            <th scope="col" className="num-col">Votes</th>
            <th scope="col" className="num-col">Share</th>
          </tr>
        </thead>
        <tbody>
          {result.candidates.map((c) => (
            <tr key={c.name} className={c.winner ? 'cand-winner' : ''}>
              <td>
                <span className={`swatch ${partyClass(c.party)}`} />{' '}
                {c.name} <span className="muted">({c.party === 'W' ? 'write-in' : c.party})</span>
                {c.winner && <span className="won-check" aria-label="winner"> ✓</span>}
                {c.incumbent && <span className="tag">incumbent</span>}
              </td>
              <td className="num num-col">{noVotes || (live && result.status === 'uncontested') ? '—' : fmtVotes(c.votes)}</td>
              <td className="num num-col">{noVotes || (live && result.status === 'uncontested') ? '—' : fmtPct(c.pct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {noVotes && !live && <p className="muted small">Unopposed candidates weren't listed on the ballot, so no votes were counted.</p>}
      {sw !== null && (
        <p className="small swing-line">
          Swing since {prev!.year}: <strong>{fmtSwing(sw)}</strong>
          <span className="muted"> (change in the D−R margin{live && result.status === 'leading' ? ', with votes still being counted' : ''})</span>
        </p>
      )}
      {prev?.redrawn && <p className="muted small">District redrawn after {prev.year}, so there's no comparable earlier race.</p>}
    </div>
  );
}

function HistoryMargin({ row, live, chamber }: { row: HistoryRow; live?: RaceResult; chamber: ChamberId }) {
  const r = live ?? row.result;
  if (!r) return <span className="muted" title={chamber === 'senate' ? 'Not on the ballot that year' : 'No result data'}>{chamber === 'senate' && !row.pending ? 'not up' : '—'}</span>;
  if (r.status === 'uncontested') return <span className="muted">unc.</span>;
  if (r.status === 'runoff') return <span className="muted">runoff</span>;
  const m = fmtMargin(r);
  return m ? <span>{m}{live ? <span className="muted">*</span> : ''}</span> : <span className="muted">—</span>;
}

/** Signed margin for charting: positive = Democrat won by that much, negative = Republican. */
function signed(r: RaceResult): number | null {
  const top = leader(r);
  const m = marginPts(r);
  if (!top || r.status === 'runoff') return null;
  if (r.status === 'uncontested') return top.party === 'D' ? Infinity : top.party === 'R' ? -Infinity : null;
  if (m === null) return null;
  return top.party === 'D' ? m : top.party === 'R' ? -m : null;
}

const SPARK = { w: 300, h: 96, padL: 44, padR: 10, padY: 10, cap: 60 };

/** Margin over time for this district number: D above the zero line, R below; breaks where the map was redrawn. */
function MarginSparkline({ rows, live, selectedYear, onPick }: { rows: HistoryRow[]; live?: RaceResult; selectedYear: number; onPick: (y: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const pts = rows.map((row) => {
    const r = row.pending ? live : row.result;
    const v = r ? signed(r) : null;
    return { year: row.year, plan: row.plan, r, v };
  });
  if (pts.filter((p) => p.v !== null).length < 2) return null;
  const { w, h, padL, padR, padY, cap } = SPARK;
  const x = (y: number) => padL + (ELECTION_YEARS.indexOf(y) / (ELECTION_YEARS.length - 1)) * (w - padL - padR);
  const y = (v: number) => {
    const c = Math.max(-cap, Math.min(cap, v));
    return h / 2 - (c / cap) * (h / 2 - padY);
  };
  // Line runs only between consecutive races on the same plan.
  const lines: string[] = [];
  let cur = '';
  let prevPlan = '';
  for (const p of pts) {
    if (p.v === null || !Number.isFinite(p.v) || p.plan !== prevPlan) {
      if (cur.includes('L')) lines.push(cur);
      cur = '';
    }
    prevPlan = p.plan;
    if (p.v !== null && Number.isFinite(p.v)) cur += `${cur ? 'L' : 'M'}${x(p.year).toFixed(1)},${y(p.v).toFixed(1)}`;
  }
  if (cur.includes('L')) lines.push(cur);
  const hp = hover !== null ? pts.find((p) => p.year === hover) : null;
  return (
    <figure className="spark">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Winning margin by election year, Democrats above the line, Republicans below" onPointerLeave={() => setHover(null)}>
        <text className="spark-axis" x={2} y={padY + 3}>D +{cap}</text>
        <text className="spark-axis" x={2} y={h - padY + 3}>R +{cap}</text>
        <line className="spark-zero" x1={padL - 6} x2={w - padR} y1={h / 2} y2={h / 2} />
        <text className="spark-axis" x={2} y={h / 2 + 3}>even</text>
        {pts.map((p, i) => i > 0 && p.plan !== pts[i - 1].plan && (
          <line key={`r${p.year}`} className="spark-redraw" x1={(x(p.year) + x(pts[i - 1].year)) / 2} x2={(x(p.year) + x(pts[i - 1].year)) / 2} y1={padY - 4} y2={h - padY + 4} />
        ))}
        {lines.map((d, i) => <path key={i} className="spark-line" d={d} />)}
        {pts.map((p) => p.v !== null && (
          <g key={p.year} className={`spark-pt ${p.year === selectedYear ? 'on' : ''}`} onPointerEnter={() => setHover(p.year)} onClick={() => onPick(p.year)}>
            <rect className="spark-hit" x={x(p.year) - 11} y={0} width={22} height={h} />
            <circle
              className={Number.isFinite(p.v) ? `spark-dot ${partyClass(p.v > 0 ? 'D' : 'R')}` : `spark-dot unc ${p.v > 0 ? 'unc-dem' : 'unc-rep'}`}
              cx={x(p.year)}
              cy={y(p.v)}
              r={4}
            />
          </g>
        ))}
      </svg>
      <figcaption className="muted small">
        {hp && hp.r ? (
          <>
            <strong>{hp.year}</strong>: {hp.r.status === 'uncontested' ? `${leader(hp.r)?.name} (${leader(hp.r)?.party}) uncontested` : `${leader(hp.r)?.name} ${fmtMargin(hp.r)}`}
            {hp.r === live ? ' (live, unofficial)' : ''}
          </>
        ) : (
          'Winning margin by election (hollow dot = uncontested, drawn at the edge). Vertical lines mark new maps. Click a dot to open that year.'
        )}
      </figcaption>
    </figure>
  );
}
