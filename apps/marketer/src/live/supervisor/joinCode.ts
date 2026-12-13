// «كود الانضمام» in «حسابي» (NC355-18): a draft belongs to the team it was typed on, and after a change the code the
// server returned is what she sees and shares, until a fresh read of the session shows it or moves past it.
// Confirmed codes are kept per team, each with every code that team retired since the session last read it: one value
// for all teams let B's save replace A's, so A shared the code it had released and B then took, and a second save on A
// brought A's original code back while the session was still stale.
export type TeamDraft = { team: string; value: string };
export type JoinCodeChanges = Record<string, { code: string; retired: string[] }>;

export const draftFor = (draft: TeamDraft | undefined, team: string) => (draft?.team === team ? draft.value : "");

export function recordJoinCodeChange(changes: JoinCodeChanges, team: string, seen: string, result: unknown): JoinCodeChanges {
  const r = result as { join_code?: unknown; previous?: unknown } | null | undefined;
  if (!r || typeof r.join_code !== "string" || !r.join_code) return changes;
  const code = r.join_code;
  const before = changes[team];
  const retired = [...(before?.retired ?? []), ...(before ? [before.code] : []), seen, typeof r.previous === "string" ? r.previous : ""]
    .filter((c, i, all) => c && c !== code && all.indexOf(c) === i);
  return { ...changes, [team]: { code, retired } };
}

export function shownJoinCode(team: { id: string; join_code: string }, changes: JoinCodeChanges): string {
  const change = changes[team.id];
  return change && change.retired.includes(team.join_code) ? change.code : team.join_code;
}

// A fresh read that shows the confirmed code (or any code she did not retire) ends the need to remember it.
export function settleJoinCodes(changes: JoinCodeChanges, team: { id: string; join_code: string }): JoinCodeChanges {
  const change = changes[team.id];
  if (!change || change.retired.includes(team.join_code)) return changes;
  const { [team.id]: _done, ...rest } = changes;
  return rest;
}
