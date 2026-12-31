// The app while it is shut (its design approved 29 December 2026): why the work stopped, why a sign-in failed, what leaving the account
// clears from this phone, and when an update may ask. Pure: Stops.tsx, Login.tsx and SignOut.tsx draw it.
import { countAr, PIECES } from "./arabic.ts";

type Tone = "" | "stop" | "wait" | "off";
export type StopCard = { key: string; icon: string; tone: Tone; title: string; text: string; /** The day it turned on, when the server names it. */ when?: string; /** What the main button says. */ act: string; /** It leads to the sign-in, not to another look. */ enter?: boolean };
export type StopGate = "offline" | "unavailable" | "access" | "expired" | "checking";

const dayWords = (value?: string) => {
  const at = value ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? new Date(at).toLocaleDateString("ar-SY-u-nu-latn", { day: "numeric", month: "long", timeZone: "Asia/Damascus" }) : "";
};
const ended = (until?: string): StopCard => {
  const day = dayWords(until);
  return { key: "ended", icon: "clock", tone: "stop", title: "انتهى اشتراك الشركة", text: "توقّف العمل على التطبيق حتى تجدّده الإدارة. طلباتك وعهدتك محفوظة عندها.", when: day ? "انتهى في " + day : undefined, act: "تحقّق الآن" };
};
/** `kept`: the phone still holds his orders, only too old to show. */
export function stopOf({ stopped, gate, kept }: { stopped?: { reason?: string; valid_until?: string } | null; gate?: StopGate | null; kept?: boolean }): StopCard {
  if (stopped) {
    if (stopped.reason === "maintenance") return { key: "maintenance", icon: "hourglass", tone: "wait", title: "توقف قصير لصيانة البيانات", text: "أوقفت الإدارة العمل مؤقتاً. طلباتك وعهدتك محفوظة، ويعود العمل فور انتهائها.", act: "تحقّق الآن" };
    if (stopped.reason === "session_refresh") return { key: "session", icon: "lock", tone: "", title: "ادخل من جديد", text: "انتهت صلاحية دخولك على هذا الهاتف. طلباتك وعهدتك محفوظة عند الإدارة.", act: "ادخل بكلمة المرور", enter: true };
    if (stopped.reason === "upcoming") return { key: "upcoming", icon: "calendar", tone: "wait", title: "لم يبدأ اشتراك الشركة بعد", text: "تستطيع العمل من يوم البدء، ولا تحتاج إلى شيء الآن.", act: "تحقّق الآن" };
    return ended(stopped.valid_until);
  }
  if (gate === "expired") return ended();
  if (gate === "offline") return kept
    ? { key: "offline", icon: "clock", tone: "off", title: "4 ساعات بلا اتصال", text: "أُخفيت العناوين وبقية الأقسام حماية للزبائن. ثوانٍ من الاتصال تعيد كل شيء.", act: "أعد المحاولة" }
    : { key: "offline", icon: "unavailable", tone: "off", title: "لا يوجد اتصال بالإنترنت", text: "افتح الشبكة، وثوانٍ من الاتصال تعيد إليك جولتك.", act: "أعد المحاولة" };
  if (gate === "access") return { key: "access", icon: "user", tone: "stop", title: "حسابك غير مربوط بكابتن فعّال", text: "ربما غيّرت الإدارة حسابك. لا تستطيع العمل حتى تعيد ربطه.", act: "تحقّق الآن" };
  return { key: "unavailable", icon: "refresh", tone: "off", title: "لم تصل بياناتك", text: "وصلنا إلى الخادم، لكنه لم يرسل جولتك. لم يتغيّر فيها شيء.", act: "أعد التحميل" };
}

export type EntryProblem = "net" | "cut" | "srv" | "cred";
export const entryProblem: Record<EntryProblem, { icon: string; tone: "warn" | "bad"; title: string; text: string }> = {
  net: { icon: "replyWait", tone: "warn", title: "لا يوجد اتصال بالإنترنت", text: "لم نفحص رقمك ولا كلمة مرورك بعد. افتح الشبكة ثم أعد المحاولة." },
  cut: { icon: "replyWait", tone: "warn", title: "انقطع الاتصال قبل وصول الجواب", text: "بياناتك مكتوبة كما هي، وإعادة المحاولة آمنة." },
  srv: { icon: "hourglass", tone: "warn", title: "الخادم لا يستجيب الآن", text: "المشكلة عندنا، لا في كلمة المرور. أعد المحاولة بعد دقيقة." },
  cred: { icon: "unavailable", tone: "bad", title: "الرقم أو كلمة المرور غير صحيحة", text: "تأكد من الرقم أولاً، ثم أعد كتابة كلمة المرور." },
};
/** Only the server's own refusal of the two blames what he typed. */
export function loginProblem(error: unknown, online: boolean): EntryProblem {
  if (!online) return "net";
  const e = (error ?? {}) as { code?: string; status?: number; name?: string; message?: string };
  if (e.code === "invalid_credentials" || /invalid login credentials/i.test(e.message ?? "")) return "cred";
  if ((e.status ?? 0) >= 429) return "srv";
  if (e.status === 0 || /network|fetch|timeout|abort|connection|اتصال/i.test(`${e.name ?? ""} ${e.message ?? ""}`)) return "cut";
  if (e.status === 400 || e.status === 422) return "cred";
  return "srv";
}

const NOTES = { one: "ملاحظة لم تُحفظ", two: "ملاحظتان لم تُحفظا", few: "ملاحظات لم تُحفظ", many: "ملاحظة لم تُحفظ" };
const CHANGES = { one: "تغيير في الإعدادات لم يُحفظ", two: "تغييران في الإعدادات لم يُحفظا", few: "تغييرات في الإعدادات لم تُحفظ", many: "تغييراً في الإعدادات لم يُحفظ" };
const BAGS = { one: "كيس واحد", two: "كيسين", few: "أكياس", many: "كيساً" };
/** What this phone alone holds, and loses when he leaves. */
export function leaves({ bags, notes, settings, cart }: { bags: number; notes: number; settings: number; cart: number }) {
  const out: { icon: string; title: string; note?: string }[] = [];
  if (bags) out.push({ icon: "pack", title: "علامات تجهيز " + countAr(bags, BAGS), note: "الأكياس نفسها لا تتغيّر" });
  if (notes) out.push({ icon: "note", title: countAr(notes, NOTES) });
  if (settings) out.push({ icon: "sliders", title: countAr(settings, CHANGES) });
  if (cart) out.push({ icon: "cart", title: "سلة بيع مفتوحة، " + countAr(cart, PIECES), note: "لم يُنشأ البيع بعد" });
  out.push({ icon: "copy", title: "نسخة الطلبات للقراءة دون اتصال" }, { icon: "shield", title: "الدخول بالبصمة وربط الإشعارات" });
  return out;
}

/** The new release asks where nothing is interrupted: never in the middle of a round, over the sign-in, a stop, the lock or another window. */
export const worthAsking = ({ inRound, locked, signedIn, gate, window }: { inRound: number; locked: boolean; signedIn: boolean; gate: boolean; window: boolean }) =>
  signedIn && !inRound && !locked && !gate && !window;
