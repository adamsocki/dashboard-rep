import type { DotPlace } from './chart';
import type { Seat } from './seats';

const S = 100; // layout is in unit coordinates; draw at x100 so transforms use friendly numbers
const PARTY: Record<string, string> = { D: 'Democrat', R: 'Republican' };

export default function DotChart({ seats, places, dot, bottom, picked, onPick }: {
  seats: Seat[];
  places: Map<number, DotPlace>;
  dot: number;
  /** lowest y the chart must show (largest committee block) */
  bottom: number;
  /** district of the selected member's seat, 0 for none */
  picked: number;
  onPick: (key: string) => void;
}) {
  const moved = seats.filter((s) => places.get(s.district)!.order >= 0);
  return (
    <svg className="dot-chart" viewBox={`${-1.1 * S} ${-1.1 * S} ${2.2 * S} ${(1.1 + bottom) * S}`} role="group" aria-label="Seats">
      {moved.map((s) => {
        const h = places.get(s.district)!.home;
        return <circle key={`ghost-${s.district}`} className="ghost" cx={h.x * S} cy={h.y * S} r={dot * S} />;
      })}
      {seats.map((s) => {
        const p = places.get(s.district)!;
        const m = s.member;
        const lead = p.role.includes('chair');
        const cls = ['dot', `dot-${s.party}`, p.dim && 'dim', lead && 'lead', s.district === picked && 'picked'].filter(Boolean).join(' ');
        const label = m ? `${m.name}, ${PARTY[m.party ?? ''] ?? 'party not listed'}, District ${s.district}` : `District ${s.district}: no member listed`;
        return (
          <circle
            key={s.district}
            className={cls}
            r={dot * S}
            style={{ transform: `translate(${p.x * S}px, ${p.y * S}px)`, transitionDelay: p.order >= 0 ? `${p.order * 30}ms` : '0ms' }}
            tabIndex={m ? 0 : -1}
            role={m ? 'button' : undefined}
            aria-label={label}
            onClick={() => m && onPick(m.key)}
            onKeyDown={(e) => { if (m && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick(m.key); } }}
          >
            <title>{label}</title>
          </circle>
        );
      })}
    </svg>
  );
}
