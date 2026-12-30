// What this phone lets the app do: whether its notices arrive, and the permissions it was asked for (design approved 29 December 2026: the answer
// first, then each link of the chain with the one thing that mends it). Pure: PhonePages.tsx draws it.
import { ago } from "./stand.ts";

export interface PhoneNotices { permission: string; /** The phone may still show its question. */ canAsk?: boolean; bound: boolean; configured: boolean; preview: boolean; lastReceivedAt: number }
type Tone = "good" | "warn" | "bad" | "plain";

const ASKED = ["granted", "denied", "undetermined"];
/** Neither the browser nor the preview package has notices of its own: there is no chain to check. */
const elsewhere = (d: PhoneNotices) => d.preview || !ASKED.includes(d.permission);

export type ReachFix = { does: "allow" | "bind" | "retry"; label: string };
export interface ReachStep { key: "permission" | "service" | "bound" | "server" | "last"; title: string; note: string; ok: boolean; fix?: ReachFix }
export function reachSteps(d: PhoneNotices, online: boolean): ReachStep[] {
  if (elsewhere(d)) return [];
  const on = d.permission === "granted";
  return [
    { key: "permission", title: "إذن الهاتف", ok: on, note: on ? "مسموح" : d.permission === "denied" ? "مرفوض من إعدادات الهاتف" : "لم يُطلب بعد", ...(on ? null : { fix: { does: "allow" as const, label: "فعّلها" } }) },
    ...(d.configured ? [] : [{ key: "service" as const, title: "خدمة الإشعارات", note: "غير مضمّنة في هذه النسخة", ok: false }]),
    { key: "bound", title: "ربط الهاتف بحسابك", ok: d.bound, note: d.bound ? "هذا الهاتف وهذا الحساب" : "غير مربوط", ...(d.bound || !on || !d.configured ? null : { fix: { does: "bind" as const, label: "اربطه" } }) },
    { key: "server", title: "الاتصال بالخادم", ok: online, note: online ? "يعمل" : "مقطوع الآن", ...(online ? null : { fix: { does: "retry" as const, label: "أعد الاتصال" } }) },
    { key: "last", title: "آخر إشعار وصل", ok: !!d.lastReceivedAt, note: d.lastReceivedAt ? ago(d.lastReceivedAt) : "لم يصل شيء بعد" },
  ];
}

export function reachSays(steps: ReachStep[], d: PhoneNotices): { tone: Tone; icon: string; title: string; text: string } {
  if (!steps.length) return d.preview
    ? { tone: "plain", icon: "info", title: "هذه نسخة معاينة", text: "الإشعارات تصل إلى التطبيق المنشور وحده، وهذه حزمة مستقلة عنه." }
    : { tone: "plain", icon: "info", title: "الإشعارات تصل إلى هاتف أندرويد", text: "افتح تطبيق الكابتن على هاتفك لتصلك الطلبات وهو مغلق." };
  const bad = steps.find((x) => !x.ok);
  if (!bad) return { tone: "good", icon: "checkc", title: "الإشعارات تصل إلى هذا الهاتف", text: "لمسها يفتح الطلب أو العملية نفسها." };
  // Nothing is broken: he has only not received one here yet.
  if (bad.key === "last") return { tone: "warn", icon: "bell", title: "لم يصل أي إشعار بعد، جرّب واحداً", text: "أرسل إشعاراً تجريبياً، فيظهر أعلى الشاشة خلال ثوانٍ." };
  return { tone: "bad", icon: "unavailable", title: bad.key === "server" ? "لا يصلك شيء حتى يعود الاتصال" : "لا تصلك الطلبات والتطبيق مغلق", text: bad.key === "service" ? "ثبّت النسخة المنشورة من التطبيق." : "أصلح ما هو معلّم في الأسفل." };
}

/** One permission in a word. Null when the phone does not tell. */
export const allowed = (state: string | null | undefined): { word: string; icon: string; tone: "good" | "bad" | "plain" } | null =>
  state === "granted" ? { word: "مسموح", icon: "check", tone: "good" } : state === "denied" ? { word: "مرفوض", icon: "unavailable", tone: "bad" } : state === "undetermined" ? { word: "لم يُطلب بعد", icon: "clock", tone: "plain" } : null;
/** The app may still put the phone's own question. After a refusal only the phone's settings can allow it. */
export const askable = (d: Pick<PhoneNotices, "permission" | "canAsk">) => d.permission !== "granted" && (d.permission === "undetermined" ? d.canAsk !== false : d.canAsk === true);
/** The app puts the question itself, once on a phone: `busy` is anything that stands before him, or his work. */
export const asksHim = (d: PhoneNotices & { asked: boolean; busy: boolean }) => !elsewhere(d) && d.configured && !d.asked && !d.busy && askable(d);
