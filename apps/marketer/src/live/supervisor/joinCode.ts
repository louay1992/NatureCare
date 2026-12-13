// «كود الانضمام» in «حسابي» (NC355-18): a draft belongs to the team it was typed on, and after a change the code the
// server returned is what she sees and shares until the session is read again.
// Each save remembers the session read it was made on (`basis`, the teams array as read). The app reads the session
// again right after every save (a failed one included), and useLoad drops answers to reads started before that, so the
// first read that differs from the basis is authoritative for every team: all remembered saves are dropped then,
// whatever team is on screen and whatever code (a restored one included) the read shows. Until then:
// - a confirmed save shows and shares the code the server returned;
// - a save whose reply was lost (it may or may not have committed) is unresolved: the read's code shows, not shared;
// - a code another team confirmed is not shared on any team the stale read still gives it to, and a newer
//   confirmation of a code withdraws an older one of the same code on another team.
export type TeamDraft = { team: string; value: string };
export type JoinCodeChanges = Record<string, { code?: string; unsure?: true; basis: unknown }>;
export type JoinCodeView = { code: string; shareable: boolean };

export const draftFor = (draft: TeamDraft | undefined, team: string) => (draft?.team === team ? draft.value : "");

export function recordJoinCodeChange(changes: JoinCodeChanges, team: string, result: unknown, basis: unknown): JoinCodeChanges {
  const r = result as { join_code?: unknown } | null | undefined;
  if (!r || typeof r.join_code !== "string" || !r.join_code) return recordJoinCodeUnsure(changes, team, basis);
  const code = r.join_code;
  // The newest confirmation of a code wins: an older one of the same code on another team is unresolved now (it was
  // released there and taken here), so that team neither shows nor shares it until the session is read again.
  const next: JoinCodeChanges = {};
  for (const [k, v] of Object.entries(changes)) next[k] = k !== team && v.code === code ? { unsure: true, basis: v.basis } : v;
  return { ...next, [team]: { code, basis } };
}

export function recordJoinCodeUnsure(changes: JoinCodeChanges, team: string, basis: unknown): JoinCodeChanges {
  return { ...changes, [team]: { unsure: true, basis } };
}

export function settleJoinCodes(changes: JoinCodeChanges, read: unknown): JoinCodeChanges {
  const keys = Object.keys(changes);
  return keys.length && keys.some((k) => changes[k].basis !== read) ? {} : changes;
}

export function joinCodeView(team: { id: string; join_code: string }, changes: JoinCodeChanges): JoinCodeView {
  const own = changes[team.id];
  if (own?.code) return { code: own.code, shareable: true };
  if (own?.unsure) return { code: team.join_code, shareable: false };
  const elsewhere = Object.keys(changes).some((k) => k !== team.id && changes[k].code === team.join_code);
  return { code: team.join_code, shareable: !elsewhere };
}

export const shownJoinCode = (team: { id: string; join_code: string }, changes: JoinCodeChanges) => joinCodeView(team, changes).code;
