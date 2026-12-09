/** Page state in the URL hash. `leg` 0 = the legislature in office today. */
export interface ChamberState { leg: number; committee: string; member: string }

export function parseHash(hash: string): ChamberState {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const leg = p.get('leg') ?? '';
  const committee = p.get('committee') ?? '';
  const member = p.get('member') ?? '';
  return {
    leg: /^\d{2}$/.test(leg) ? Number(leg) : 0,
    committee: /^\d{1,7}$/.test(committee) ? committee : '',
    member: /^(A\d{4}|\d{1,7})$/.test(member) ? member : '',
  };
}

export function toHash(s: ChamberState): string {
  const p = new URLSearchParams();
  if (s.leg) p.set('leg', String(s.leg));
  if (s.committee) p.set('committee', s.committee);
  if (s.member) p.set('member', s.member);
  const q = p.toString();
  return q ? `#${q}` : '';
}
