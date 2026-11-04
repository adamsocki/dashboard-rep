import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { geoContains, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { feature, mesh } from 'topojson-client';
import type { Feature, MultiLineString } from 'geojson';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { partyClass, partyName, seatFill } from '../lib/party';
import { serviceDates, type Seat } from '../lib/members';
import { loadCityLabels, type CityLabel } from '../lib/data';
import { placeLabels, type CityIn } from '../lib/labels';
import { countedLabel, fmtMargin, fmtPct, fmtSwing, statusLabel, swing } from '../lib/results';
import type { ColorBy } from '../lib/urlState';
import { GROUPS, flipClass, flipLabel, partyGroup, type Group } from '../lib/compare';
import { H, W, districtFeatures, makeProjection, type DistrictFeature } from '../lib/geo';
import { BasemapRoads, BasemapUnder, CONTEXT_LABELS, useBasemap } from './Basemap';

/** Compare mode: the earlier election shown under the current one. */
export interface CompareView {
  fromYear: number;
  /** label for the later side: "2018" or "today" */
  toLabel: string;
  fromSeats: Seat[];
  /** earlier year's boundaries; only needed when the map was redrawn */
  fromTopo: Topology | null;
  samePlan: boolean;
}

interface Props {
  topo: Topology | null;
  counties: Topology | null;
  seats: Seat[];
  colorBy: ColorBy;
  selected: number | null;
  onSelect: (d: number | null) => void;
  chamberShort: string;
  loading: boolean;
  basemap: boolean;
  /** district fill opacity, 0–1 */
  opacity: number;
  onBasemap: (on: boolean) => void;
  onOpacity: (v: number) => void;
  compare?: CompareView | null;
}

const PLACES: { id: string; label: string; box: [[number, number], [number, number]] }[] = [
  { id: 'tx', label: 'All Texas', box: [[-106.65, 25.84], [-93.5, 36.5]] },
  { id: 'hou', label: 'Houston', box: [[-95.9, 29.45], [-94.95, 30.2]] },
  { id: 'dfw', label: 'DFW', box: [[-97.6, 32.5], [-96.4, 33.3]] },
  { id: 'aus', label: 'Austin', box: [[-98.05, 30.05], [-97.4, 30.65]] },
  { id: 'sat', label: 'San Antonio', box: [[-98.85, 29.2], [-98.2, 29.75]] },
  { id: 'rgv', label: 'Rio Grande Valley', box: [[-98.7, 25.85], [-97.1, 26.65]] },
  { id: 'elp', label: 'El Paso', box: [[-106.65, 31.6], [-106.1, 32.05]] },
];

export default function MapView({ topo, counties, seats, colorBy, selected, onSelect, chamberShort, loading, basemap, opacity, onBasemap, onOpacity, compare }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [t, setT] = useState({ x: 0, y: 0, k: 1 });
  const k = t.k;
  const layers = useBasemap(basemap);
  const [cityData, setCityData] = useState<CityLabel[] | null>(null);
  useEffect(() => {
    if (basemap && !cityData) loadCityLabels().then((d) => setCityData(d.places)).catch(() => {});
  }, [basemap, cityData]);
  const [hover, setHover] = useState<{ d: number; x: number; y: number; from: number | null } | null>(null);
  // A hover read from the previous map or comparison would name the wrong districts.
  useEffect(() => setHover(null), [topo, compare?.fromYear, compare?.fromTopo]);

  const projection = useMemo(makeProjection, []);
  const path = useMemo(() => geoPath(projection), [projection]);

  const districts = useMemo(() => {
    if (!topo) return [] as { d: number; path: string; centroid: [number, number]; area: number }[];
    return districtFeatures(topo).map((f) => ({
      d: f.properties.d,
      path: path(f) || '',
      centroid: labelPoint(f, path),
      area: path.area(f),
    }));
  }, [topo, path]);

  const countyLines = useMemo(() => {
    if (!counties) return { inner: '', outline: '', land: '' };
    const obj = counties.objects.counties as GeometryCollection;
    return {
      inner: path(mesh(counties, obj, (a, b) => a !== b) as MultiLineString) || '',
      outline: path(mesh(counties, obj, (a, b) => a === b) as MultiLineString) || '',
      land: path(feature(counties, counties.objects.state as GeometryCollection)) || '',
    };
  }, [counties, path]);

  const cities = useMemo<CityIn[]>(
    () =>
      (cityData ?? []).map((c) => {
        const [x, y] = projection([c.lon, c.lat]) ?? [NaN, NaN];
        return { name: c.name, pop: c.pop, x, y, outside: c.outside };
      }).filter((c) => Number.isFinite(c.x)),
    [cityData, projection],
  );
  const placed = useMemo(
    () => placeLabels(districts.map((f) => ({ d: f.d, x: f.centroid[0], y: f.centroid[1], area: f.area })), cities, { ...t, width: W, height: H }, { showCities: basemap }),
    [districts, cities, t, basemap],
  );
  const contextLabels = useMemo(
    () => CONTEXT_LABELS.map((c) => ({ ...c, p: projection(c.at)! })),
    [projection],
  );

  useEffect(() => {
    svgRef.current?.style.setProperty('--district-opacity', String(opacity));
  }, [opacity]);

  const seatByDistrict = useMemo(() => new Map(seats.map((s) => [s.district, s])), [seats]);

  // ---- compare mode ----
  const overlay = !!compare && !compare.samePlan;
  const fromSeatBy = useMemo(() => new Map((compare?.fromSeats ?? []).map((s) => [s.district, s])), [compare?.fromSeats]);
  /** Earlier plan's districts (redrawn maps only), with projected bounds for a quick hit test. */
  const fromDistricts = useMemo(() => {
    if (!overlay || !compare?.fromTopo) return [];
    return districtFeatures(compare.fromTopo).map((f) => ({ d: f.properties.d, f, path: path(f) || '', bounds: path.bounds(f) }));
  }, [overlay, compare?.fromTopo, path]);
  /** One clip path per party: every earlier district that party held. */
  const clips = useMemo(() => {
    const out: Record<Group, string> = { D: '', R: '', other: '' };
    for (const f of fromDistricts) {
      const g = partyGroup(fromSeatBy.get(f.d));
      if (g) out[g] += f.path;
    }
    return out;
  }, [fromDistricts, fromSeatBy]);
  const fills = useMemo(() => {
    const m = new Map<number, string>();
    for (const f of districts) {
      const seat = seatByDistrict.get(f.d);
      m.set(f.d, !compare ? seatFill(seat, colorBy) : overlay ? 'f-nodata' : flipClass(partyGroup(fromSeatBy.get(f.d)), seat));
    }
    return m;
  }, [districts, seatByDistrict, colorBy, compare, overlay, fromSeatBy]);
  /** Redrawn map: fills for the later districts, as seen through each earlier party's clip. */
  const groupFills = useMemo(() => {
    if (!overlay) return null;
    return Object.fromEntries(
      GROUPS.map((g) => [g, new Map(districts.map((f) => [f.d, flipClass(g, seatByDistrict.get(f.d))]))]),
    ) as Record<Group, Map<number, string>>;
  }, [overlay, districts, seatByDistrict]);
  const outlines = useMemo(() => {
    if (!overlay || !topo) return '';
    const obj = topo.objects.districts as GeometryCollection;
    return path(mesh(topo, obj, (a, b) => a !== b) as MultiLineString) || '';
  }, [overlay, topo, path]);

  /** Earlier-plan district under a screen point (redrawn maps only). */
  function fromDistrictAt(clientX: number, clientY: number): number | null {
    const ctm = gRef.current?.getScreenCTM();
    if (!fromDistricts.length || !ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    const lonlat = projection.invert?.([p.x, p.y]);
    if (!lonlat) return null;
    for (const f of fromDistricts) {
      const [[x0, y0], [x1, y1]] = f.bounds;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      if (geoContains(f.f, lonlat)) return f.d;
    }
    return null;
  }

  // Zoom / pan
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let frame = 0;
    const z = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 40])
      .translateExtent([[-100, -100], [W + 100, H + 100]])
      .on('zoom', (event: { transform: ZoomTransform }) => {
        gRef.current?.setAttribute('transform', event.transform.toString());
        cancelAnimationFrame(frame);
        const { x, y, k } = event.transform;
        frame = requestAnimationFrame(() => setT({ x, y, k }));
      });
    zoomRef.current = z;
    select(svg).call(z).on('dblclick.zoom', null);
    return () => {
      select(svg).on('.zoom', null);
      cancelAnimationFrame(frame);
    };
  }, []);

  function zoomTo(box: [[number, number], [number, number]]) {
    const svg = svgRef.current;
    const z = zoomRef.current;
    if (!svg || !z) return;
    const [x0, y1] = projection(box[0])!;
    const [x1, y0] = projection(box[1])!;
    const scale = Math.min(40, 0.92 / Math.max((x1 - x0) / W, (y1 - y0) / H));
    const t = zoomIdentity.translate(W / 2, H / 2).scale(scale).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    select(svg).transition().duration(650).call(z.transform, scale <= 1.01 ? zoomIdentity : t);
  }

  function zoomBy(factor: number) {
    const svg = svgRef.current;
    if (svg && zoomRef.current) select(svg).transition().duration(250).call(zoomRef.current.scaleBy, factor);
  }

  function onMove(e: React.PointerEvent, d: number) {
    const rect = wrapRef.current!.getBoundingClientRect();
    const from = !compare ? null : overlay ? fromDistrictAt(e.clientX, e.clientY) : d;
    setHover({ d, x: e.clientX - rect.left, y: e.clientY - rect.top, from });
  }

  const hoverSeat = hover ? seatByDistrict.get(hover.d) : null;
  const selectedFeature = selected ? districts.find((f) => f.d === selected) : null;
  const hoverFeature = overlay && hover ? districts.find((f) => f.d === hover.d) : null;
  const fromHoverSeat = compare && hover?.from ? fromSeatBy.get(hover.from) : undefined;
  const wrapW = wrapRef.current?.clientWidth ?? 800;

  return (
    <div className="map-wrap" ref={wrapRef}>
      <div className="map-tools" role="toolbar" aria-label="Map zoom">
        {PLACES.map((p) => (
          <button key={p.id} type="button" className="chip" onClick={() => zoomTo(p.box)}>
            {p.label}
          </button>
        ))}
        <span className="spacer" />
        <button type="button" className={`chip toggle ${basemap ? 'on' : ''}`} aria-pressed={basemap} onClick={() => onBasemap(!basemap)}>
          Basemap
        </button>
        <label className="opacity-control" title="District fill opacity: lower it to see the basemap underneath">
          <span>Fill</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(opacity * 100)}
            onChange={(e) => onOpacity(Number(e.target.value) / 100)}
            aria-label="District fill opacity"
          />
          <span className="num opacity-value">{Math.round(opacity * 100)}%</span>
        </label>
        <button type="button" className="chip icon" aria-label="Zoom in" onClick={() => zoomBy(1.6)}>+</button>
        <button type="button" className="chip icon" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.6)}>−</button>
      </div>
      <svg
        ref={svgRef}
        className={`map ${basemap ? 'has-basemap' : ''} ${opacity < 0.55 ? 'low-fill' : ''} ${compare ? 'map-compare' : colorBy === 'none' ? 'map-plain' : ''} ${!compare && seats.length && seats.every((x) => x.party === 'pending') ? 'map-pending' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Map of ${chamberShort} districts`}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          if (e.target === svgRef.current) onSelect(null);
        }}
      >
        {basemap && <rect className="bm-water" width={W} height={H} />}
        <g ref={gRef}>
          {basemap && <BasemapUnder layers={layers} path={path} texas={countyLines.land} />}
          <Districts districts={districts} fills={fills} onSelect={onSelect} onMove={onMove} />
          {groupFills && (
            <>
              <defs>
                {GROUPS.map((g) => (
                  <clipPath key={g} id={`was-${g}`} clipPathUnits="userSpaceOnUse">
                    <path d={clips[g]} />
                  </clipPath>
                ))}
              </defs>
              {GROUPS.map((g) => (
                <g key={g} className="flip-layer" clipPath={`url(#was-${g})`}>
                  <Districts districts={districts} fills={groupFills[g]} />
                </g>
              ))}
              <path className="flip-outlines" d={outlines} />
              {hoverFeature && <path className="district-hovered" d={hoverFeature.path} />}
            </>
          )}
          {basemap && <BasemapRoads layers={layers} path={path} k={k} />}
          <path className="county-lines" d={countyLines.inner} />
          <path className="state-outline" d={countyLines.outline} />
          {selectedFeature && <path className="district-selected" d={selectedFeature.path} />}
        </g>
        {/* Labels live in screen space so they keep a constant size and can avoid each other. */}
        <g className="labels" aria-hidden="true">
          {basemap &&
            contextLabels.map((c) => (
              <text key={c.name} className={c.water ? 'ctx-label water' : 'ctx-label'} x={c.p[0] * k + t.x} y={c.p[1] * k + t.y}>
                {c.name}
              </text>
            ))}
          {placed.districts.map(({ item, sx, sy }) => (
            <text key={item.d} className={`district-label ${seatByDistrict.get(item.d)?.leading ? 'on-tint' : ''}`} x={sx} y={sy} dy="0.35em">
              {item.d}
            </text>
          ))}
          {placed.cities.map(({ item, sx, sy }) => (
            <g key={item.name + item.x} className={`city-label ${item.pop >= 400_000 ? 'major' : ''}`}>
              <circle cx={sx} cy={sy} r={item.pop >= 400_000 ? 3 : 2.2} />
              <text x={sx + 6} y={sy} dy="0.35em">{item.name}</text>
            </g>
          ))}
        </g>
      </svg>
      {loading && <div className="map-loading">Loading boundaries…</div>}
      {hover && hoverSeat && (
        <div
          className="tooltip"
          role="status"
          ref={(el) => {
            if (!el) return;
            const left = Math.min(hover.x + 16, wrapW - el.offsetWidth - 8);
            el.style.left = `${Math.max(8, left)}px`;
            el.style.top = `${hover.y + 16}px`;
          }}
        >
          <div className="tt-title">
            {chamberShort} District {hover.d}
          </div>
          {compare && (
            <div className="tt-compare">
              <div className="tt-row">
                <span className={`swatch ${flipClass(partyGroup(fromHoverSeat), hoverSeat)}`} />
                <strong>{flipLabel(partyGroup(fromHoverSeat), hoverSeat)}</strong>
              </div>
              <div className="tt-sub">
                {compare.fromYear}:{' '}
                {fromHoverSeat?.member
                  ? `${compare.samePlan ? '' : `District ${hover.from} · `}${fromHoverSeat.member.name} (${fromHoverSeat.member.party})`
                  : hover.from
                    ? `District ${hover.from} · ${fromHoverSeat?.party === 'vacant' ? 'vacant' : 'no member data'}`
                    : 'outside the map'}
              </div>
            </div>
          )}
          {hoverSeat.live && hoverSeat.result ? (
            <ResultTooltip seat={hoverSeat} />
          ) : hoverSeat.party === 'pending' ? (
            <div className="tt-sub">2026 results pending</div>
          ) : hoverSeat.member ? (
            <>
              <div className="tt-row">
                <span className={`swatch ${partyClass(hoverSeat.party)}`} />
                <strong>{hoverSeat.member.name}</strong>
                <span className="muted">({hoverSeat.member.party})</span>
              </div>
              <div className="tt-sub">{partyName(hoverSeat.party)} · {serviceDates(hoverSeat.member)}</div>
              {hoverSeat.holdover && <div className="tt-sub">Not on the 2026 ballot (holdover)</div>}
              {hoverSeat.all.length > 1 && <div className="tt-sub">{hoverSeat.all.length} members held this seat this term</div>}
              {hoverSeat.result && <ResultTooltip seat={hoverSeat} />}
            </>
          ) : (
            <div className="tt-sub">Vacant</div>
          )}
          <div className="tt-hint">Click for district history</div>
        </div>
      )}
    </div>
  );
}

