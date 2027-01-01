// NatureCare Plus rewards on the captain's side: «هدايا المسوّقات» in the approved design (29 December 2026). A marketer redeems her Plus points for a
// gift; the console prepares it and hands it to one captain, who delivers it. The server (captain_club_rewards,
// club_reward_action 'deliver') decides everything: the captain sees only the tasks assigned to him, a stale or
// reassigned confirmation is refused, and a product reward leaves his stock once, on delivery.
import { money } from "./model.ts";
export type ClubStage = "pending" | "preparing" | "with_captain" | "fulfilled" | "rejected";
export type ClubEvent = { stage: ClubStage | string; at: string };
export type ClubRewardTask = {
  claim_id: string; request_no: number; revision: number; stage: ClubStage; reward_name: string;
  recipient_name: string; phone: string; address: string; updated_at: string;
  // Also returned by the server today (club_fulfilment_public), older rows may lack them.
  product_id?: string | null; image_url?: string | null; description?: string; terms?: string; delivery_method?: string;
  cash?: number | string; events?: ClubEvent[];
  province?: string; area?: string; currency?: string; recipient_note?: string; delivery_fee?: number;
};
export const clubStages: Record<ClubStage, string> = {
  pending: "قيد المراجعة", preparing: "قيد التجهيز", with_captain: "جاهزة للتسليم", fulfilled: "تم الاستلام", rejected: "ألغي الطلب",
};
export type ClubFilter = "waiting" | "finished";
/** Where a task belongs: waiting (with the console or with him), delivered, or cancelled by the console. */
export function clubBucket(task: Pick<ClubRewardTask, "stage">): "waiting" | "delivered" | "cancelled" | "pending" {
  if (task.stage === "preparing" || task.stage === "with_captain") return "waiting";
  if (task.stage === "fulfilled") return "delivered";
  return task.stage === "rejected" ? "cancelled" : "pending";
}
const time = (value?: string) => { const t = Date.parse(value || ""); return Number.isFinite(t) ? t : 0; };
/** Waiting: what he can hand over now first, then what the console still prepares; newest first within each.
 *  Finished, delivered and cancelled: newest first. */
export function clubRows(tasks: ClubRewardTask[], filter: ClubFilter | "delivered" | "cancelled") {
  const rank = (t: ClubRewardTask) => (t.stage === "with_captain" ? 0 : 1);
  const within = (t: ClubRewardTask) => { const at = clubBucket(t); return at === filter || (filter === "finished" && (at === "delivered" || at === "cancelled")); };
  return tasks.filter(within)
    .sort((a, b) => (filter === "waiting" ? rank(a) - rank(b) : 0) || time(b.updated_at) - time(a.updated_at) || b.request_no - a.request_no);
}
export function clubCounts(tasks: ClubRewardTask[]) {
  let ready = 0, preparing = 0, delivered = 0, cancelled = 0;
  for (const t of tasks) {
    if (t.stage === "with_captain") ready++;
    else if (t.stage === "preparing") preparing++;
    else if (t.stage === "fulfilled") delivered++;
    else if (t.stage === "rejected") cancelled++;
  }
  return { ready, preparing, waiting: ready + preparing, delivered, cancelled };
}

export type RewardKind = "product" | "cash" | "gift";
/** The reward's kind from what the server sends: a product from stock, a balance credit, or another gift. */
export function rewardKind(task: Pick<ClubRewardTask, "product_id" | "cash">): RewardKind {
  if (task.product_id) return "product";
  return Number(task.cash || 0) > 0 ? "cash" : "gift";
}
export const rewardKinds: Record<RewardKind, { label: string; icon: string }> = {
  product: { label: "منتج NatureCare", icon: "box" }, cash: { label: "رصيد للمسوّقة", icon: "wallet" }, gift: { label: "هدية", icon: "gift" },
};

/** The task's journey for the detail view: requested → prepared → with you → received, each with its time when known. */
export function clubTimeline(task: Pick<ClubRewardTask, "stage" | "events" | "updated_at">) {
  const order: ClubStage[] = ["pending", "preparing", "with_captain", "fulfilled"];
  const labels: Record<string, string> = { pending: "طلبتها بنقاطها", preparing: "جهّزتها الإدارة", with_captain: "صارت معك للتوصيل", fulfilled: "استلمتها المسوّقة" };
  const at: Record<string, string> = {};
  for (const e of task.events || []) if (e && typeof e.at === "string") at[e.stage] = e.at;
  const reached = task.stage === "rejected" ? -1 : order.indexOf(task.stage);
  if (reached >= 0 && !at[task.stage] && task.updated_at) at[task.stage] = task.updated_at;
  return order.map((stage, i) => ({ stage, label: labels[stage], at: at[stage] || "", done: reached >= i, current: reached === i }));
}

