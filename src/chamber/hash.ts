export interface ChamberState { committee: string; member: string }

export function parseHash(hash: string): ChamberState {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const committee = p.get('committee') ?? '';
  const member = p.get('member') ?? '';
  return { committee: /^C\d{3}$/.test(committee) ? committee : '', member: /^A\d{4}$/.test(member) ? member : '' };
}

export function toHash(s: ChamberState): string {
  const p = new URLSearchParams();
  if (s.committee) p.set('committee', s.committee);
  if (s.member) p.set('member', s.member);
  const q = p.toString();
  return q ? `#${q}` : '';
}
