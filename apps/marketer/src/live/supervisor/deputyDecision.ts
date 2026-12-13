// A deputy decision is bound to what she reviewed (review round of PR #355, NC355-83/84): the preview names a team and
// a marketer, and the slide waits for a new preview once her file says otherwise; the term the server answers is read
// (team, marketer, state, time) before the screen says anything was saved. A saved operation sent again answers its term
// as it is now, so a promotion cancelled by a transfer since is reported as such, not as saved.
import type { DeputyState, DeputyTerm } from "./data";

export type DeputyKind = "promote" | "rate";
export type DeputyOutcome = { ok: boolean; message: string };

/** Why the slide cannot confirm this preview now; empty when it can. */
export function deputyConfirmBlock(preview: { team_id: string; member_id: string } | undefined, member: { id: string; team_id: string }): string {
  if (!preview) return "";
  if (preview.team_id !== member.team_id) return "انتقلت إلى فريق آخر منذ المعاينة؛ أعيدي المعاينة على فريقها الحالي.";
  if (preview.member_id !== member.id) return "تغيّرت نائبة الفريق منذ المعاينة؛ أعيدي المعاينة.";
  return "";
}

function closedBy(term: DeputyTerm): string {
  switch (term.close_reason) {
    case "transferred": return ` بنقلها من ${term.team}`;
    case "suspended": return " بإيقافها";
    case "removed": return " بإنهاء النيابة";
    case "cancelled": return " قبل السريان";
    default: return "";
  }
}

/** What the screen says about the term the server returned, against the team and marketer she reviewed. */
export function deputyOutcome(kind: DeputyKind, term: DeputyTerm, reviewed: { team_id: string; member_id: string },
  at: (iso: string) => string): DeputyOutcome {
  if (term.team_id !== reviewed.team_id || term.member_id !== reviewed.member_id) {
    return { ok: false, message: "لم يُحفظ القرار على ما راجعتِه؛ حدّثي الملف وراجعي النائبة من جديد." };
  }
  if (term.state === "cancelled" || term.state === "ended") {
    const cancelled = term.state === "cancelled";
    const lead = kind === "promote" ? `لم تعد الترقية سارية: ${cancelled ? "أُلغيت" : "انتهت"}`
      : `لم يعد تغيير النسبة سارياً: ${cancelled ? "أُلغي" : "انتهى"}`;
    return { ok: false, message: `${lead}${closedBy(term)}. حدّثي الملف ثم أعيدي القرار إن أردتِ.` };
  }
  const saved = kind === "promote" ? "حُفظت الترقية" : `حُفظت النسبة ${Number(term.rate)}%`;
  return { ok: true, message: term.state === "active" ? `${saved}؛ سارية الآن.` : `${saved}؛ تسري ${at(term.effective_at)}.` };
}

/**
 * After ending a post: the team's state the server returned must hold no post of hers, in force or waiting (NC355-86).
 * A replacement appointed since is someone else's post; her own still there means nothing ended, whatever was sent.
 */
export function removalOutcome(state: DeputyState, member: string): DeputyOutcome {
  if (state.current?.member_id === member || state.pending?.member_id === member) {
    return { ok: false, message: "ما زالت النيابة سارية؛ حدّثي الملف ثم أكّدي الإنهاء من جديد." };
  }
  return { ok: true, message: "انتهت النيابة." };
}
