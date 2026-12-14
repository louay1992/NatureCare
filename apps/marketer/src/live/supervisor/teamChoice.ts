export type TeamOption = {
  id: string; name: string; primary?: boolean; active_members?: number; capacity?: number;
  pending_members?: number; detail?: string; testID?: string;
};

export function describeTeam(t: TeamOption) {
  return [
    t.primary && "الأساسي", t.detail,
    t.active_members != null && `المفعّلات ${t.active_members}${t.capacity != null ? " من " + t.capacity : ""}`,
    t.pending_members && t.pending_members > 0 && `طلبات انضمام ${t.pending_members}`,
  ].filter(Boolean).join(" · ");
}

export const searchable = (teams: readonly TeamOption[]) => teams.length >= 6;
const plain = (s: string) => s.trim().replace(/[\u0640\u064b-\u065f]/g, "").replace(/[أإآ]/g, "ا").toLowerCase();
export function matchingTeams(teams: readonly TeamOption[], query: string) {
  const part = plain(query);
  return part ? teams.filter(t => plain(t.name).includes(part)) : teams;
}
