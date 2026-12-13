// What a form on a marketer's file is bound to (review round of PR #355 at 903a51d3, NC355-87/88). A decision keeps the
// team, the appointment and the status she saw when she opened it, and is sent on them; once her refreshed file shows
// another team, appointment or status the draft is dropped and a new action is needed. Any form the refreshed file no
// longer allows closes, so the normal actions come back at once. A draft also keeps the revision of her membership (its
// latest event, NC355-89/90): a stop or restart done and undone elsewhere leaves the same status but a newer revision.
export type DecisionKind = "refuse" | "stop" | "restart" | "removeDeputy";
export type DecisionDraft = { k: DecisionKind; team: string; term: string | null; status: string; revision: number | null };
export type MemberMode = { k: "view" } | DecisionDraft | { k: "promote" } | { k: "rate" } | { k: "move" };
export type MemberSeen = {
  team_id: string; status: string; deputy: { id: string; state: string; kind: string } | null; revision?: number | null;
};

const VIEW: MemberMode = { k: "view" };

export function openDecision(k: DecisionKind, m: MemberSeen): DecisionDraft {
  return { k, team: m.team_id, term: m.deputy?.id ?? null, status: m.status, revision: m.revision ?? null };
}

/** The marketer as the decision is sent: the team, appointment and revision of the draft, never those of a later refresh. */
export function decisionTarget(draft: DecisionDraft, member: string) {
  return { id: member, team_id: draft.team, deputy: draft.term ? { id: draft.term } : null, revision: draft.revision };
}

function isDraft(mode: MemberMode): mode is DecisionDraft {
  return mode.k === "refuse" || mode.k === "stop" || mode.k === "restart" || mode.k === "removeDeputy";
}

/** The form her refreshed file still allows; `dropped` when a decision draft was closed without being sent. */
export function modeAfterRefresh(mode: MemberMode, m: MemberSeen): { mode: MemberMode; dropped: boolean } {
  if (isDraft(mode)) {
    const same = mode.team === m.team_id && mode.term === (m.deputy?.id ?? null) && mode.status === m.status
      && mode.revision === (m.revision ?? null);
    return same ? { mode, dropped: false } : { mode: VIEW, dropped: true };
  }
  const approved = m.status === "approved";
  const allowed = mode.k === "view"
    || (mode.k === "rate" && approved && !!m.deputy && m.deputy.state !== "pending")
    || (mode.k === "promote" && approved && !m.deputy)
    || (mode.k === "move" && approved);
  return { mode: allowed ? mode : VIEW, dropped: false };
}
