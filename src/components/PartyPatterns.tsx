/**
 * SVG fill patterns shared by every chart and the map (referenced as url(#id) from styles.css).
 * Rendered once at the app root so they exist in both map and table views.
 */
export default function PartyPatterns() {
  return (
    <svg className="pattern-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect className="hatch-bg" width="6" height="6" />
          <line className="hatch-line" x1="0" y1="0" x2="0" y2="6" />
        </pattern>
        {(['dem', 'rep', 'ind'] as const).map((p) => (
          <pattern key={p} id={`lead-${p}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect className={`lead-bg lead-bg-${p}`} width="5" height="5" />
            <line className={`lead-line lead-line-${p}`} x1="0" y1="0" x2="0" y2="5" />
          </pattern>
        ))}
      </defs>
    </svg>
  );
}
