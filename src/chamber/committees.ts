export interface CommitteeMember { lrlId: number | null; name: string; role: string }
export interface Committee { id: number; chamber: 'H' | 'S'; name: string; url: string; members: CommitteeMember[] }
/** public/data/committees/<legislature>.json, written by scripts/fetch-committees.mjs */
export interface CommitteeFile { legislature: number; generated: string; source: string; sourceUrl: string; committees: Committee[] }

/** "vice-chair" -> "Vice chair" */
export const roleLabel = (role: string): string => {
  const s = role.replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const rank = (role: string) => (/vice/.test(role) ? 1 : /chair/.test(role) ? 0 : 2);

/** Chairs, vice chairs, then members in source order. */
export const blockOrder = (c: Committee): CommitteeMember[] => [...c.members].sort((a, b) => rank(a.role) - rank(b.role));

/** Every committee where any of `lrlIds` sits, with that member's role. */
export const committeesOf = (file: CommitteeFile | null, lrlIds: number[]) =>
  (file?.committees ?? []).flatMap((committee) => {
    const m = committee.members.find((x) => x.lrlId !== null && lrlIds.includes(x.lrlId));
    return m ? [{ committee, role: m.role }] : [];
  });

export const isSub = (c: Committee): boolean => /\bSubcommittee\b/i.test(c.name);
