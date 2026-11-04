import { CHAMBERS, ELECTION_YEARS, chamberShort, isPending, planFor } from '../lib/plans';
import type { ChamberId, Mode } from '../lib/types';
import { compareFrom, type ColorBy, type Compare } from '../lib/urlState';

interface Props {
  chamber: ChamberId;
  mode: Mode;
  year: number;
  colorBy: ColorBy;
  view: 'map' | 'table';
  results: 'pending' | 'live';
  onResults: (r: 'pending' | 'live') => void;
  onChamber: (c: ChamberId) => void;
  onMode: (m: Mode) => void;
  onYear: (y: number) => void;
  onColorBy: (c: ColorBy) => void;
  onView: (v: 'map' | 'table') => void;
  compare: Compare;
  onCompare: (c: Compare) => void;
}

function Segmented<T extends string>({ label, value, options, onChange, disabled, note }: {
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  /** shown in place of the label's tooltip while disabled */
  note?: string;
}) {
  const id = `lbl-${label.replace(/\W+/g, '-')}`;
  return (
    <div className="control">
      <span className="control-label" id={id}>{label}{disabled && note && <span className="muted"> · {note}</span>}</span>
      <div className={`segmented ${disabled ? 'disabled' : ''}`} role="radiogroup" aria-labelledby={id} aria-disabled={disabled || undefined}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            disabled={disabled}
            title={o.title}
            className={value === o.value ? 'on' : ''}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Controls(p: Props) {
  const idx = ELECTION_YEARS.indexOf(p.year);
  const step = (dir: number) => {
    const next = ELECTION_YEARS[idx + dir];
    if (next) p.onYear(next);
  };
  return (
    <div className="controls">
      <div className="controls-row">
        <Segmented
          label="Chamber"
          value={p.chamber}
          options={CHAMBERS.map((c) => ({ value: c, label: chamberShort(c) }))}
          onChange={p.onChamber}
        />
        <Segmented
          label="Representation"
          value={p.mode}
          options={[
            { value: 'current', label: 'Current', title: 'Who holds each seat today' },
            { value: 'historical', label: 'By election year', title: 'Who won each seat in a past election' },
          ]}
          onChange={p.onMode}
        />
        <CompareControl year={p.year} compare={p.compare} onCompare={p.onCompare} />
        <Segmented
          label="Color"
          disabled={p.compare !== null && compareFrom(p.year, p.compare) !== null}
          note="set by Compare"
          value={p.colorBy}
          options={[
            { value: 'party', label: 'Party', title: 'Shade each seat by the party that holds it' },
            { value: 'margin', label: 'Margin', title: 'Shade each seat by how close its race was: lighter = closer' },
            { value: 'none', label: 'Boundaries only' },
          ]}
          onChange={p.onColorBy}
        />
        {p.mode === 'historical' && isPending(p.year) && (
          <Segmented
            label={`${p.year} results`}
            value={p.results}
            options={[
              { value: 'pending', label: 'Pending', title: 'Boundaries only until results are certified' },
              { value: 'live', label: 'Live (AP)', title: 'Unofficial election-night results from AP via the Texas Tribune, updated every minute' },
            ]}
            onChange={p.onResults}
          />
        )}
        <Segmented
          label="View"
          value={p.view}
          options={[
            { value: 'map', label: 'Map' },
            { value: 'table', label: 'Table' },
          ]}
          onChange={p.onView}
        />
      </div>
      <div className="control years-control">
        <span className="control-label" id="lbl-year">
          Election year {p.mode === 'current' && <span className="muted">(pick one to browse history)</span>}
        </span>
        <div className="years" role="radiogroup" aria-labelledby="lbl-year"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
            if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
          }}
        >
          <button type="button" className="chip icon" aria-label="Previous election" disabled={idx <= 0} onClick={() => step(-1)}>‹</button>
          {ELECTION_YEARS.map((y, i) => {
            const newMap = i === 0 || planFor(p.chamber, y) !== planFor(p.chamber, ELECTION_YEARS[i - 1]);
            const on = p.mode === 'historical' && y === p.year;
            return (
              <button
                key={y}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on || (p.mode === 'current' && i === ELECTION_YEARS.length - 2) ? 0 : -1}
                className={`year ${on ? 'on' : ''} ${p.mode === 'current' && y === p.year ? 'current' : ''} ${newMap ? 'new-map' : ''} ${isPending(y) ? 'pending' : ''}`}
                title={`${y}: ${planFor(p.chamber, y)}${newMap && i > 0 ? ' (new map)' : ''}${isPending(y) ? ' · results pending' : ''}`}
                onClick={() => p.onYear(y)}
              >
                {y}
              </button>
            );
          })}
          <button type="button" className="chip icon" aria-label="Next election" disabled={idx >= ELECTION_YEARS.length - 1} onClick={() => step(1)}>›</button>
        </div>
        <span className="muted small years-legend"><span className="new-map-dot" /> new district map that year</span>
      </div>
    </div>
  );
}

/** "Compare with": off, the previous election, or a fixed earlier year. */
function CompareControl({ year, compare, onCompare }: { year: number; compare: Compare; onCompare: (c: Compare) => void }) {
  const earlier = ELECTION_YEARS.filter((y) => y < year).reverse();
  const prev = earlier[0];
  // A fixed year equal to the previous election shows as that year; both resolve the same way.
  const value = compare === null || !prev ? '' : String(compare);
  return (
    <div className="control compare-control">
      <label className="control-label" htmlFor="compare-select">Compare with</label>
      <select
        id="compare-select"
        value={value}
        disabled={!prev}
        title={prev ? 'Highlight seats (or, across a redraw, land) that changed party since an earlier election' : 'No earlier election to compare with'}
        onChange={(e) => onCompare(e.target.value === '' ? null : e.target.value === 'prev' ? 'prev' : Number(e.target.value))}
      >
        <option value="">Off</option>
        {prev && <option value="prev">Previous election ({prev})</option>}
        {earlier.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
    </div>
  );
}
