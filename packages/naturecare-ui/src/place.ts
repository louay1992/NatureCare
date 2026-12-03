// Finding a delivery place among about twenty governorates and two hundred areas (owner, 3 December 2026): one search
// over every area and governorate that forgives the ways Arabic is typed (أ/إ/آ/ا, ة/ه, ى/ي, ؤ/و, ئ/ي, diacritics,
// Arabic-Indic digits and one slip in a long word), ranked so the likeliest place comes first; alphabetical order that
// ignores «ال»; and the counted Arabic words shown with the lists. Pure functions, shared by both apps' pickers.

export type PlaceProvince = { id: string; name: string };
export type PlaceArea = { id: string; name: string; province_id?: string | null };
export type AreaMatch = {
  area: PlaceArea;
  province?: PlaceProvince;
  /** The matched letters in `area.name` (UTF-16 offsets, end exclusive); null for a match that forgave a slip. */
  range: [number, number] | null;
  rank: number;
};
export type ProvinceMatch = { province: PlaceProvince; range: [number, number] };
export type PlaceSearch = { provinces: ProvinceMatch[]; areas: AreaMatch[]; total: number; provinceCount: number };
/** A suggestion is offered, never applied: the marketer taps it (owner, 3 December 2026). */
export type PlaceSuggestion = { area: string; tag: string; tone?: "gold" | "plain" };

const ALPHABET = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
const DIACRITICS = /[ً-ٰٟـۖ-ۭ]/;
const SAME: Record<string, string> = { "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ة": "ه", "ى": "ي", "ؤ": "و", "ئ": "ي", "ک": "ك", "ی": "ي" };
const digit = (ch: string) => {
  const code = ch.charCodeAt(0);
  if (code >= 0x660 && code <= 0x669) return String(code - 0x660);
  if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0);
  return null;
};

/** The comparable form of a name or a query, with the offset in the original text of each kept character. */
export function foldArabic(text: string): { folded: string; at: number[] } {
  let folded = "";
  const at: number[] = [];
  let space = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (DIACRITICS.test(ch)) continue;
    if (/\s/.test(ch)) {
      if (!space) { folded += " "; at.push(i); }
      space = true;
      continue;
    }
    space = false;
    folded += digit(ch) ?? SAME[ch] ?? ch.toLowerCase();
    at.push(i);
  }
  if (folded.endsWith(" ")) { folded = folded.slice(0, -1); at.pop(); }
  return { folded, at };
}

/** The name as it is sorted and grouped: folded, without the definite article. */
export const bareName = (name: string) => foldArabic(name).folded.replace(/^ال(?=\S)/, "");

function letterRank(ch: string) {
  if (ch === " ") return -1;
  const i = ALPHABET.indexOf(ch);
  return i < 0 ? 100 + ch.charCodeAt(0) : i;
}
/** Arabic alphabetical order that ignores «ال» (المزة files under م), the same on every engine. */
export function comparePlaceNames(a: string, b: string) {
  const x = bareName(a), y = bareName(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = letterRank(x[i]) - letterRank(y[i]);
    if (d) return d;
  }
  return x.length - y.length || (a < b ? -1 : a > b ? 1 : 0);
}
export const sortPlaces = <T extends { name: string }>(list: readonly T[]) => [...list].sort((a, b) => comparePlaceNames(a.name, b.name));

/** The letter a place is listed under: its first letter after «ال», with every alef under «أ»; a name that starts with
 * anything else (a digit, a Latin letter) under one «#», which sorts after the Arabic letters. */
export function letterOf(name: string) {
  const first = bareName(name)[0] ?? "";
  if (first === "ا") return "أ";
  return first && ALPHABET.includes(first) ? first : "#";
}
/** Letter sections for a long list (more than `min` places); a short list reads better without headers. */
export function groupByLetter<T extends { name: string }>(list: readonly T[], min = 12): { letter: string; items: T[] }[] | null {
  if (list.length <= min) return null;
  const sections: { letter: string; items: T[] }[] = [];
  for (const item of sortPlaces(list)) {
    const letter = letterOf(item.name);
    const last = sections[sections.length - 1];
    if (last?.letter === letter) last.items.push(item); else sections.push({ letter, items: [item] });
  }
  return sections;
}

