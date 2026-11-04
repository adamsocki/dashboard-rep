import { useRef, useState } from 'react';
import type { Competitiveness as CompetitivenessData, Composition } from '../lib/members';
import { BANDS, marginClass, type Band } from '../lib/results';
import { partyClass, partyName } from '../lib/party';

const KNOWN = ['D', 'I', 'L', 'G', 'R', 'vacant', 'pending'];

interface Seg {
  party: string;
  n: number;
  /** live results: leader not called yet */
  leading: boolean;
}

/**
 * D at the baseline, R stacked above. Live results put uncalled seats toward the middle:
 * D won · D leading · others · no votes yet · R leading · R won.
 */
function segments(c: Composition): Seg[] {
  const extra = Object.keys({ ...c.counts, ...c.leading }).filter((k) => !KNOWN.includes(k));
  const order: [string, boolean][] = [];
  for (const p of ['D', 'I', 'L', 'G', ...extra]) order.push([p, false], [p, true]);
  order.push(['pending', false], ['R', true], ['R', false], ['vacant', false]);
  return order
    .map(([party, leading]) => ({ party, leading, n: (leading ? c.leading : c.counts)[party] || 0 }))
    .filter((s) => s.n);
}

const segKey = (s: Seg) => `${s.party}${s.leading ? '-lead' : ''}`;
const segName = (s: Seg, live: boolean) =>
  s.party === 'pending' && live ? 'No votes yet' : `${partyName(s.party)}${s.leading ? ' (leading)' : ''}`;

/** Live headline per party: seats won (or held) plus seats where the party leads. */
function liveHeroes(c: Composition) {
  const parties = [...new Set(segments(c).map((s) => s.party))].filter((p) => p !== 'pending' && p !== 'vacant');
  parties.sort((a, b) => (a === 'D' ? -1 : b === 'D' ? 1 : a === 'R' ? 1 : b === 'R' ? -1 : 0));
  return parties.map((p) => ({ party: p, won: c.counts[p] || 0, lead: c.leading[p] || 0 }));
}

