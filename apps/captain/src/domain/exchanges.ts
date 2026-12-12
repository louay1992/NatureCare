// A captain executes an assigned leg. Only the server can choose the solution,
// the amount and the warehouse or decide whether the complaint is justified.
export type ExchangeTask = {
  id: string; request_no: number; revision: number; order_no: number;
  status: "review" | "info" | "offered" | "ready" | "assigned" | "failed" | "completed" | "closed" | "rejected" | "cancelled" | "returning";
  leg: "inspection" | "exchange" | "giveback";
  customer_name?: string | null; customer_phone?: string | null; customer_address?: string | null;
  shipping: boolean; qty: number; product_name: string; actual_name?: string | null; replacement_name?: string | null;
  solution: "same" | "other" | "wait" | "refund"; picked: boolean; customer_delta: number | null; fee?: number | null;
  updated_at: string; task_note?: string | null;
};

export type ExchangeCommand = {
  action: "pickup" | "complete" | "fail";
  expected: Pick<ExchangeTask, "leg" | "qty" | "picked" | "request_no">;
  data: { role: "captain"; id: string; revision: number; request_id: string; note: string; amount?: number; delivered?: true };
};

export function exchangeStage(t: ExchangeTask) {
  if (t.status === "failed") return "تعذّرت المهمة";
  if (t.status === "cancelled") return "أُلغيت المهمة";
  if (t.status === "rejected") return t.leg === "giveback" ? "أُعيدت القطعة" : "رُفض الطلب";
  if (t.status === "completed" || t.status === "closed") return t.solution === "refund" ? "تم ردّ المبلغ" : "تم التبديل";
  if (t.status !== "assigned") return t.picked ? "عند الإدارة للفحص" : "قيد المراجعة";
  if (t.leg === "giveback") return "إعادة القطعة";
  if (t.leg === "inspection") return "استلام للفحص";
  if (t.solution === "refund") return "استرجاع معتمد";
  return "تبديل معتمد";
}

export function cashForTask(t: ExchangeTask): number | null {
  if (t.leg === "giveback" || t.leg === "inspection") return 0;
  const n = t.customer_delta;
  return t.leg === "exchange" && typeof n === "number" && Number.isFinite(n)
    && (t.solution !== "refund" || n <= 0) ? n : null;
}

export function exchangeStep(t: ExchangeTask): "pickup" | "complete" | null {
  if (t.shipping !== false || t.status !== "assigned" || !Number.isSafeInteger(t.revision)
    || !Number.isSafeInteger(t.qty) || t.qty < 1 || !t.id) return null;
  if (t.leg === "inspection") return t.picked === false ? "pickup" : null;
  if (t.leg === "giveback") return t.picked === true ? "complete" : null;
  if (cashForTask(t) === null || !["same", "other", "refund"].includes(t.solution)
    || (t.solution !== "refund" && !t.replacement_name)) return null;
  return t.picked === false ? "pickup" : t.picked === true ? "complete" : null;
}

export function exchangeCommand(t: ExchangeTask, action: ExchangeCommand["action"], request_id: string, note = ""): ExchangeCommand {
  const reason = note.trim();
  if (t.shipping !== false || t.status !== "assigned" || !t.id || !request_id || !Number.isSafeInteger(t.revision)
    || (action !== "fail" && action !== exchangeStep(t))) throw Error("حدّث المهمة وتحقّق من تعليمات الإدارة.");
  if (action === "fail" && !reason) throw Error("اكتب سبب التعذّر.");
  return { action, expected: { leg: t.leg, qty: t.qty, picked: t.picked, request_no: t.request_no }, data: {
    role: "captain", id: t.id, revision: t.revision, request_id, note: reason,
    ...(action === "complete" ? { delivered: true, amount: cashForTask(t)! } : {}),
  } };
}

export function confirmedExchange(cmd: ExchangeCommand, result: ExchangeTask | null) {
  if (!result || result.id !== cmd.data.id || !Number.isSafeInteger(result.revision)
    || result.revision <= cmd.data.revision || result.shipping !== false || result.leg !== cmd.expected.leg
    || result.qty !== cmd.expected.qty || result.request_no !== cmd.expected.request_no) return false;
  if (cmd.action === "fail") return result.status === "failed" && result.picked === cmd.expected.picked;
  if (!result.picked) return false;
  if (cmd.action === "pickup") return result.status === (result.leg === "inspection" ? "review" : "assigned");
  // The warehouse may have closed the case between a lost reply and an idempotent retry.
  const done = result.leg === "giveback" ? result.status === "rejected" : ["completed", "closed"].includes(result.status);
  return done && cashForTask(result) === cmd.data.amount;
}
