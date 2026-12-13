// What a form on a marketer's file is bound to (review rounds of PR #355 at 903a51d3 and ff2fc270, NC355-87/88/89/90/91).
// A decision or a move keeps what she saw when she opened it: the team, the appointment, the status and the revision of
// her membership (its latest event). It is sent on them, and the server refuses it once any has changed. Once her refreshed
// file shows another of them the draft is dropped and a new action is needed (a stop or restart done and undone elsewhere
// leaves the same status but a newer revision). Any form the refreshed file no longer allows closes, so the normal actions
// come back at once.
export type DecisionKind = "refuse" | "stop" | "restart" | "removeDeputy";
type Seen = { team: string; term: string | null; status: string; revision: number | null };
export type DecisionDraft = { k: DecisionKind } & Seen;
/** A move keeps its own operation id: retries of this move only, never a move reviewed later (NC355-93). */
export type MoveDraft = { k: "move"; key: string } & Seen;
export type MemberMode = { k: "view" } | DecisionDraft | MoveDraft | { k: "promote" } | { k: "rate" };
export type MemberSeen = {
  team_id: string; status: string; deputy: { id: string; state: string; kind: string } | null; revision?: number | null;
};

const VIEW: MemberMode = { k: "view" };

const seenOf = (m: MemberSeen): Seen => ({ team: m.team_id, term: m.deputy?.id ?? null, status: m.status, revision: m.revision ?? null });

export function openDecision(k: DecisionKind, m: MemberSeen): DecisionDraft {
  return { k, ...seenOf(m) };
}

export function openMove(m: MemberSeen, key: string): MoveDraft {
  return { k: "move", key, ...seenOf(m) };
}

/** The file the move is sent on: the team she was in, her appointment (or none) and the revision (NC355-91). */
export function moveSeen(draft: MoveDraft) {
  return { from: draft.team, term: draft.term, revision: draft.revision };
}

/** The marketer as the decision is sent: the team, appointment and revision of the draft, never those of a later refresh. */
export function decisionTarget(draft: DecisionDraft, member: string) {
  return { id: member, team_id: draft.team, deputy: draft.term ? { id: draft.term } : null, revision: draft.revision };
}

function isDraft(mode: MemberMode): mode is DecisionDraft | MoveDraft {
  return mode.k === "refuse" || mode.k === "stop" || mode.k === "restart" || mode.k === "removeDeputy" || mode.k === "move";
}

/** The form her refreshed file still allows; `dropped` when a decision draft was closed without being sent. */
export function modeAfterRefresh(mode: MemberMode, m: MemberSeen): { mode: MemberMode; dropped: boolean } {
  if (isDraft(mode)) {
    const now = seenOf(m);
    const same = mode.team === now.team && mode.term === now.term && mode.status === now.status && mode.revision === now.revision;
    return same ? { mode, dropped: false } : { mode: VIEW, dropped: true };
  }
  const approved = m.status === "approved";
  const allowed = mode.k === "view"
    || (mode.k === "rate" && approved && !!m.deputy && m.deputy.state !== "pending")
    || (mode.k === "promote" && approved && !m.deputy);
  return { mode: allowed ? mode : VIEW, dropped: false };
}

/** The server refused because her file changed since the form was opened: the form closes and her file is read again. */
export const fileChanged = (problem: string) => /تغيّر ملفها|حدّثي (?:الملف|ملفها)/.test(problem);

/**
 * What she reads after a refusal (NC355-92). Her file is read again for her when it changed, so she is not asked to, and
 * the notice says it was reloaded only once that read succeeded: while it runs it says so, and a failed read is left to
 * the warning with its retry.
 */
export function refusalNotice(problem: string, read: { loading: boolean; error: string }): string {
  if (!fileChanged(problem)) return problem;
  const closed = "تغيّر ملفها منذ فتحتِ النموذج، فأُغلق دون إرسال";
  if (read.error) return closed + ".";
  return read.loading ? closed + ". جارٍ تحميله من جديد…" : closed + " وأُعيد تحميله. راجعيه ثم ابدئي من جديد.";
}

/** A reward or voucher quote counts only for the file on screen: the same team and revision (NC355-94). */
export function quoteOnFile(quote: { team_id?: string; revision?: number | null } | undefined, seen: { team: string; revision: number | null }) {
  return !!quote && quote.team_id === seen.team && (quote.revision ?? null) === seen.revision;
}

/** The form after a refusal (NC355-92): closed when her file changed, as typed for any other refusal. */
export function modeAfterRefusal(mode: MemberMode, problem: string): MemberMode {
  return fileChanged(problem) ? VIEW : mode;
}
