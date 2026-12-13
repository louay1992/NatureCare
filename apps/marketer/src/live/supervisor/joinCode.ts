// «كود الانضمام» in «حسابي» (NC355-18): a draft belongs to the team it was typed on, and after a change the code the
// server returned is what she sees and shares until the session is read again.
// Each save remembers the session read it was made on (`basis`, the teams array as read). The app reads the session
// again right after every save, and useLoad drops answers to reads started before that, so the first read that differs
// from the basis is authoritative for every team: all remembered codes are dropped then, whatever team is on screen and
// whatever code (a restored one included) the read shows. While no read follows (delayed or failed), the code the
// server returned stands.
export type TeamDraft = { team: string; value: string };
export type JoinCodeChanges = Record<string, { code: string; basis: unknown }>;

export const draftFor = (draft: TeamDraft | undefined, team: string) => (draft?.team === team ? draft.value : "");

export function recordJoinCodeChange(changes: JoinCodeChanges, team: string, result: unknown, basis: unknown): JoinCodeChanges {
  const r = result as { join_code?: unknown } | null | undefined;
  if (!r || typeof r.join_code !== "string" || !r.join_code) return changes;
  return { ...changes, [team]: { code: r.join_code, basis } };
}

export function settleJoinCodes(changes: JoinCodeChanges, read: unknown): JoinCodeChanges {
  const keys = Object.keys(changes);
  return keys.length && keys.some((k) => changes[k].basis !== read) ? {} : changes;
}

export function shownJoinCode(team: { id: string; join_code: string }, changes: JoinCodeChanges): string {
  return changes[team.id]?.code ?? team.join_code;
}
