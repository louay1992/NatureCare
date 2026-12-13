// «كود الانضمام» in «حسابي» (NC355-18): a draft belongs to the team it was typed on, and after a change the code the
// server returned is what she sees and shares, until the session shows it or moves past it (a later change elsewhere).
export type TeamDraft = { team: string; value: string };
export type JoinCodeChange = { team: string; code: string; previous: string };

export const draftFor = (draft: TeamDraft | undefined, team: string) => (draft?.team === team ? draft.value : "");

export function joinCodeChange(team: string, seen: string, result: unknown): JoinCodeChange | undefined {
  const r = result as { join_code?: unknown; previous?: unknown } | null | undefined;
  if (!r || typeof r.join_code !== "string" || !r.join_code) return undefined;
  return { team, code: r.join_code, previous: typeof r.previous === "string" && r.previous ? r.previous : seen };
}

export function shownJoinCode(team: { id: string; join_code: string }, change: JoinCodeChange | undefined) {
  if (!change || change.team !== team.id) return team.join_code;
  return team.join_code === change.previous ? change.code : team.join_code;
}
