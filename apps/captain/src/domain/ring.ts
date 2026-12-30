// The ring of a fast order inside the open app (owner, 29 December 2026): what its card offers, and whether this phone will ring. The words of
// the offer itself come from the phone (RingWords.kt), so the card here, the notice and the page over the lock never say different things.
import { countAr } from "./arabic.ts";

export type RingStage = "next" | "rings" | "waits" | "sends" | "failed" | "offline" | "unknown" | "taken" | "left" | "over" | "gone" | "held" | "refused";
export type RingAnswer = "accept" | "decline";
export interface RingWords { title: string; text: string }
export interface RingState {
  key: string; order: string; trial: boolean; area: string; number: string;
  stage: RingStage;
  /** The answer that waits for his yes or no, and the one that is on its way. */
  ask: RingAnswer | null; answer: RingAnswer | null;
  /** The server is asked how an unknown answer ended. */
  checks?: boolean;
  /** The time that is left to answer, and all of it, in ms. */
  left: number; span: number;
  /** Without the amounts, and with them. */
  plain: RingWords; full: RingWords;
}
/** What the phone tells: an offer, a trial that waits until he locks the phone, or nothing. */
export type RingNews = RingState | { soon: true } | null;

const answerable = (r: RingState) => r.stage === "rings" || r.stage === "waits" || r.stage === "failed" || r.stage === "offline";
export const ringing = (r: RingState) => r.stage === "rings";
export const ended = (r: RingState) => ["taken", "left", "over", "gone", "held", "refused"].includes(r.stage);
/** He may make the card small: the offer goes on without it. */
export const shrinks = (r: RingState) => answerable(r) && !r.ask;
export const timed = (r: RingState) => answerable(r) || r.stage === "sends";
export const words = (r: RingState, hide: boolean) => (hide ? r.plain : r.full);

/** What stands in the place of the buttons meanwhile. */
export const onItsWay = (r: RingState) =>
  r.stage === "sends" ? (r.answer === "decline" ? "يصل اعتذارك" : "يصل قبولك") : r.stage === "unknown" && r.checks ? "نتحقق الآن" : undefined;

/** `ask` puts the question, `keep` takes it back, `check` asks how an answer ended, `open` shows the order and `later` puts the card away. */
export type RingAct = "accept" | "decline" | "ask" | "keep" | "check" | "open" | "later";
export interface RingAction { does: RingAct; label: string; main?: boolean }
export function cardActions(r: RingState): RingAction[] {
  if (answerable(r)) {
    if (r.ask === "decline") return [{ does: "decline", label: "نعم، أعتذر" }, { does: "keep", label: "رجوع", main: true }];
    if (r.ask === "accept") return [{ does: "accept", label: "نعم، أقبله", main: true }, { does: "keep", label: "رجوع" }];
    return [{ does: "accept", label: "أقبل الطلب", main: true }, { does: "ask", label: "أعتذر عنه" }];
  }
  if (r.stage === "unknown") return r.checks ? [] : [{ does: "check", label: "تحقّق من النتيجة", main: true }];
  if (r.stage === "taken" && !r.trial) return [{ does: "open", label: "افتح الطلب", main: true }, { does: "later", label: "لاحقاً" }];
  return [];
}

/** Minutes and seconds; a second that has begun is counted. */
export function timeLeft(ms: number) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
export type RingTone = "calm" | "soon" | "late";
export const lineTone = (ms: number): RingTone => (ms <= 45_000 ? "late" : ms <= 102_000 ? "soon" : "calm");

const MINUTES = { one: "دقيقة", two: "دقيقتان", few: "دقائق", many: "دقيقة" }, SECONDS = { one: "ثانية واحدة", two: "ثانيتان", few: "ثوانٍ", many: "ثانية" };
/** The time that is left, read aloud. */
export function spoken(ms: number) {
  const s = Math.ceil(Math.max(0, ms) / 1000), parts = [];
  if (s >= 60) parts.push(countAr(Math.floor(s / 60), MINUTES));
  if (s % 60) parts.push(countAr(s % 60, SECONDS));
  return parts.join(" و") || "أقل من ثانية";
}

/** The server stops the ring on a phone he left for another one: a week behind it. So the app says at its start, and once a day when he
 *  comes back to it, that he uses this one. Until the server has [heard] it, this phone does not ring: it is said again after ten minutes. */
export const saysAgain = (said: number, now: number, heard = true) => Math.abs(now - said) >= (heard ? 24 * 3_600_000 : 600_000);

