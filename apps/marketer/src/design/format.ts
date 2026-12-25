// Deterministic number, money and phone formatting. Latin digits everywhere: they are what the keyboard
// types, what the server stores and what customers read out on the phone, and Hermes' Intl for ar-SY is not
// stable between devices. Input accepts Arabic-Indic and Persian digits.
const grouped = (n: number, max: number) => {
  const fixed = Math.abs(n).toFixed(max).replace(/\.?0+$/, "");
  const [whole, frac] = fixed.split(".");
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? "." + frac : "")
  );
};
export function formatMoney(n: number) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  // In an Arabic line a bare "-" is a neutral character and lands after the digits ("2,500-"). The signed
  // number is kept as one left-to-right run so the minus stays in front of it.
  return (v < 0 ? isolateLtr("-" + grouped(v, 2)) : grouped(v, 2)) + " ل.س";
}
/** An amount in a sentence that may wrap: the currency never parts from it («32,000» on one line, «ل.س» on the next). */
export const keepTogether = (text: string) => text.replace(/ /g, "\u00A0");
// The amount alone, for layouts that draw the currency in a smaller, lighter style next to it.
export function formatAmount(n: number) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return v < 0 ? isolateLtr("-" + grouped(v, 2)) : grouped(v, 2);
}
export function formatQty(n: number) {
  return grouped(Number(n), 3);
}
// 0912345678 -> 0912 345 678
export function formatPhone(local: string) {
  const d = local.replace(/\D/g, "");
  return /^09\d{8}$/.test(d)
    ? d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7)
    : local;
}
const pad = (n: number) => String(n).padStart(2, "0");
// Every visible date and time reads in Damascus time (as the notification centre, the order review and the calendar
// do), whatever the device's own time zone: a phone set elsewhere, a trip, a computer's browser.
const damascus = (() => {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  } catch { return null; }
})();
function clock(d: Date) {
  if (damascus) {
    const p: Record<string, string> = {};
    for (const part of damascus.formatToParts(d)) p[part.type] = part.value;
    if (p.year && p.month && p.day && p.hour && p.minute) return { y: p.year, m: p.month, d: p.day, h: p.hour === "24" ? "00" : p.hour, min: p.minute };
  }
  return { y: String(d.getFullYear()), m: pad(d.getMonth() + 1), d: pad(d.getDate()), h: pad(d.getHours()), min: pad(d.getMinutes()) };
}
export function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const c = clock(d);
  return `${c.y}/${c.m}/${c.d} · ${c.h}:${c.min}`;
}
// The day alone, for one-line rows that already carry a reference (the full time is in the details).
export function formatDay(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const c = clock(d);
  return `${c.y}/${c.m}/${c.d}`;
}
/** Arabic count of points with Latin digits: «نقطة واحدة»، «نقطتان»، «3 نقاط»، «11 نقطة»، «1,200 نقطة». */
export function pointsCount(n: number) {
  const v = Math.abs(Math.round(Number(n) || 0));
  if (v === 1) return "نقطة واحدة";
  if (v === 2) return "نقطتان";
  return `${formatQty(v)} ${pointsUnit(v)}`;
}
/** The unit alone, for layouts that draw the figure separately (a counter): «نقاط» for 3–10, otherwise «نقطة». */
export function pointsUnit(n: number) {
  const v = Math.abs(Math.round(Number(n) || 0));
  return v >= 3 && v <= 10 ? "نقاط" : "نقطة";
}
/** Glues every figure to its unit with a no-break space («15,000 ل.س», «90 نقطة», «3 قطع»), so a line can never end on
 * a bare number and start the next one with its unit. For display; spoken labels keep plain spaces. */
export function keepUnit(text: string) {
  return text.replace(/([0-9٠-٩%]) (ل\.س|نقطة|نقاط|قطع|قطعة|يوماً|أيام|يومين|طلب)/g, "$1\u00A0$2");
}
/** «اسم المنتج × 2»: the quantity stays with its sign and the name's last word, never alone on the next line. */
export function keepTimes(text: string) {
  return text.replace(/ × ([0-9٠-٩]+)/g, "\u00A0×\u00A0$1");
}
/** One group that never breaks inside (a phone number «0933 111 333», a code). */
export function unbroken(text: string) {
  return text.replace(/ /g, "\u00A0");
}
/** A signed figure isolated left to right (U+2066…U+2069) inside an RTL line, unit after it: «+36,000 ل.س». */
export function signedMoney(n: number) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return `\u2066${v < 0 ? "-" : "+"}${formatAmount(Math.abs(v))}\u2069\u00A0ل.س`;
}
// Keeps a number group in left-to-right order when it sits inside an Arabic sentence (phones, codes, signed amounts).
export function isolateLtr(s: string) { return "\u202A" + s + "\u202C"; }
