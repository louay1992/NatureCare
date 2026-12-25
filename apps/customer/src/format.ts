// Money and counts in the customer's words. Syrian pounds, whole liras, Arabic digits as the other apps write them.
// A no-break space before «ل.س», so the currency never wraps onto a line of its own.
export const money = (n: number) => Number(n).toLocaleString("ar-SY", { maximumFractionDigits: 0 }) + "\u00a0ل.س";

/** Arabic plural by count: «منتج واحد», «منتجان», «3 منتجات», «11 منتجاً». */
export function plural(n: number, one: string, two: string, few: string, many: string) {
  const figure = n.toLocaleString("ar-SY");
  if (n === 1) return one;
  if (n === 2) return two;
  const rest = n % 100;
  return rest >= 3 && rest <= 10 ? `${figure} ${few}` : `${figure} ${many}`;
}

export const piecesText = (n: number) => plural(n, "قطعة واحدة", "قطعتان", "قطع", "قطعة");
export const productsText = (n: number) => plural(n, "منتج واحد", "منتجان", "منتجات", "منتجاً");
/** The same count after a verb: «أزلنا منتجين». */
export const productsTaken = (n: number) => plural(n, "منتجاً", "منتجين", "منتجات", "منتجاً");

/** «معرض سارة», also when she already wrote the word in her store's name. */
export const storeTitle = (name: string) => (/^(ال)?(معرض|متجر)(\s|$)/.test(name.trim()) ? name.trim() : `معرض ${name.trim()}`);

/** The store's digits, and its percent sign («خصم 10%» → «خصم ١٠٪»). A number that is part of a Latin word keeps its own («SPF50+», «Q10», «B 12»), and its plus sign
 *  stays after it on a right-to-left line. */
export const arDigits = (text: string) => text.replace(/([A-Za-z]+[0-9]+|\b[A-Z]{1,4} [0-9]+)(\+*)|([0-9]+(?=[A-Za-z]))|[0-9]/g, (all, latin?: string, plus?: string, before?: string) =>
  latin ? latin + (plus ? `${plus}\u200e` : "") : before ? before : "٠١٢٣٤٥٦٧٨٩"[Number(all)]).replace(/%/g, "٪");

// Dates and hours as she lives them: in Damascus (Asia/Damascus), whatever the device's own zone, in the store's digits.
const DAMASCUS = "Asia/Damascus";
const dayKey = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: DAMASCUS });

/** «٥:٠٠ م» */
export const damascusTime = (iso: string) => new Date(iso).toLocaleTimeString("ar-SY", { timeZone: DAMASCUS, hour: "numeric", minute: "2-digit" });

/** When something was kept: «الساعة ٥:٠٠ م» today, and its day as well before that. */
export function savedAt(iso: string, now: Date = new Date()) {
  const at = new Date(iso), time = `الساعة ${damascusTime(iso)}`;
  return dayKey(at) === dayKey(now) ? time : `${damascusDate(iso, now)} ${time}`;
}

/** «الأربعاء، ٢٣ كانون الأول», led by «اليوم» or «غداً» when it is one of those (counted in Damascus). */
export function damascusDay(iso: string, now: Date = new Date()) {
  const at = new Date(iso);
  const words = at.toLocaleDateString("ar-SY", { timeZone: DAMASCUS, weekday: "long", day: "numeric", month: "long" });
  const today = dayKey(now), tomorrow = dayKey(new Date(now.getTime() + 86400000)), yesterday = dayKey(new Date(now.getTime() - 86400000));
  const day = dayKey(at);
  return day === today ? `اليوم، ${words}` : day === tomorrow ? `غداً، ${words}` : day === yesterday ? `أمس، ${words}` : words;
}

/** «٢٣ كانون الأول ٢٠٢٦»: a list's date, the year only when it is not this year. */
export function damascusDate(iso: string, now: Date = new Date()) {
  const at = new Date(iso);
  const sameYear = dayKey(at).slice(0, 4) === dayKey(now).slice(0, 4);
  return at.toLocaleDateString("ar-SY", { timeZone: DAMASCUS, day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }) });
}

/** «الأربعاء، ٢٣ كانون الأول، الساعة ٥:٠٠ م» for a step of an order (words, never «·», beside Arabic digits). */
export const damascusMoment = (iso: string, now: Date = new Date()) => `${damascusDay(iso, now)}، الساعة ${damascusTime(iso)}`;