/** What the phone says of itself (RingBridge.ready). */
export interface RingReady {
  notices: "on" | "off" | "channel" | "unbound";
  /** The whole page may stand over the lock. */
  page: boolean;
  /** The battery does not hold the closed app back. */
  free: boolean;
  /** Of the alarms, which the ring uses: 0 to 1. */
  volume: number;
  /** The phone is in total silence now. */
  hush: boolean;
  /** Its maker stops closed apps, and it does not tell whether it stops this one. */
  start: boolean;
}
export type RingFix = "notices" | "page" | "free" | "volume" | "start";
export interface RingRow {
  key: RingFix | "hush";
  title: string; detail: string;
  /** `stop`: the phone will not ring. `look`: only he can see whether it is right. */
  state: "ok" | "warn" | "stop" | "look";
  /** The button, and what he reads before the phone's own page opens (none: it is mended here). */
  fix?: { label: string; title?: string; text?: string };
}
const LOW = 0.34;

export function ringRows(r: RingReady): RingRow[] {
  const rows: RingRow[] = [
    { key: "notices", title: "الإشعارات", ...{
      on: { detail: "مسموحة", state: "ok" as const },
      off: { detail: "متوقفة، فلا يصل الرنين", state: "stop" as const, fix: { label: "فعّلها" } },
      channel: { detail: "رنين الطلب السريع متوقف من إعدادات الهاتف", state: "stop" as const, fix: { label: "فعّله", title: "فعّل رنين الطلب السريع",
        text: "يفتح الهاتف صفحة إشعار «رنين الطلب السريع». شغّله مرة واحدة، ثم ارجع إلى هنا." } },
      unbound: { detail: "هذا الهاتف غير مربوط بحسابك، فلا يصل الرنين", state: "stop" as const, fix: { label: "اربطه" } },
    }[r.notices] },
    r.page ? { key: "page", title: "الظهور فوق شاشة القفل", detail: "صفحة كاملة تضيء الشاشة", state: "ok" }
      : { key: "page", title: "الظهور فوق شاشة القفل", detail: "يظهر بطاقة صغيرة فقط", state: "warn", fix: { label: "أصلحه", title: "الظهور فوق شاشة القفل",
        text: "يفتح الهاتف هذه الصفحة، وتشغّلها مرة واحدة. من دونها يرن الهاتف، ويظهر الطلب بطاقة صغيرة لا صفحة كاملة." } },
    r.free ? { key: "free", title: "العمل والتطبيق مغلق", detail: "دون قيود من البطارية", state: "ok" }
      : { key: "free", title: "العمل والتطبيق مغلق", detail: "قد يؤخر الهاتف وصوله", state: "warn", fix: { label: "أصلحه", title: "العمل والتطبيق مغلق",
        text: "اسمح لتطبيق الكابتن بالعمل دون قيود من البطارية. من دون ذلك قد يؤخر الهاتف وصول الطلب." } },
  ];
  if (r.volume < LOW) rows.push({ key: "volume", title: "صوت المنبّه", detail: r.volume ? "منخفض، وقد لا تنتبه للرنين" : "مكتوم، فلا تسمع الرنين", state: "warn", fix: { label: "ارفعه" } });
  if (r.hush) rows.push({ key: "hush", title: "الصمت التام", detail: "الهاتف في صمت تام الآن، فلا يُسمع الرنين. أوقفه من زر «عدم الإزعاج»", state: "warn" });
  if (r.start) rows.push({ key: "start", title: "التشغيل التلقائي", detail: "هذا الهاتف يوقف التطبيقات المغلقة. تأكد أنه يسمح لتطبيق الكابتن", state: "look", fix: { label: "افتحه", title: "التشغيل التلقائي",
    text: "ابحث عن «كابتن NatureCare» في الصفحة التي تُفتح، واسمح له بالعمل تلقائياً. الهاتف لا يخبرنا إن كان مسموحاً، فجرّب الرنين بعدها." } });
  return rows;
}

/** The line that leads to the page of the ring, wherever he turns the fast orders on. */
export function entry(r: RingReady): { state: "ok" | "warn" | "stop"; title: string; detail: string } {
  const good = "يرن هاتفك دقيقة كاملة";
  if (r.notices !== "on") return { state: "stop", title: "هاتفك لن يرن",
    detail: { off: "الإشعارات متوقفة", channel: "رنين الطلب السريع متوقف من إعدادات الهاتف", unbound: "هذا الهاتف غير مربوط بحسابك" }[r.notices] };
  const weak = r.hush ? "لكنه في صمت تام الآن" : r.volume < LOW ? `لكن صوت المنبّه ${r.volume ? "منخفض" : "مكتوم"}`
    : !r.free ? "لكن قد يؤخر الهاتف وصوله" : !r.page ? "لكنه يظهر بطاقة صغيرة فقط" : "";
  return weak ? { state: "warn", title: good, detail: weak } : { state: "ok", title: good, detail: "حتى تقبل أو تعتذر، ولو كان مقفلاً" };
}
