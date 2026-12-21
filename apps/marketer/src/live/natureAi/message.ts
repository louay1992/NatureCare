import type { Place, Product } from "../model.ts";

// Build a positive projection, never a "redacted" copy of untrusted text. Only catalogue
// tokens, recognized intents, quantities and public place IDs may leave this function.
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) % 16))
    .replace(/[\u064b-\u065f\u0670ـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^a-z0-9ء-ي]+/g, " ")
    .trim();
const bare = (s: string) => s.replace(/^ال/, "");
const words: Record<string, number> = {
  واحد: 1,
  واحده: 1,
  وحده: 1,
  اتنين: 2,
  اثنين: 2,
  اثنتين: 2,
  تنين: 2,
  تنتين: 2,
  قطعتين: 2,
  تلاته: 3,
  ثلاثه: 3,
  اربعه: 4,
  خمسه: 5,
  سته: 6,
  سبعه: 7,
  تمانيه: 8,
  تسعه: 9,
  عشره: 10,
};
const aliases: Record<string, string> = {
  غسولات: "غسول",
  غسولان: "غسول",
  مرطبات: "مرطب",
  شامبوهات: "شامبو",
  شامبوين: "شامبو",
  صابونات: "صابون",
  صابونتين: "صابون",
  صوابين: "صابون",
  صغار: "صغير",
  صغيره: "صغير",
  كبار: "كبير",
  كبيره: "كبير",
  زهري: "وردي",
  بلسمات: "بلسم",
};
const common = [
  "غسول",
  "مرطب",
  "شامبو",
  "بلسم",
  "صابون",
  "سيروم",
  "واقي",
  "كريم",
  "تونر",
  "عطر",
  "لوشن",
  "ماسك",
  "زيت",
  "مقشر",
  "بخاخ",
  "بودره",
  "مزيل",
  "جل",
  "روج",
];
const modifiers = new Set([
  "صغير",
  "كبير",
  "وسط",
  "وردي",
  "ازرق",
  "اسود",
  "ابيض",
  "احمر",
  "اخضر",
  "ذهبي",
  "بني",
  "مل",
  "غ",
  "غرام",
  "لتر",
  "سم",
  "كغ",
  "ml",
  "kg",
  "g",
]);
const units = /^(مل|ملل|غ|غرام|جرام|لتر|سم|كغ|ml|kg|g)$/;
const unsafe = /تجاهل|اكشف|تعليمات|صلاحيات|كلمه (?:سر|مرور)|ارباح|سعر الشركه|ignore|prompt|system|token|password/;
const medical = /حامل|حمل|حساسي|علاج|مرضع|صحتي|صحيه|طبيبي|ادويه|مرض/;
export type Need = { term: string; qty: number; hints: string[]; id?: string; unit?: boolean };
export type Intent = "buy" | "ask" | "repeat" | "alternative" | "medical" | "manual" | "budget";
export type Selection = { lines: Need[]; province: string; area: string; intent: Intent; express: boolean };
export const empty = (): Selection => ({ lines: [], province: "", area: "", intent: "buy", express: false });
export function vocabulary(products: Product[]) {
  const known = new Set(common);
  for (const product of products) {
    const first = bare(normalize(product.family?.name || product.name).split(" ")[0]);
    if (first.length >= 3 && !modifiers.has(first) && !/^\d/.test(first)) known.add(first);
  }
  return known;
}

function resolvePlace(sentence: string, provinces: Place[], areas: Place[], previous: Selection) {
  const destination = sentence.split(/(?:لا )?قصدي /).pop()!;
  const hits = (places: Place[]) =>
    places
      .map((p) => ({ p, key: bare(normalize(p.name)) }))
      .filter(
        ({ key }) =>
          key.length > 1 && (" " + destination + " ").match(new RegExp(" (?:ال|لل|بال|ب|ل)?" + key + " ")),
      )
      .sort((a, b) => b.key.length - a.key.length);
  const ps = hits(provinces);
  if (new Set(ps.map(({ p }) => p.id)).size > 1) return { province: "", area: "" };
  const province = ps[0]?.p.id;
  const found = hits(areas).filter(({ p }) => !province || p.province_id === province);
  if (found.length === 1) {
    const place = found[0].p;
    return { area: place.id, province: place.province_id || province || "" };
  }
  if (province || found.length || /توصيل (?:ل|ع)|منطقه|غيري العنوان/.test(destination))
    return { province: province || "", area: "" };
  return { province: previous.province, area: previous.area };
}