/** Race summary: live candidates on election night, or the certified result of the seat's election. */
function ResultTooltip({ seat }: { seat: Seat }) {
  const result = seat.result!;
  const margin = fmtMargin(result);
  const sw = seat.prev?.result ? swing(result, seat.prev.result) : null;
  return (
    <div className={seat.live ? '' : 'tt-result'}>
      <div className="tt-sub">
        {seat.live ? statusLabel(result) : `${seat.resultYear} election`}
        {!seat.live && margin && ` · ${margin}`}
        {!seat.live && result.status === 'runoff' && ' · went to a runoff'}
      </div>
      {result.candidates.slice(0, 3).map((c) => (
        <div key={c.name} className="tt-row tt-cand">
          <span className={`swatch ${partyClass(c.party)}`} />
          <span className="tt-cand-name">
            {c.name} <span className="muted">({c.party}{c.incumbent ? ', incumbent' : ''})</span>
            {c.winner && <span className="won-check" aria-label="winner"> ✓</span>}
          </span>
          {result.status !== 'uncontested' && result.totalVotes > 0 && <strong className="num">{fmtPct(c.pct)}</strong>}
        </div>
      ))}
      {countedLabel(result) && <div className="tt-sub">{countedLabel(result)}</div>}
      {sw !== null && (
        <div className="tt-sub">
          Swing since {seat.prev!.year}: <strong>{fmtSwing(sw)}</strong>{seat.live && result.status === 'leading' ? ' so far' : ''}
        </div>
      )}
      {seat.prev?.redrawn && <div className="tt-sub muted">District redrawn after {seat.prev.year}: no swing</div>}
    </div>
  );
}

