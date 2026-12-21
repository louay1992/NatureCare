import type { Place, Product } from "../model.ts";
import { normalize } from "./message.ts";
import { sellable } from "./followup.ts";

// Whole-word postings. A phrase like "تحت العين" must not match "تحتوي" + "العين".
const words = new Map<string, string>();
for (const row of [
  "سيروم سيرومات سيرومين serum",
  "شامبو شامبوهات",
  "كريم كريمات",
  "غسول غسولات منظفات منظف تنضيف تنظيف",
  "بشره بشرتها بشرتي",
  "صبغه صبغات صبغ",
  "شعر شعرها شعرا شعري",
  "مرطب مرطبات ترطيب يرطب",
  "واقي واقيات واقيه وقايه",
  "ستيك اصبع stick",
  "بخاخ بخاخات سبراي",
  "مجعد كيرلي تموجات تموجاته",
  "جاف جافه ناشف ناشفه",
  "هالات هاله",
  "لصقات لزقات باتشات",
  "زيت زيوت",
  "يدين ايدين ايدينها ايدي",
  "قدمين كعبين اقدام",
  "شفاه شفايف شفه",
  "اظافر اظافرها",
  "اسنان سنان",
  "تنحيف تخسيس",
  "تساقط يوقع",
  "روزماري اكليل",
  "مجموعة مجموعات طقم اطقم",
  "حبوب بثور",
  "تقشير مقشر مقشرات سكراب",
  "فاونديشن اساس",
  "فيتامين فيتامينات",
  "تونر تونرات",
  "بلسم بلسمات",
  "ماسك ماسكات",
  "مكياج ميكاب",
  "شمس شمسيه شمسي",
  "ملون ملونه",
  "صابون صابونه صابونات",
  "هيالورونيك هيالرونيك",
  "بودره باودر",
  "دهنى دهنيه دهني",
]) {
  const forms = normalize(row).split(" ");
  for (const form of forms) words.set(form, forms[0]);
}
const ignored = new Set(
  normalize(
    "انا عندي عندها عنا في من عن شو بدي بدها بده مو بس لها هالشي منتجات منتج فيكي يخص بتخص مين عندكم عندنا بدنا كل عناية طريقة بدون مع يلي اللي فيه فيها شي اسم أسماء بالاسم حسب موجود موجودة متوفرة متوفر خيار خيارات انواع هاد هاي قسم اصناف زبونة زبون زبونتي عم للزبونة اكتبلي رد اكتبيلي صياغة واتساب بين اول تاني اتنين منن منهن اكتر صورة سعر حجم شكل محل لسا معرض كتالوج عناية نوع كيف مين ايه معلومات حاجة تفاصيل شركة زبائن بدال هنن شو اسمها كمان اذا شو بيها فقط قصدك ماركة قوليلها ممكن تانية تانيه رجاء",
  ).split(" "),
);
function stem(word: string) {
  const base = word.replace(/^(?:و?بال|و?لل|وال|عال|ال)/, "");
  return words.get(base) ?? base;
}
const split = (s: string) =>
  normalize(s)
    .split(" ")
    .map(stem)
    .filter((k) => k.length > 1 && !ignored.has(k) && !/^\d+$/.test(k));