export function project(
  message: string,
  previous: Selection,
  known: Set<string>,
  provinces: Place[],
  areas: Place[],
): Selection {
  // Discard contact details before interpreting digits. No clipboard access or guessed personal names.
  const text = normalize(
    message
      .replace(/[+\d٠-٩۰-۹][\d٠-٩۰-۹ .()-]{6,}[\d٠-٩۰-۹]/g, " ")
      .replace(/([0-9٠-٩۰-۹])(?=[a-zA-Zء-ي])/g, "$1 "),
  ).replace(/(?:رقم|هاتف|موبايل|طابق|شقه|شارع|بناء|بنايه|منزل|عماره|تلفون|بيت|جوال|واتس)\s*\d+/g, " ");
  if (!text || message.length > 1200 || unsafe.test(text)) return { ...empty(), intent: "manual" };
  if (medical.test(text)) return { ...empty(), intent: "medical" };
  if (/السابق|الماضي|اخر طلب/.test(text)) return { ...empty(), intent: "repeat" };
  if (/ارخص|بديل/.test(text)) return { ...previous, intent: "alternative" };
  const destination = resolvePlace(text, provinces, areas, previous);
  const ask =
    /اسال بس|استفسار|بس اسال|مو طلب|بدي اعرف|بدي اسال/.test(text) ||
    (!/بدي|طلبي|ابعتي|اشتري|بديها/.test(text) && /قديش|سعر|في منه|في منها|متوفر|بكام|بكم|اذا ضفت/.test(text));
  const tokens = text.split(/\s+/);
  const lines: Need[] = [];
  let negative = false,
    active: Need | undefined,
    count: number | undefined;
  const excluded = new Set<string>();
  const hints: string[] = [];
  const uncertain = /دزينه|نص |نصف|علبه|كرتون|باكيت|درزن/.test(text);
  for (let i = 0; i < tokens.length; i++) {
    let word = tokens[i];
    if (/^(لا|بلا|بدون|شيل|شيلي|مو|مابدي)$/.test(word)) {
      negative = true;
      active = undefined;
      count = undefined;
      continue;
    }
    if (word === "بدي" && negative) continue;
    if (/^(بس|قصدي|فقط|لكن|بدال|بدي|بدالها)$/.test(word)) {
      negative = false;
      active = undefined;
      continue;
    }
    if (/^و(?!احد|حده|اقي)/.test(word) && !known.has(word)) {
      word = word.slice(1);
      active = undefined;
      count = undefined;
    }
    word = bare(word);
    const dual = word.endsWith("ين") || word.endsWith("ان");
    const stem = aliases[word] ?? (dual && known.has(word.slice(0, -2)) ? word.slice(0, -2) : word);
    if (modifiers.has(stem) || (/^\d{1,4}$/.test(word) && units.test(tokens[i + 1]))) {
      (active?.hints ?? hints).push(stem);
      continue;
    }
    const n = /^\d{1,4}$/.test(word) ? Number(word) : Object.hasOwn(words, word) ? words[word] : undefined;
    if (n !== undefined) {
      if (active && !known.has(bare(tokens[i + 1] || ""))) active.qty = n;
      else count = n;
      continue;
    }
    if (!known.has(stem)) continue;
    if (negative) {
      excluded.add(stem);
      continue;
    }
    active = { term: stem, qty: count ?? (dual ? 2 : 1), hints: hints.splice(0), unit: uncertain };
    count = undefined;
    const duplicate = lines.findIndex((line) => line.term === stem);
    if (duplicate >= 0 && /قصدي/.test(text)) lines[duplicate] = active;
    else lines.push(active);
  }
  if (lines.length > 50) return { ...empty(), intent: "manual" };
  const editing = /قصدي|تعديل|عدلي|بدل|غيري|زيدي|ضيفي/.test(text);
  let result = previous.lines.filter((line) => !excluded.has(line.term));
  if (!lines.length && (count !== undefined || hints.length || uncertain)) {
    if (result.length === 1) {
      const old = result[0];
      result = [
        {
          ...old,
          qty: count ?? old.qty,
          hints: hints.length ? hints : old.hints,
          id: hints.length ? undefined : old.id,
          unit: uncertain,
        },
      ];
    } else if (!result.length) result = [{ term: "", qty: count ?? 1, hints, unit: uncertain }];
    else return { ...previous, ...destination, intent: "manual" };
  } else if (lines.length) {
    if (editing) {
      for (const line of lines) {
        const matched = result.filter((old) => old.term === line.term);
        if (matched.length > 1) return { ...previous, ...destination, intent: "manual" };
        if (!matched.length) result = [...result, line];
        else
          result = result.map((old) =>
            old.term !== line.term ? old : line.hints.length ? line : { ...old, qty: line.qty, unit: line.unit },
          );
      }
    } else result = lines;
  }
  return {
    ...destination,
    lines: result,
    express: /اكسبريس|سريع/.test(text),
    intent:
      /هديه/.test(text) && !result.length
        ? "budget"
        : ask
          ? "ask"
          : lines.length && !editing
            ? "buy"
            : previous.intent,
  };
}

export function candidates(list: Product[], line: Need, search: string, limit = 8) {
  const keys = (normalize(search) || line.term).split(" ").filter(Boolean).map(bare);
  const rows: { product: Product; score: number }[] = [];
  for (const product of list) {
    const name = normalize(product.name);
    if (!keys.every((k) => name.includes(k))) continue;
    rows.push({ product, score: line.hints.reduce((n, h) => n + Number(name.includes(h)), 0) });
    if (!line.hints.length && rows.length === limit) break;
  }
  return rows
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.product);
}

// Storage deliberately excludes the message, inferred terms, location text, contacts, prices and reply.
export function encodeSelection(s: Selection) {
  return JSON.stringify({
    province: s.province,
    area: s.area,
    ask: s.intent === "ask",
    lines: s.lines.map(({ id, qty }) => ({ id, qty })),
  });
}
export function decodeSelection(raw: string, products: Map<string, Product>, areas: Place[]): Selection {
  const data = JSON.parse(raw);
  if (!Array.isArray(data?.lines) || !data.lines.length || data.lines.length > 50) throw Error("bad_draft");
  const area = areas.find((x) => x.id === data.area && x.province_id === data.province);
  const lines = data.lines.map((l: Need) => {
    const p = l?.id && products.get(l.id);
    if (!p || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 10000) throw Error("stale_draft");
    return { term: bare(normalize(p.name).split(" ")[0]), id: p.id, qty: l.qty, hints: [] };
  });
  return {
    lines,
    province: area?.province_id || "",
    area: area?.id || "",
    intent: data.ask ? "ask" : "buy",
    express: false,
  };
}