/** Headline numbers + one horizontal seat bar with the majority mark. */
export function SeatSummary({ comp, label }: { comp: Composition; label: string }) {
  const majority = Math.floor(comp.total / 2) + 1;
  if (comp.pending) {
    return (
      <section className="card">
        <h2 className="card-title">{label}</h2>
        <p className="pending-note">
          The {comp.year} general election is today. Results aren't certified yet, so this view shows the{' '}
          {comp.year} boundaries only. Switch to <strong>Current</strong> to see who holds each seat now.
        </p>
      </section>
    );
  }
  const segs = segments(comp);
  const leader = [...segs].sort((a, b) => b.n - a.n)[0];
  const heroes = comp.live ? liveHeroes(comp) : [];
  const noVotes = comp.live ? comp.counts.pending || 0 : 0;
  return (
    <section className="card">
      <h2 className="card-title">{label}</h2>
      {comp.live ? (
        <div className="hero-row">
          {heroes.map((h) => (
            <div key={h.party} className="hero">
              <span className={`swatch lg ${partyClass(h.party)}`} />
              <span className="hero-num">
                {h.won}
                {h.lead > 0 && <span className="hero-lead"> +{h.lead}</span>}
              </span>
              <span className="hero-label">
                {partyName(h.party)} · {h.won} won{h.lead > 0 ? `, ${h.lead} leading` : ''}
              </span>
            </div>
          ))}
          {noVotes > 0 && (
            <div className="hero">
              <span className="swatch lg p-pending" />
              <span className="hero-num">{noVotes}</span>
              <span className="hero-label">No votes yet</span>
            </div>
          )}
        </div>
      ) : (
        <div className="hero-row">
          {segs.map((s) => (
            <div key={segKey(s)} className="hero">
              <span className={`swatch lg ${partyClass(s.party)}`} />
              <span className="hero-num">{s.n}</span>
              <span className="hero-label">{partyName(s.party)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="seatbar" role="img" aria-label={segs.map((s) => `${s.n} ${segName(s, comp.live)}`).join(', ')}>
        {segs.map((s) => (
          <div
            key={segKey(s)}
            className={`seatbar-seg ${partyClass(s.party, s.leading)}`}
            ref={(el) => {
              if (el) el.style.flexGrow = String(s.n);
            }}
          />
        ))}
        <div
          className="seatbar-majority"
          ref={(el) => {
            if (el) el.style.left = `${(majority / comp.total) * 100}%`;
          }}
        />
      </div>
      {comp.live ? (
        <p className="muted small">
          {comp.total} seats · majority {majority}
          {liveMajorityNote(heroes, majority)}
          {' · '}solid = called by AP (or not on the ballot), hatched = leading. Unofficial.
        </p>
      ) : (
        <p className="muted small">
          {comp.total} seats · majority {majority}
          {leader && leader.n >= majority ? ` · ${partyName(leader.party)} majority (+${leader.n - (comp.total - leader.n)})` : ''}
        </p>
      )}
    </section>
  );
}

function liveMajorityNote(heroes: { party: string; won: number; lead: number }[], majority: number): string {
  const secured = heroes.find((h) => h.won >= majority);
  if (secured) return ` · ${partyName(secured.party)} majority secured`;
  const ahead = heroes.find((h) => h.won + h.lead >= majority);
  return ahead ? ` · ${partyName(ahead.party)} on track for a majority (not final)` : '';
}

/** Stacked seats per election year; click a bar to view that year. */
export function TrendChart({
  data,
  selectedYear,
  onPick,
  title,
}: {
  data: Composition[];
  selectedYear: number | null;
  onPick: (year: number) => void;
  title: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const W = 360;
  const H = 190;
  const m = { top: 14, right: 6, bottom: 22, left: 28 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;
  const maxSeats = Math.max(...data.map((d) => d.total));
  const step = iw / data.length;
  const bw = Math.max(6, step - 6);
  const y = (v: number) => m.top + ih - (v / maxSeats) * ih;
  const ticks = niceTicks(maxSeats);
  const hovered = data.find((d) => d.year === hover);

  return (
    <section className="card">
      <h2 className="card-title">{title}</h2>
      <div className="legend" aria-hidden="true">
        <span><span className="swatch p-dem" /> Democrat</span>
        <span><span className="swatch p-rep" /> Republican</span>
      </div>
      <div className="chart-wrap" ref={wrapRef}>
        <svg viewBox={`0 0 ${W} ${H}`} className="trend" role="img" aria-label={`${title}: seats by party after each election`}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} />
              <text className="axis" x={m.left - 4} y={y(t)} dy="0.32em" textAnchor="end">{t}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = m.left + i * step + (step - bw) / 2;
            const isSel = d.year === selectedYear;
            let acc = 0;
            const segs = d.pending ? [] : segments(d);
            return (
              <g
                key={d.year}
                className={`bar ${isSel ? 'bar-selected' : ''}`}
                onPointerEnter={() => setHover(d.year)}
                onPointerLeave={() => setHover(null)}
                onClick={() => onPick(d.year)}
              >
                {/* oversized hit target */}
                <rect className="hit" x={m.left + i * step} y={m.top} width={step} height={ih + m.bottom} />
                {d.pending ? (
                  <rect className="bar-pending" x={x} y={y(d.total)} width={bw} height={y(0) - y(d.total)} rx={3} />
                ) : (
                  segs.map((s, j) => {
                    const y0 = y(acc);
                    acc += s.n;
                    const y1 = y(acc);
                    const top = j === segs.length - 1;
                    const gap = j === 0 ? 0 : 2; // 2px surface gap between stacked fills
                    const h = Math.max(0, y0 - y1 - gap);
                    const cls = `seg ${partyClass(s.party, s.leading)}`;
                    return top ? (
                      <path key={segKey(s)} className={cls} d={roundedTop(x, y1, bw, h, Math.min(4, bw / 2, h))} />
                    ) : (
                      <rect key={segKey(s)} className={cls} x={x} y={y1 + gap} width={bw} height={h} />
                    );
                  })
                )}
                {!d.pending && (
                  <line className="majority-tick" x1={x - 1} x2={x + bw + 1} y1={y(d.total / 2)} y2={y(d.total / 2)} />
                )}
                <text className={`axis ${isSel ? 'axis-strong' : ''}`} x={x + bw / 2} y={H - 6} textAnchor="middle">
                  {`'${String(d.year).slice(2)}`}
                </text>
              </g>
            );
          })}
        </svg>
        {hovered && (
          <div
            className="tooltip"
            ref={(el) => {
              if (!el || !wrapRef.current) return;
              const i = data.indexOf(hovered);
              const frac = (m.left + i * step + step / 2) / W;
              const px = frac * wrapRef.current.clientWidth;
              el.style.left = `${Math.min(Math.max(4, px - el.offsetWidth / 2), wrapRef.current.clientWidth - el.offsetWidth - 4)}px`;
              el.style.top = `-8px`;
              el.style.transform = 'translateY(-100%)';
            }}
          >
            <div className="tt-title">{hovered.year} election{hovered.live ? ' · live, unofficial' : ''}</div>
            {hovered.pending ? (
              <div className="tt-sub">Results pending</div>
            ) : (
              segments(hovered)
                .slice()
                .reverse()
                .map((s) => (
                  <div key={segKey(s)} className="tt-row">
                    <span className={`swatch ${partyClass(s.party, s.leading)}`} />
                    {segName(s, hovered.live)} <strong className="num">{s.n}</strong>
                  </div>
                ))
            )}
            <div className="tt-hint">{hovered.total} seats · click to view</div>
          </div>
        )}
      </div>
      <p className="muted small">Seats won in each general election (majority line marked). Click a bar to open that year.</p>
    </section>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return '';
  r = Math.max(0, r);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function niceTicks(max: number) {
  const step = max > 100 ? 50 : max > 30 ? 10 : 5;
  const out = [];
  for (let t = 0; t <= max; t += step) out.push(t);
  return out;
}

interface BandSeg {
  key: string;
  party: 'D' | 'R' | 'other' | 'none' | 'uncalled';
  band?: Band;
  n: number;
}

/** Diverging order: D uncontested … D toss-up | other | no data | uncalled | R toss-up … R uncontested. */
function bandSegments(c: CompetitivenessData): BandSeg[] {
  const out: BandSeg[] = [];
  for (const b of [...BANDS].reverse()) out.push({ key: `D-${b.id}`, party: 'D', band: b.id, n: c.bands.D[b.id] });
  const other = BANDS.reduce((t, b) => t + c.bands.other[b.id], 0);
  out.push({ key: 'other', party: 'other', n: other }, { key: 'uncalled', party: 'uncalled', n: c.uncalled }, { key: 'none', party: 'none', n: c.none });
  for (const b of BANDS) out.push({ key: `R-${b.id}`, party: 'R', band: b.id, n: c.bands.R[b.id] });
  return out.filter((x) => x.n);
}

function bandSegName(s: BandSeg): string {
  if (s.party === 'other') return 'Other party';
  if (s.party === 'none') return 'No result data';
  if (s.party === 'uncalled') return 'Not called yet';
  const b = BANDS.find((x) => x.id === s.band)!;
  return `${partyName(s.party)} · ${b.label}${b.id === 'uncontested' ? '' : ` (${b.range})`}`;
}

const bandSegClass = (s: BandSeg) =>
  s.party === 'D' || s.party === 'R' ? marginClass(s.party, s.band!) : s.party === 'other' ? 'p-ind' : s.party === 'uncalled' ? 'p-dem-lead' : 'p-nodata';

/** Seats by margin of victory: one diverging bar plus a count table (also the accessible view). */
export function Competitiveness({ data, live, title, senate }: { data: CompetitivenessData; live: boolean; title: string; senate: boolean }) {
  const [hover, setHover] = useState<BandSeg | null>(null);
  const segs = bandSegments(data);
  const tossups = data.bands.D.tossup + data.bands.R.tossup;
  const close = tossups + data.bands.D.lean + data.bands.R.lean;
  const unc = data.bands.D.uncontested + data.bands.R.uncontested + data.bands.other.uncontested;
  if (!segs.length) return null;
  return (
    <section className="card compet">
      <h2 className="card-title">{title}</h2>
      <div className="hero-row">
        <div className="hero">
          <span className="hero-num">{tossups}</span>
          <span className="hero-label">Toss-ups (under 5 pts)</span>
        </div>
        <div className="hero">
          <span className="hero-num">{close}</span>
          <span className="hero-label">Within 10 pts</span>
        </div>
        <div className="hero">
          <span className="hero-num">{unc}</span>
          <span className="hero-label">Uncontested</span>
        </div>
      </div>
      <div className="seatbar compet-bar" role="img" aria-label={segs.map((x) => `${x.n} ${bandSegName(x)}`).join(', ')} onPointerLeave={() => setHover(null)}>
        {segs.map((x) => (
          <div
            key={x.key}
            className={`seatbar-seg ${bandSegClass(x)} ${hover && hover.key !== x.key ? 'dim' : ''}`}
            onPointerEnter={() => setHover(x)}
            ref={(el) => {
              if (el) el.style.flexGrow = String(x.n);
            }}
          />
        ))}
      </div>
      <p className="muted small compet-readout" aria-live="polite">
        {hover ? (
          <>
            <strong className="num">{hover.n}</strong> {hover.n === 1 ? 'seat' : 'seats'} · {bandSegName(hover)}
          </>
        ) : (
          'Democrats on the left, Republicans on the right; darker = safer. Hover a segment for its count.'
        )}
      </p>
      <table className="compet-table">
        <caption className="sr-only">Seats by party and margin</caption>
        <thead>
          <tr>
            <th scope="col" className="sr-only">Party</th>
            {BANDS.map((b) => (
              <th key={b.id} scope="col" title={b.range}>{b.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['D', 'R'] as const).map((p) => (
            <tr key={p}>
              <th scope="row">
                <span className={`swatch ${partyClass(p)}`} /> {p === 'D' ? 'Dem.' : 'Rep.'}
              </th>
              {BANDS.map((b) => (
                <td key={b.id} className="num">{data.bands[p][b.id] || <span className="muted">0</span>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Margin = winner's lead over the runner-up.
        {senate ? ' Senate seats not on the ballot that year count by their last election.' : ''}
        {live ? ' Live: only races AP has called (or uncontested) are banded; uncalled races are counted apart.' : ''}
        {data.none ? ` ${data.none} seat${data.none === 1 ? '' : 's'} without result data.` : ''}
      </p>
    </section>
  );
}
