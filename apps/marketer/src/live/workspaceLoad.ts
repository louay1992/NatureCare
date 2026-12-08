// The workspace loads in stages (skeleton loading, 7 December 2026): the shell opens as soon as her profile is known,
// and the catalogue and the orders arrive on their own, each region showing its template until its own part lands.
// Opened with the copy kept on the phone, the data is shown at once with a light refresh indicator instead.

export type WorkspacePart = "catalog" | "orders";
export type PartState = { loading: boolean; error?: string };
/** `refreshing`: the parts on screen from the copy kept on the phone that the server has not confirmed yet. */
export type WorkspaceParts = { catalog: PartState; orders: PartState; refreshing: WorkspacePart[] };

export const idleParts: WorkspaceParts = { catalog: { loading: false }, orders: { loading: false }, refreshing: [] };

/** A load starting. A part already on screen keeps its data (a refresh never brings its template back); a part with no
 *  data waits in its template, and a retry clears its earlier message. `fromCache`: the data shown is the copy kept on
 *  the phone, being checked against the server. */
export function startParts(shown: Record<WorkspacePart, boolean>, fromCache = false): WorkspaceParts {
  return {
    catalog: { loading: !shown.catalog }, orders: { loading: !shown.orders },
    refreshing: fromCache ? (["catalog", "orders"] as const).filter((part) => shown[part]) : [],
  };
}

/** A part answered. Its data landed, or, for a part that was waiting in its template, its message is kept for its own
 *  region; a part already on screen keeps its data and the shell reports the failed refresh beside it. */
export function finishPart(parts: WorkspaceParts, part: WorkspacePart, error?: string): WorkspaceParts {
  const waited = parts[part].loading;
  return { ...parts, [part]: error && waited ? { loading: false, error } : { loading: false }, refreshing: parts.refreshing.filter((p) => p !== part) };
}

type KeptWorkspace = { at: number; snapshot: { profile: { membership?: string | null; must_change_password?: boolean | null } } };

/** The copy kept on the phone may open the workspace before the server answers only for an approved account whose
 *  session is still valid: the same rule as the offline copy. */
export function cachedWorkspaceUsable(kept: KeptWorkspace | null | undefined, sessionExpiresAt: number | undefined, now: number) {
  return !!kept && kept.snapshot.profile.membership === "approved" && !kept.snapshot.profile.must_change_password
    && (sessionExpiresAt ?? 0) * 1000 > now;
}

/** The role the server confirmed in this run, per account. The copy kept on the phone may name an older role (a
 *  supervisor made a manager since), so a section a role opens asks the server only once that role is confirmed. */
export type ConfirmedRole = { owner: string; role: string };

export function roleConfirmed(confirmed: ConfirmedRole | undefined, owner: string, role: string) {
  return !!confirmed && confirmed.owner === owner && confirmed.role === role;
}
