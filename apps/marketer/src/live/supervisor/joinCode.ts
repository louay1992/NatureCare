// «كود الانضمام» in «حسابي» (NC355-18): a draft belongs to the team it was typed on, and after a change the code the
// server returned is what she sees and shares until the session is read again.
// Each save remembers the session read it was made on (`basis`, the teams array as read). The app reads the session
// again right after every save (a failed one included), and useLoad drops answers to reads started before that, so the
// first read that differs from the basis is authoritative for every team: all remembered saves are dropped then,
// whatever team is on screen and whatever code (a restored one included) the read shows. Until then:
// - a confirmed save shows and shares the code the server returned;
// - a save whose reply was lost (it may or may not have committed) is unresolved: the read's code shows, not shared,
//   and the code it tried (normalised as the server does) is withheld on every team, also after a later edit;
// - every code a team confirmed before its latest save is withheld on the other teams too;
// - a code another team confirmed is not shared on any team the stale read still gives it to, and a newer
//   confirmation of a code withdraws an older one of the same code on another team.
export type TeamDraft = { team: string; value: string };
export type JoinCodeEntry = { code?: string; unsure?: true; tried?: string[]; basis: unknown };
export type JoinCodeChanges = Record<string, JoinCodeEntry>;
export type JoinCodeView = { code: string; shareable: boolean };

export const draftFor = (draft: TeamDraft | undefined, team: string) => (draft?.team === team ? draft.value : "");

/** As the server's code_norm: Latin digits, no spaces, direction marks or dashes, upper case. */
export function normalizeJoinCode(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s‎‏‪-‮⁦-⁩-]/g, "")
    .toUpperCase();
}

export function recordJoinCodeChange(changes: JoinCodeChanges, team: string, result: unknown, basis: unknown): JoinCodeChanges {
  const r = result as { join_code?: unknown } | null | undefined;
  if (!r || typeof r.join_code !== "string" || !r.join_code) return recordJoinCodeUnsure(changes, team, basis);
  const code = r.join_code;
  // The newest confirmation of a code wins: an older one of the same code on another team is unresolved now (it was
  // released there and taken here), so that team neither shows nor shares it until the session is read again.
  const next: JoinCodeChanges = {};
  for (const [k, v] of Object.entries(changes)) {
    next[k] = k !== team && v.code === code ? { unsure: true, tried: v.tried, basis: v.basis } : v;
  }
  // A code this team confirmed before stays withheld on the other teams until the read (ChatGPT at 3293eb2e: B's second
  // save let A share the obsolete code it had released to B).
  const before = changes[team];
  return { ...next, [team]: { code, tried: before?.code && before.code !== code ? withCode(before.tried, before.code) : before?.tried, basis } };
}

const withCode = (tried: string[] | undefined, code: string | undefined) =>
  code ? [...(tried ?? []), normalizeJoinCode(code)] : tried;

export function recordJoinCodeUnsure(changes: JoinCodeChanges, team: string, basis: unknown, attempted?: string): JoinCodeChanges {
  const tried = [...(withCode(changes[team]?.tried, changes[team]?.code) ?? []), ...(attempted ? [normalizeJoinCode(attempted)] : [])];
  return { ...changes, [team]: { unsure: true, tried, basis } };
}

export function settleJoinCodes(changes: JoinCodeChanges, read: unknown): JoinCodeChanges {
  const keys = Object.keys(changes);
  return keys.length && keys.some((k) => changes[k].basis !== read) ? {} : changes;
}

export function joinCodeView(team: { id: string; join_code: string }, changes: JoinCodeChanges): JoinCodeView {
  const own = changes[team.id];
  const code = own?.code ?? team.join_code;
  if (own?.unsure) return { code: team.join_code, shareable: false };
  const shown = normalizeJoinCode(code);
  const others = Object.keys(changes).filter((k) => k !== team.id).map((k) => changes[k]);
  // A code another team tried and may hold now, or (for the read's code) one another team confirmed.
  const taken = others.some((e) => e.tried?.includes(shown) || (!own?.code && e.code !== undefined && normalizeJoinCode(e.code) === shown));
  return { code, shareable: !taken };
}

export const shownJoinCode = (team: { id: string; join_code: string }, changes: JoinCodeChanges) => joinCodeView(team, changes).code;