const compact = (s: string) => normalize(s).replace(/[^ء-يa-z0-9]+/g, " ");
export function catalogSearch(index: Map<string, Product>, categories: Place[]) {
  const names = new Map<string, string[]>();
  const groups = new Map(categories.map((c) => [c.id, c.name]));
  const postings = new Map<string, Map<string, number>>();
  for (const p of index.values()) {
    const key = compact(p.name);
    if (key) names.set(key, [...(names.get(key) ?? []), p.id]);
    const add = (field: string, value: number) => {
      for (const term of new Set(split(field))) {
        let rows = postings.get(term);
        if (!rows) {
          rows = new Map();
          postings.set(term, rows);
        }
        if (!rows.has(p.id)) rows.set(p.id, value);
      }
    };
    add(p.name, 10);
    add((p.tags ?? []).join(" "), 6);
    add(groups.get(p.category_id) ?? "", 3);
    add((p.summary || "") + " " + (p.description || "").slice(0, 500), 1);
  }
  const live = (id: string) => {
    const p = index.get(id);
    return !!p && sellable(p);
  };
  // Correction is for discovery only. Never infer a SKU, dose, size, price or cart line.
  const translations = new Map(
    Object.entries({
      shampoo: "شامبو",
      shampou: "شامبو",
      cream: "كريم",
      cleanser: "غسول",
      moisturizer: "مرطب",
      moisturiser: "مرطب",
      sunscreen: "واقي شمس",
      hair: "شعر",
      skin: "بشره",
      dry: "جاف",
      oily: "دهني",
      eye: "عين",
      vitamin: "فيتامين",
      toner: "تونر",
      mask: "ماسك",
      conditioner: "بلسم",
      lipstick: "روج",
      scrub: "تقشير",
      soap: "صابون",
      oil: "زيت",
    }),
  );
  function suggest(raw: string) {
    if (/بدون|بلا |غير |ما بدي|مو |[0-9«»]/.test(normalize(raw))) return;
    const tokens = split(raw).slice(0, 8);
    const fixed = tokens.map((token) => {
      if (translations.has(token)) return translations.get(token)!;
      if (postings.has(token) || token.length < 5 || token.length > 18) return token;
      const candidates = new Set<string>();
      for (let i = 0; i < token.length; i++) {
        const shorter = token.slice(0, i) + token.slice(i + 1);
        const swapped = token.slice(0, i) + token.slice(i + 1, i + 2) + token[i] + token.slice(i + 2);
        for (const word of [shorter, swapped]) if (postings.has(word)) candidates.add(word);
      }
      return candidates.size === 1 ? [...candidates][0] : token;
    });
    if (fixed.every((w, i) => w === tokens[i])) return;
    const ids = find(fixed.join(" "));
    if (ids.length) return ids;
  }
  function exact(raw: string) {
    const quoted = Array.from(raw.matchAll(/[«"“]([^»"”]+)[»"”]/g), (m) => compact(m[1]));
    if (quoted.length) return [...new Set(quoted.flatMap((k) => names.get(k) ?? []))];
    const query = " " + compact(raw) + " ";
    const hits: string[] = [];
    for (const key of names.keys()) if (key.length >= 4 && query.includes(" " + key + " ")) hits.push(key);
    return hits
      .sort((a, b) => b.length - a.length)
      .filter((k, i, a) => !a.slice(0, i).some((v) => (" " + v + " ").includes(" " + k + " ")))
      .flatMap((k) => names.get(k)!);
  }
  function find(q: string, within?: string[]) {
    const cleaned = normalize(q)
      .replace(/^ما بدها /, " بدون ")
      .replace(/ولا /g, " و")
      .replace(/تحت (?:ال)?عين|حوالين (?:ال)?عين|حول (?:ال)?عين|ل?لهالات|محيط (?:ال)?عين/g, " محيط عين ")
      .replace(/اداره الوزن|تنزيل الوزن|نزول الوزن/g, " تنحيف ")
      .replace(/حب شباب|حب الشباب/g, " حب شباب ")
      .replace(/دهون البشره|بيلمع بسرعه/g, " دهنيه ")
      .replace(/واقي فيه لون/g, "واقي ملون")
      .replace(/شعرها عم يوقع/g, "تساقط الشعر");
    const parts = cleaned
      .replace(/غير (\S+) (?:لتن[ظض]يف|للعناية ب|لترطيب)\s*(\S+)/g, "$2 بدون $1")
      .split(/ (?:مو|بدون|بلا|ما بدها|ما بدي|غير) /);
    const terms = (s: string) =>
      [
        ...new Set(
          split(s)
            .map((k) => (postings.has(k) ? k : stem(k.replace(/^[ولب]/, ""))))
            .filter((k) => postings.has(k)),
        ),
      ].slice(0, 10);
    const keys = terms(parts.shift()!);
    const exclude = terms(parts.join(" "));
    const scores = new Map<string, number>();
    const filter = within && new Set(within);
    if (!keys.length && exclude.length && within) for (const id of within) scores.set(id, 1);
    for (const k of keys) {
      const rows = postings.get(k)!;
      for (const [id, w] of rows)
        if (!filter || filter.has(id))
          scores.set(id, (scores.get(id) ?? 0) + w * (1 + Math.log(1 + index.size / rows.size)));
    }
    const eyes = keys.includes("عين") && keys.includes("محيط");
    const hits = [...scores]
      .filter(([id]) => {
        if (exclude.some((k) => (postings.get(k)?.get(id) ?? 0) >= 6)) return false;
        if (!keys.some((k) => (postings.get(k)?.get(id) ?? 0) > 1) && !within && keys.length < 2)
          return false;
        if (
          eyes &&
          !/(?:تحت|محيط|حول) (?:ال)?عين|هالات|عيون/.test(
            normalize(index.get(id)!.name + " " + (index.get(id)!.tags ?? []).join(" ")),
          )
        )
          return false;
        return live(id);
      })
      .sort((a, b) => b[1] - a[1]);
    return hits.filter(([, s]) => s >= hits[0][1] * 0.38).map(([id]) => id);
  }
  return { exact, find, groups, suggest };
}