/** Arabic counted nouns: 1 and 2 have their own words, 3–10 take the plural, 11 and above the singular. */
export function counted(n: number, words: { one: string; two: string; few: string; many: string }) {
  if (n === 1) return words.one;
  if (n === 2) return words.two;
  const rest = n % 100;
  return `${n} ${rest >= 3 && rest <= 10 ? words.few : words.many}`;
}
export const areaCountLabel = (n: number) => n === 0 ? "لا مناطق بعد" : counted(n, { one: "منطقة واحدة", two: "منطقتان", few: "مناطق", many: "منطقة" });
export const provinceCountLabel = (n: number) => counted(n, { one: "محافظة واحدة", two: "محافظتان", few: "محافظات", many: "محافظة" });
export function resultsLabel(count: number, provinces: number) {
  if (!count) return "لا نتائج";
  const found = counted(count, { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" });
  if (provinces < 1) return found;
  return `${found} في ${counted(provinces, { one: "محافظة واحدة", two: "محافظتين", few: "محافظات", many: "محافظة" })}`;
}

// One letter added, dropped or changed (the usual slip on a phone keyboard).
function oneEditApart(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
function nearMatch(query: string, name: string) {
  const n = query.length;
  for (let start = 0; start < name.length; start++) {
    for (const size of [n, n - 1, n + 1]) {
      if (start + size > name.length || size < 1) continue;
      if (oneEditApart(query, name.slice(start, start + size))) return true;
    }
  }
  return false;
}
function locate(query: string, name: string): { range: [number, number]; rank: number } | null {
  const { folded, at } = foldArabic(name);
  const index = folded.indexOf(query);
  if (index < 0) return null;
  const article = folded.startsWith("ال") && index === 2;
  const rank = index === 0 || article ? 0 : folded[index - 1] === " " || folded.slice(index - 3, index) === " ال" ? 1 : 2;
  return { range: [at[index], at[index + query.length - 1] + 1], rank };
}

/** Folded queries this long also find a name with one slip (the fourth rank, after every exact match). */
export const forgivingLength = 5;

/**
 * Areas (and governorates) matching what she typed. `province` scopes the search to one governorate's areas. Ranked:
 * the name starts with it (after «ال»), a word starts with it, it is inside the name, then one slip; alphabetical within
 * a rank. `limit` caps the areas returned; `total` still counts them all.
 */
export function searchPlaces(query: string, provinces: readonly PlaceProvince[], areas: readonly PlaceArea[], options: { province?: string; limit?: number } = {}): PlaceSearch {
  const q = foldArabic(query).folded;
  if (!q) return { provinces: [], areas: [], total: 0, provinceCount: 0 };
  const byId = new Map(provinces.map((p) => [p.id, p]));
  const pool = options.province ? areas.filter((a) => a.province_id === options.province) : areas;
  const found: AreaMatch[] = [];
  for (const area of pool) {
    const hit = locate(q, area.name);
    const province = area.province_id ? byId.get(area.province_id) : undefined;
    if (hit) found.push({ area, province, range: hit.range, rank: hit.rank });
    else if (q.length >= forgivingLength && nearMatch(q, foldArabic(area.name).folded)) found.push({ area, province, range: null, rank: 3 });
  }
  found.sort((x, y) => x.rank - y.rank || comparePlaceNames(x.area.name, y.area.name) || comparePlaceNames(x.province?.name ?? "", y.province?.name ?? ""));
  const provinceHits = options.province ? [] : sortPlaces(provinces).flatMap((province) => {
    const hit = locate(q, province.name);
    return hit ? [{ province, range: hit.range }] : [];
  });
  const limit = options.limit ?? 60;
  return { provinces: provinceHits, areas: found.slice(0, limit), total: found.length,
    provinceCount: new Set(found.map((m) => m.area.province_id ?? "")).size };
}

/** The suggestions that point to a known area, each area once (the first tag wins), at most `max`. */
export function placeSuggestions(list: readonly PlaceSuggestion[], areas: readonly PlaceArea[], max = 4) {
  const known = new Set(areas.map((a) => a.id));
  const seen = new Set<string>();
  return list.filter((s) => {
    if (!s.area || !known.has(s.area) || seen.has(s.area)) return false;
    seen.add(s.area);
    return true;
  }).slice(0, max);
}
