// «تصعيد» (decision 25; docs/supervisor-app-plan.ar.md, the inbox table): what is not her decision carries no decision
// button, only «بانتظار [صاحبة القرار]» and an escalation to the administration with her note. The escalation changes
// nobody's decision; the administration's reply comes back on the same item. The server checks everything again
// (supervisor_escalate, 20261214022000): her team, that the item still waits, one open escalation per item.
import { cleanReason } from "./client.ts";
import type { Escalation, InboxItem } from "./data";

export const ESCALATION_NOTE_MIN = 3;
export const ESCALATION_NOTE_MAX = 300;

type Escalable = Extract<InboxItem, { kind: Escalation["kind"] }>;
const escalable = (item: InboxItem): item is Escalable => item.kind === "pricing" || item.kind === "late_order";

/** The reference the server knows the item by: the price request, or the late order; null for anything else. */
export function escalationRef(item: InboxItem): string | null {
  if (item.kind === "pricing") return item.id;
  if (item.kind === "late_order") return item.order_id;
  return null;
}

const WAITS_FOR: Record<Escalation["kind"], string> = { pricing: "بانتظار المسوّقة", late_order: "عند الكابتن والإدارة" };

export type EscalationView = { waitsFor: string; state: "none" | "open" | "answered"; canEscalate: boolean; line: string };

/** What the item shows under its title: who decides, and where her escalation stands. */
export function escalationView(item: InboxItem): EscalationView | null {
  if (!escalable(item)) return null;
  const e = item.escalation ?? null;
  const waitsFor = WAITS_FOR[item.kind];
  if (!e) return { waitsFor, state: "none", canEscalate: true, line: "" };
  if (!e.closed_at) return { waitsFor, state: "open", canEscalate: false, line: `صعّدتِه إلى الإدارة: «${e.note}» — بانتظار ردّها` };
  return { waitsFor, state: "answered", canEscalate: true, line: `ردّ الإدارة: ${e.close_note ?? ""}` };
}

export type EscalationAttempt = { key: string; note: string };

/**
 * The request «إرسال التصعيد» sends (review NC355-76): a retry keeps its key only with the same note, spacing aside, so
 * a lost reply is answered with the escalation that arrived; an edited note is a new request, which the server refuses
 * while the first waits, naming the note that did arrive.
 */
export function escalationAttempt(kept: EscalationAttempt | null, text: string, newKey: () => string): EscalationAttempt {
  const note = cleanReason(text);
  return kept && kept.note === note ? kept : { key: newKey(), note };
}

/** The «تصعيد» form open on one item of one team: the note she is writing, the request it last sent, and its refusal. */
export type EscalationForm = { team: string; ref: string; attempt: EscalationAttempt | null; note: string; error: string };

export function escalationForm(team: string, ref: string): EscalationForm {
  return { team, ref, attempt: null, note: "", error: "" };
}

/**
 * The form once a reply comes back (review NC355-81). A reply belongs to the form it was sent from, on the team it was
 * sent from: it closes that form when the escalation went through or had already arrived, or shows its refusal there.
 * A form she has opened since, on another item or another team, stays as she left it, with her note.
 */
export function escalationReplied(form: EscalationForm | null, team: string, ref: string, reply: "closed" | { error: string }): EscalationForm | null {
  if (!form || form.team !== team || form.ref !== ref) return form;
  return reply === "closed" ? null : { ...form, error: reply.error };
}

/** Whether the server's refusal says an escalation of the item already reached the administration (20261214022300). */
export function escalationArrived(problem: string): boolean {
  return /^(سبق تصعيد هذا البند|وصل تصعيدكِ بملاحظته الأولى)/.test(problem);
}

/** What stops her note from being sent, in her words; empty when it can be. */
export function escalationNoteProblem(text: string): string {
  const note = cleanReason(text);
  if (!note) return "اكتبي ملاحظة التصعيد للإدارة.";
  if (note.length < ESCALATION_NOTE_MIN) return "الملاحظة 3 أحرف على الأقل.";
  if (note.length > ESCALATION_NOTE_MAX) return "الملاحظة 300 حرف على الأكثر.";
  return "";
}
