import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { geoConicConformal, geoPath, type GeoProjection } from 'd3-geo';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { feature, mesh } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry, MultiLineString } from 'geojson';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { partyClass, partyName, seatFill } from '../lib/party';
import { serviceDates, type Seat } from '../lib/members';
import { loadCityLabels, type CityLabel } from '../lib/data';
import { placeLabels, type CityIn } from '../lib/labels';
import { countedLabel, fmtMargin, fmtPct, fmtSwing, statusLabel, swing } from '../lib/results';
import type { ColorBy } from '../lib/urlState';
import { BasemapRoads, BasemapUnder, CONTEXT_LABELS, useBasemap } from './Basemap';

const W = 1000;
const H = 940;

type DistrictFeature = Feature<Geometry, { d: number }>;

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

function makeProjection(): GeoProjection {
  // Texas-centred Lambert conformal conic (similar to the TLC's own projection).
  // Fit to points sampled along Texas's lon/lat bounding box. (A Polygon would need clockwise
  // winding to mean "inside" on the sphere; points sidestep that, and sampling the edges covers
  // the curved parallels of the conic projection.)
  const pts: [number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const lon = -106.65 + (i / 20) * (106.65 - 93.5);
    pts.push([lon, 25.84], [lon, 36.5]);
  }
  const outline = { type: 'MultiPoint' as const, coordinates: pts };
  return geoConicConformal().parallels([27.5, 35]).rotate([100, 0]).fitExtent([[12, 12], [W - 12, H - 12]], outline);
}

export default function MapView({ topo, counties, seats, colorBy, selected, onSelect, chamberShort, loading, basemap, opacity, onBasemap, onOpacity }: Props) {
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
  const [hover, setHover] = useState<{ d: number; x: number; y: number } | null>(null);

  const projection = useMemo(makeProjection, []);
  const path = useMemo(() => geoPath(projection), [projection]);

  const districts = useMemo(() => {
    if (!topo) return [] as { d: number; path: string; centroid: [number, number]; area: number }[];
    const fc = feature(topo, topo.objects.districts as GeometryCollection<{ d: number }>) as unknown as FeatureCollection<Geometry, { d: number }>;
    return fc.features.map((f: DistrictFeature) => ({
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
    setHover({ d, x: e.clientX - rect.left, y: e.clientY - rect.top });
  }

  const hoverSeat = hover ? seatByDistrict.get(hover.d) : null;
  const selectedFeature = selected ? districts.find((f) => f.d === selected) : null;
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
        className={`map ${basemap ? 'has-basemap' : ''} ${opacity < 0.55 ? 'low-fill' : ''} ${colorBy === 'none' ? 'map-plain' : ''} ${seats.length && seats.every((x) => x.party === 'pending') ? 'map-pending' : ''}`}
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
          <Districts districts={districts} seatByDistrict={seatByDistrict} colorBy={colorBy} onSelect={onSelect} onMove={onMove} />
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
  seatByDistrict: Map<number, Seat>;
  colorBy: ColorBy;
  onSelect: (d: number) => void;
  onMove: (e: React.PointerEvent, d: number) => void;
}

const Districts = memo(function Districts({ districts, seatByDistrict, colorBy, onSelect, onMove }: DistrictsProps) {
  return (
    <g className="districts">
      {districts.map((f) => {
        const seat = seatByDistrict.get(f.d);
        return (
          <path
            key={f.d}
            d={f.path}
            className={`district ${seatFill(seat, colorBy)}`}
            onPointerMove={(e) => onMove(e, f.d)}
            onClick={() => onSelect(f.d)}
          />
        );
      })}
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
