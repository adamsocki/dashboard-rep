export interface CommitteeMember { id: string | null; name: string; role: string }
export interface Committee { code: string; chamber: 'H' | 'S'; name: string; appointed: string | null; url: string; members: CommitteeMember[] }
export interface CommitteeFile { session: string; generated: string; source: string; sourceUrl: string; committees: Committee[] }

export const ROLE_LABEL: Record<string, string> = { chair: 'Chair', 'vice-chair': 'Vice chair', member: 'Member' };
const rank = (role: string) => (role === 'chair' ? 0 : role === 'vice-chair' ? 1 : 2);

/** Chair, vice chair, then members in source order. */
export const blockOrder = (c: Committee): CommitteeMember[] => [...c.members].sort((a, b) => rank(a.role) - rank(b.role));

/** Every committee a member sits on, with their role. */
export const committeesOf = (file: CommitteeFile | null, id: string) =>
  (file?.committees ?? []).flatMap((committee) => {
    const m = committee.members.find((x) => x.id === id);
    return m ? [{ committee, role: m.role }] : [];
  });

/** "Subcommittee" rows from TLO ("S/C on ...", "Appropriations - S/C on ..."). */
export const isSub = (c: Committee): boolean => /(^|\s)S\/C\b/.test(c.name);