interface DistrictsProps {
  districts: { d: number; path: string }[];
  /** fill class per district */
  fills: Map<number, string>;
  /** omitted for the clipped compare layers, which don't take pointer events */
  onSelect?: (d: number) => void;
  onMove?: (e: React.PointerEvent, d: number) => void;
}

const Districts = memo(function Districts({ districts, fills, onSelect, onMove }: DistrictsProps) {
  return (
    <g className="districts">
      {districts.map((f) => (
        <path
          key={f.d}
          d={f.path}
          className={`district ${fills.get(f.d) ?? 'p-vacant'}`}
          onPointerMove={onMove && ((e) => onMove(e, f.d))}
          onClick={onSelect && (() => onSelect(f.d))}
        />
      ))}
    </g>
  );
});

/** Centroid of the largest polygon, so labels land inside multipart districts. */
function labelPoint(f: DistrictFeature, path: ReturnType<typeof geoPath>): [number, number] {
  const g = f.geometry;
  if (g.type === 'MultiPolygon') {
    let best: Feature | null = null;
    let bestArea = -1;
    for (const coords of g.coordinates) {
      const part: Feature = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: coords } };
      const a = path.area(part);
      if (a > bestArea) {
        bestArea = a;
        best = part;
      }
    }
    if (best) return path.centroid(best) as [number, number];
  }
  return path.centroid(f) as [number, number];
}
