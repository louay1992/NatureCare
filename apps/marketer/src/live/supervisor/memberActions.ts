// The supervisor's decisions on a marketer's file, as the calls they send: every decision that the server records with
// a reason carries hers (refusal, suspension, reactivation, move), and a move is checked before it is sent. The server
// keeps the final word: a refusal from it (an administration stop, an order opened meanwhile, a full team) is shown as is.
import { cleanReason, type SupervisorClient } from "./client.ts";
import type { TransferCheck } from "./data";

export { cleanReason };
export const REASON_MIN = 3;
export const REASON_MAX = 300;

/** What stops a reason from being sent, in her words; empty when it can be. */
export function reasonProblem(text: string): string {
  const reason = cleanReason(text);
  if (reason.length < REASON_MIN) return "اكتبي السبب (3 أحرف على الأقل).";
  if (reason.length > REASON_MAX) return "السبب 300 حرف على الأكثر.";
  return "";
}

export type Decision = "refuse" | "stop" | "restart" | "removeDeputy";

/** Sends one decision with her reason; ending the deputy's post is the only one whose reason is optional. */
export async function confirmDecision(client: SupervisorClient, kind: Decision,
  member: { id: string; team_id: string; deputy?: { id: string } | null; revision?: number | null }, reason: string) {
  if (kind !== "removeDeputy") {
    const problem = reasonProblem(reason);
    if (problem) throw new Error(problem);
  }
  switch (kind) {
    case "refuse": return client.decide(member.id, false, reason);
    // Stop and restart go on the file she reviewed; the server refuses them once it changed (NC355-89/90).
    case "stop":
    case "restart":
      return client.setActive(member.id, kind === "restart", reason,
        { team: member.team_id, term: member.deputy?.id ?? null, revision: member.revision ?? null });
    // The term she saw ending: sent again once it is closed, the server changes nothing (NC355-60).
    case "removeDeputy":
      if (!member.deputy) throw new Error("حدّثي الملف ثم أعيدي المحاولة.");
      return client.deputyRemove(member.team_id, reason, member.deputy.id);
  }
}

function openOrdersWords(n: number): string {
  if (n === 1) return "طلب مفتوح";
  if (n === 2) return "طلبان مفتوحان";
  if (n <= 10) return `${n} طلبات مفتوحة`;
  return `${n} طلباً مفتوحاً`;
}

/** Why the move cannot happen now, from the server's check; empty when it can. */
export function transferBlock(check: TransferCheck): string {
  const open = Number(check.open_count) || 0;
  if (open > 0) return `لديها ${openOrdersWords(open)}؛ تنتقل بعد إغلاقها.`;
  if (check.counts_toward_cap && Number(check.target_active) >= Number(check.capacity)) return "الفريق الهدف مكتمل؛ لا مكان فيه الآن.";
  return "";
}

export const MOVE_FILE_CHANGED = "تغيّر ملفها منذ فتحتِ النقل؛ حدّثي الملف وراجعيه ثم أعيدي النقل.";

/**
 * The move as sent: her reason first, the server's check again just before, then the move (which checks once more). It
 * goes on the file she reviewed (NC355-91): a check that finds her in another team stops it here, and the server refuses
 * any other change of team, appointment or revision under its lock.
 */
export async function moveMember(client: SupervisorClient, key: string, member: string, team: string, reason: string,
  seen: { from: string; term: string | null; revision: number | null }) {
  const problem = reasonProblem(reason);
  if (problem) throw new Error(problem);
  const check = await client.transferCheck(member, team);
  if (check.from_team !== seen.from) throw new Error(MOVE_FILE_CHANGED);
  const block = transferBlock(check);
  if (block) throw new Error(block);
  try {
    return await client.transfer(key, member, team, reason, seen);
  } catch (problem) {
    // Its answer was lost on the way: the same move under the same key answers with what the server recorded, once
    // (NC355-93). A refusal from the server is final and is never sent again.
    if ((problem as { connection?: boolean } | null)?.connection !== true) throw problem;
    return client.transfer(key, member, team, reason, seen);
  }
}
