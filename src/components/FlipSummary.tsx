import { useMemo, useState } from 'react';
import type { Topology } from 'topojson-specification';
import type { Seat } from '../lib/members';
import { flipClass, landShares, netChange, partyGroup, seatFlips, type Group } from '../lib/compare';
import { planOverlap } from '../lib/geo';
import { partyName } from '../lib/party';
import type { CompareView } from './MapView';

const GROUP_LABEL: Record<Group, string> = { D: 'Democrats', R: 'Republicans', other: 'Other parties' };
/** A district counts as "on changed ground" when at least this share of its land was held by another party. */
const MIN_SHARE = 0.1;
const SHOW = 12;

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
const pct = (x: number) => `${Math.round(x * 100)}%`;

interface Props {
  compare: CompareView;
  seats: Seat[];
  chamberShort: string;
  fromPlan: string;
  plan: string;
  /** later plan's boundaries (null while loading) */
  topo: Topology | null;
  live: boolean;
  onSelect: (d: number) => void;
}

/** "What changed": net seats per party, then the flipped seats (same map) or the districts on changed ground (redrawn map). */
export default function FlipSummary({ compare, seats, chamberShort, fromPlan, plan, topo, live, onSelect }: Props) {
  const { fromYear, toLabel, fromSeats, samePlan, fromTopo } = compare;
  const [all, setAll] = useState(false);
  const net = useMemo(() => netChange(fromSeats, seats), [fromSeats, seats]);
  const flips = useMemo(() => (samePlan ? seatFlips(fromSeats, seats) : []), [samePlan, fromSeats, seats]);
  const overlap = useMemo(
    () => (!samePlan && fromTopo && topo ? planOverlap(`${fromPlan}>${plan}`, fromTopo, topo) : null),
    [samePlan, fromTopo, topo, fromPlan, plan],
  );
  const changed = useMemo(() => {
    if (!overlap) return [];
    return landShares(overlap, fromSeats, seats)
      .filter((s) => s.changed >= MIN_SHARE)
      .sort((a, b) => b.changed - a.changed);
  }, [overlap, fromSeats, seats]);
  const seatBy = useMemo(() => new Map(seats.map((s) => [s.district, s])), [seats]);
  const when = toLabel === 'today' ? 'today' : toLabel;

  return (
    <section className="card flip-card">
      <h2 className="card-title">What changed, {fromYear} → {when}</h2>
      <table className="net-change">
        <caption className="sr-only">Seats by party in {fromYear} and {when}</caption>
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Party</span></th>
            <th scope="col" className="num">{fromYear}</th>
            <th scope="col" className="num">{when}</th>
            <th scope="col" className="num">Change</th>
          </tr>
        </thead>
        <tbody>
          {net.map((r) => (
            <tr key={r.group}>
              <th scope="row">{GROUP_LABEL[r.group]}</th>
              <td className="num">{r.from}</td>
              <td className="num">
                {r.to}
                {live && r.leading > 0 && <span className="muted small"> ({r.leading} leading)</span>}
              </td>
              <td className="num"><strong>{signed(r.to - r.from)}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!samePlan && fromSeats.length !== seats.length && (
        <p className="muted small">Texas had {fromSeats.length} seats in {fromYear} and {seats.length} {toLabel === 'today' ? 'now' : `in ${toLabel}`}.</p>
      )}

      {samePlan ? (
        <>
          <h3 className="flip-subhead">
            {flips.length === 0 ? 'No seat changed party.' : `${flips.length} seat${flips.length === 1 ? '' : 's'} changed party`}
          </h3>
          <ul className="flip-list">
            {(all ? flips : flips.slice(0, SHOW)).map((f) => (
              <li key={f.district}>
                <span className={`swatch ${flipClass(f.fromGroup, f.to)}`} />
                <button type="button" className="link" onClick={() => onSelect(f.district)}>
                  {chamberShort} {f.district}
                </button>
                <span className="flip-who small">
                  {f.from.member?.name ?? partyName(f.from.party)} ({f.from.party}) → {f.to.member?.name ?? partyName(f.to.party)} ({f.to.party})
                  {f.to.leading && <span className="muted"> · leading</span>}
                </span>
              </li>
            ))}
          </ul>
          {flips.length > SHOW && (
            <button type="button" className="chip" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${flips.length}`}</button>
          )}
        </>
      ) : (
        <>
          <p className="small">
            The map was redrawn ({fromPlan} → {plan}), so district numbers don't line up. The map lays the {fromYear} districts under
            {toLabel === 'today' ? " today's" : ` the ${toLabel} ones`}. These districts sit partly on land another party held in {fromYear}:
          </p>
          {!overlap ? (
            <p className="muted small">Measuring overlap…</p>
          ) : changed.length === 0 ? (
            <p className="muted small">None: every district is mostly on land its party already held.</p>
          ) : (
            <>
              <ul className="flip-list">
                {(all ? changed : changed.slice(0, SHOW)).map((c) => {
                  const seat = seatBy.get(c.district);
                  const g = partyGroup(seat);
                  const fromG = (['D', 'R', 'other'] as Group[]).filter((x) => x !== g).sort((a, b) => c.shares[b] - c.shares[a])[0];
                  return (
                    <li key={c.district}>
                      <span className={`swatch ${flipClass(c.changed >= 0.5 ? fromG : g, seat)}`} />
                      <button type="button" className="link" onClick={() => onSelect(c.district)}>
                        {chamberShort} {c.district}
                      </button>
                      <span className="flip-who small">
                        {seat?.member?.name ?? '—'} ({seat?.party}){seat?.leading ? ' leading' : ''} · <strong>{pct(c.changed)}</strong> of its land was {fromG === 'other' ? 'held by another party' : `${fromG}-held`}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {changed.length > SHOW && (
                <button type="button" className="chip" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${changed.length}`}</button>
              )}
            </>
          )}
          <p className="muted small">Shares are of land area, not of people: a big rural district can be mostly empty land.</p>
        </>
      )}
    </section>
  );
}