/** What happened to it, newest first: only what did, each with its time. */
export function clubStory(task: Pick<ClubRewardTask, "stage" | "events" | "updated_at">): { title: string; at: string }[] {
  const steps = clubTimeline(task).filter((s) => s.done || (task.stage === "rejected" && s.at)).reverse().map((s) => ({ title: s.current && s.stage === "preparing" ? "بدأت الإدارة تجهيزها" : s.label, at: s.at }));
  return task.stage === "rejected" ? [{ title: "ألغتها الإدارة", at: task.updated_at }, ...steps] : steps;
}

export type ClubRefusal = { kind: "reassigned" | "stale" | "eligibility" | "state" | "stock" | "cancelled" | "network" | "access" | "other";
  title: string; detail: string; retry: "resend" | "review" | "refresh" | null };
/** A refused or unanswered delivery, in the captain's words. The server's messages are written for the console; the
 *  kind decides what «retry» means: resend the same confirmation (safe: the server never records it twice), review the
 *  changed task and confirm again, or only refresh. */
export function clubRefusal(message: string, network = false): ClubRefusal {
  const m = message || "";
  if (network || /تعذّر الاتصال|network|fetch|timeout|connection/i.test(m))
    return { kind: "network", title: "لم يصل ردّ الخادم", detail: "لم نتأكد بعد من تسجيل التسليم. أعد المحاولة؛ لن تُسجَّل الهدية مرتين.", retry: "resend" };
  if (/ليس معك/.test(m))
    return { kind: "reassigned", title: "أُسندت الهدية إلى كابتن آخر", detail: "لم يُسجَّل أي تسليم باسمك. لا تسلّم الهدية، وراجع الإدارة إن كانت معك.", retry: "refresh" };
  if (/تغير طلب الجائزة|تغيّر طلب الجائزة/.test(m))
    return { kind: "stale", title: "تغيّرت بيانات الهدية", detail: "عدّلتها الإدارة بعد أن فتحتها، فلم يُسجَّل التسليم. حُدّثت البيانات أمامك؛ راجعها ثم أكّد من جديد.", retry: "review" };
  if (/استحقاق/.test(m))
    return { kind: "eligibility", title: "لم تعد الهدية مستحقة الآن", detail: "هذه هدية هدف حققته المسوّقة، وبعد مرتجعات طلباتها لم يعد الهدف محققاً. لا تسلّمها، وراجع الإدارة.", retry: "refresh" };
  if (/غير متاح في حالة/.test(m))
    return { kind: "state", title: "لم تعد الهدية جاهزة للتسليم", detail: "تغيّرت حالتها لدى الإدارة، فلم يُسجَّل التسليم.", retry: "refresh" };
  if (/مخزون/.test(m))
    return { kind: "stock", title: "تعذّرت مطابقة مخزون الهدية", detail: "لم يُسجَّل التسليم ولم يتغيّر مخزونك. راجع الإدارة.", retry: "refresh" };
  if (/غير مسموح|صلاحية|تسجيل الدخول/.test(m))
    return { kind: "access", title: "لا تملك صلاحية تسليم هذه الهدية", detail: m, retry: null };
  return { kind: "other", title: "تعذّر تسجيل التسليم", detail: m || "حاول مرة أخرى بعد قليل.", retry: "resend" };
}
/** The server answers a delivery with the task as it now stands: only `fulfilled` is a delivery. */
export function deliveryOutcome(result: Pick<ClubRewardTask, "stage"> | null | undefined): "delivered" | ClubRefusal {
  if (result?.stage === "fulfilled") return "delivered";
  if (result?.stage === "rejected")
    return { kind: "cancelled", title: "ألغت الإدارة هذه الهدية", detail: "لم يُسجَّل تسليم. لا تسلّم الهدية، وأعدها إلى الإدارة إن كانت معك.", retry: "refresh" };
  return clubRefusal("الإجراء غير متاح في حالة الجائزة الحالية");
}
/** The fields a captain can see change while he confirms, named for the stale refusal («تغيّر: عنوان التسليم»). */
export const clubFieldNames: Record<string, string> = {
  reward_name: "اسم الهدية", recipient_name: "اسم المستلمة", phone: "رقم المستلمة", address: "عنوان التسليم", delivery_method: "طريقة الاستلام",
  province: "المحافظة", area: "المنطقة", recipient_note: "ملاحظة طلب الاستلام", delivery_fee: "أجرة التوصيل", currency: "العملة",
};
export function clubChanges(before: Partial<ClubRewardTask>, after: Partial<ClubRewardTask>) {
  return Object.keys(clubFieldNames).filter((k) => String(before[k as keyof ClubRewardTask] ?? "") !== String(after[k as keyof ClubRewardTask] ?? ""));
}
/** Each changed field with what it is now, so he reads the change where he is told of it. */
export function clubChanged(now: Partial<ClubRewardTask>, fields: string[], currency: string) {
  return fields.filter((k) => clubFieldNames[k]).map((k) => {
    const value = now[k as keyof ClubRewardTask];
    const text = k === "delivery_fee" ? money(value, now.currency || currency) : String(value ?? "").trim();
    return `${clubFieldNames[k]}: ${!text ? "أُزيلت" : k === "phone" ? "\u2068" + text + "\u2069" : text}`;
  });
}
