import { serviceDates, type Seat } from '../lib/members';
import { partyClass, partyName } from '../lib/party';
import { flipClass, flipLabel, partyGroup } from '../lib/compare';
import type { CompareView } from './MapView';
import { fmtMargin, fmtPct, fmtSwing, statusShort, swing } from '../lib/results';

/** Accessible table alternative to the map. */
function liveStatus(s: Seat): string {
  if (s.holdover) return 'Not on the ballot (holdover)';
  if (!s.result) return '';
  const counted = s.result.status === 'uncontested' ? '' : ` · ${fmtPct(s.result.eevp)} counted`;
  return statusShort(s.result) + counted;
}

/** Margin of the seat's race; "(2022)" when it was won in an earlier election (Senate holdovers). */
function marginCell(s: Seat, year: number): string {
  if (!s.result) return '';
  if (s.result.status === 'runoff') return 'Runoff';
  const m = fmtMargin(s.result);
  return s.resultYear && s.resultYear !== year && m ? `${m} (${s.resultYear})` : m;
}

function swingCell(s: Seat): string {
  if (!s.result || !s.prev) return '';
  if (s.prev.redrawn) return 'redrawn';
  const sw = swing(s.result, s.prev.result);
  return sw === null ? '' : `${fmtSwing(sw)} vs ${s.prev.year}`;
}

export default function SeatTable({ seats, year, chamberShort, onSelect, selected, compare }: {
  seats: Seat[];
  year: number;
  chamberShort: string;
  onSelect: (d: number) => void;
  selected: number | null;
  /** same-map comparison only: districts line up, so each row gets its earlier holder */
  compare?: CompareView | null;
}) {
  const before = new Map((compare?.fromSeats ?? []).map((s) => [s.district, s]));
  const live = seats.some((s) => s.live || s.holdover);
  const hasResults = seats.some((s) => s.result);
  return (
    <div className="table-wrap">
      <table className="seats">
        <caption className="sr-only">{chamberShort} districts and members</caption>
        <thead>
          <tr>
            <th scope="col">District</th>
            <th scope="col">{live ? 'Winner / leader' : 'Member'}</th>
            <th scope="col">Party</th>
            <th scope="col">{live ? 'Status (unofficial)' : 'Service'}</th>
            {hasResults && <th scope="col" className="num-col">Margin</th>}
            {hasResults && <th scope="col" className="num-col" title="Change in the D−R margin since the district's previous race on the same map">Swing</th>}
            {compare && <th scope="col">Since {compare.fromYear}</th>}
          </tr>
        </thead>
        <tbody>
          {seats.map((s) => (
            <tr key={s.district} className={s.district === selected ? 'row-selected' : ''}>
              <th scope="row">
                <button type="button" className="link" onClick={() => onSelect(s.district)}>
                  {s.district}
                </button>
              </th>
              <td>
                {s.party === 'pending' ? (
                  <span className="muted">{s.result ? 'No votes yet' : 'Pending'}</span>
                ) : (
                  s.member?.name ?? <span className="muted">Vacant</span>
                )}
              </td>
              <td>
                {s.party !== 'pending' && (
                  <>
                    <span className={`swatch ${partyClass(s.party, s.leading)}`} /> {partyName(s.party)}
                    {s.leading ? <span className="muted"> (leading)</span> : ''}
                  </>
                )}
              </td>
              <td className="small muted">{live ? liveStatus(s) : s.member ? serviceDates(s.member) : ''}</td>
              {hasResults && (
                <td className="num num-col small">
                  {marginCell(s, year)}
                </td>
              )}
              {hasResults && <td className="num num-col small muted">{swingCell(s)}</td>}
              {compare && (
                <td className="small">
                  <span className={`swatch ${flipClass(partyGroup(before.get(s.district)), s)}`} /> {flipLabel(partyGroup(before.get(s.district)), s)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
