// The obsolete availability note used to be part of the printed name. It is never a source of stock.
// Match whole suffixes only. No substring search for place names, and no blind split on "/" (AHA/BHA).
const area = /^(?:دمشق|ريف دمشق|ريفها|حمص|حماة|حماه|حلب|إدلب|ادلب|(?:ال)?لاذقية|طرطوس|(?:ال)?ساحل|درعا|(?:ال)?سويداء|القنيطرة|دير(?: الزور)?|الرقة|الحسكة|الجزيرة|بانياس|مصياف|جميع المحافظات)$/u;
const status = /^(?:غير\s+)?متو(?:ا)?فّ?ر(?:ة)?(?:\s+في|\s*ب(?=[ء-ي]))?/u;

function legacyTail(raw: string, delimited: boolean) {
  const text = raw.replace(/[\u0640\u200b-\u200f\u202a-\u202e\ufeff]/g, "").trim()
    .replace(/(?:\s+فقط)?\s*[.،,!\])]*\s*C?$/u, "").trim();
  const flag = text.match(status);
  if (!flag && !delimited) return false;
  const rest = text.slice(flag?.[0].length ?? 0).replace(/^توصيل\s+/u, "").trim();
  if (!rest) return !!flag;
  if (rest === "جميع المحافظات") return true;
  // Preserve "ريف دمشق" and "دير الزور" while checking the list one word at a time.
  const words = rest.replace(/[،.,|/]+/gu, " ").replace(/\s+و\s*/gu, " ")
    .replace(/دير\s+الزور/gu, "دير").replace(/ريف\s+دمشق/gu, "ريفها")
    .trim().split(/\s+/u);
  return words.every(word => area.test(word));
}

export function cleanProductName(name: string): string {
  let start = -1;
  for (const match of name.matchAll(/[/|–—\-([]|\s+(?=(?:غير\s+)?متو(?:ا)?فّ?ر)/gu)) {
    const pos = match.index!;
    if (!pos || !name.slice(0, pos).trim()) continue;
    if (legacyTail(name.slice(pos + match[0].length), !!match[0].trim())) {
      start = pos;
      break;
    }
  }
  return start < 0 ? name : name.slice(0, start).replace(/[\s/|–—\-([]+$/u, "") || name;
}
