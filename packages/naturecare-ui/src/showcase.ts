// «معرض الزبائن» (docs/customer-app-plan.ar.md §5.2): the shape the server sends (showcase_open/save/publish, migration
// 20261215170000) and the rules every screen draws it with. The marketer and supervisor apps use it today; the customer
// app (phase 2) draws the published showcase with the same sections. Pure: no React, no network.
import type { Meaning } from "./theme";

export type ShowcaseCover = "leaf" | "rose" | "sand" | "mint" | "night";
export type ShowcaseSectionKey = "picks" | "collections" | "offers" | "categories";
export type ShowcaseStatus = "ready" | "partial" | "no_profit" | "over_ceiling" | "hidden";
export type ShowcaseHours = { from?: string; to?: string };
/** `photo` and `cover_photo` are paths in her own folder of the private «showcase-photos» bucket (migration 20261215210000),
 *  null when she has none: the cover is then the colour band alone. */
export type ShowcaseIdentity = {
  display_name: string; bio: string; welcome: string; cover: ShowcaseCover; reply_hours: ShowcaseHours;
  photo?: string | null; cover_photo?: string | null;
};
export type ShowcaseCollection = { id: string; name: string; product_ids: string[] };
/** A product pinned at the top of her showcase, with a line in her own voice (empty when she wrote none). */
export type ShowcasePin = { id: string; note: string };
export type ShowcaseArrangement = {
  picks: string[]; hidden: string[]; collections: ShowcaseCollection[]; category_order: string[]; sections: ShowcaseSectionKey[];
  /** Absent only in a state from before 20261215210000. */
  pins?: ShowcasePin[];
};
export type ShowcaseDraft = ShowcaseArrangement & { identity: ShowcaseIdentity };
export type ShowcaseSku = {
  id: string; value?: string | null; price: number; max_profit: number; profit: number | null; customer_price: number | null;
  published_profit: number | null; live_price: number | null; ok: boolean; live: boolean;
};
/** One product of her catalogue as it stands for her customers (server: showcase_lines). */
export type ShowcaseLine = {
  id: string; category_id: string; status: ShowcaseStatus; live: boolean; price: number; max_profit: number;
  profit: number | null; customer_price: number | null; published_profit: number | null; live_price: number | null;
  offer: boolean; skus: ShowcaseSku[];
};
export type ShowcaseCounts = Record<"live" | "ready" | "partial" | "no_profit" | "over_ceiling" | "hidden", number>;
export type ShowcaseChanges = {
  identity: (keyof ShowcaseIdentity)[]; published: { id: string; price: number }[]; prices: { id: string; from: number; to: number }[];
  withdrawn: string[]; arrangement: boolean; unpublished: number; count: number;
};
export type ShowcaseSummary = Omit<ShowcaseChanges, "count"> & { revision: number };
export type ShowcaseStore = {
  id: string; code: string; status: "draft" | "active" | "paused"; link: string; published_revision: number; published_at: string | null;
} & ShowcaseIdentity;
export type ShowcaseState = {
  store: ShowcaseStore; draft: ShowcaseDraft; draft_revision: number; published: ShowcaseArrangement | null;
  products: ShowcaseLine[]; counts: ShowcaseCounts; changes: ShowcaseChanges;
};

export const SHOWCASE_LIMITS = {
  picks: 12, collections: 8, collectionProducts: 30, name: 80, bio: 500, welcome: 300, collectionName: 40, pins: 4, pinNote: 80,
} as const;
/** The title of the pinned products, above every other section. */
export const PINS_TITLE = "أنصح بها";
export const SHOWCASE_SECTIONS: ShowcaseSectionKey[] = ["picks", "collections", "offers", "categories"];
export const SECTION_TITLES: Record<ShowcaseSectionKey, string> = {
  picks: "مختاراتي", collections: "مجموعاتي", offers: "العروض", categories: "التصنيفات",
};
export const IDENTITY_TITLES: Record<keyof ShowcaseIdentity, string> = {
  display_name: "اسم المعرض", bio: "النبذة", welcome: "رسالة الترحيب", cover: "الغلاف", reply_hours: "ساعات الرد",
  photo: "صورتكِ", cover_photo: "صورة الغلاف",
};

/** The five covers: two-tone bands in NatureCare's greens and gold, each with ink that reads on it (4.5:1 or more). */
export const SHOWCASE_COVERS: Record<ShowcaseCover, { label: string; from: string; to: string; ink: string; accent: string }> = {
  leaf: { label: "ورقة", from: "#08341d", to: "#1f6b3a", ink: "#fffaf0", accent: "#f7ecd3" },
  rose: { label: "ورد", from: "#5a1f2e", to: "#9c4a5c", ink: "#fff6f3", accent: "#ffd9c9" },
  sand: { label: "رمل", from: "#f7ecd3", to: "#e8c77a", ink: "#3d2a08", accent: "#7a5516" },
  mint: { label: "نعناع", from: "#dff2e6", to: "#a9d9bd", ink: "#0f3a22", accent: "#1f6b3a" },
  night: { label: "ليل", from: "#0b1f2a", to: "#1f3f52", ink: "#f2f7fa", accent: "#d4aa5c" },
};
export const COVER_KEYS = Object.keys(SHOWCASE_COVERS) as ShowcaseCover[];

/** On her published showcase right now, or (draft) what a customer will see once she publishes. */
export const visibleInDraft = (line: ShowcaseLine) => line.status === "ready" || line.status === "partial";

/** The word and meaning of a product's badge in «تحرير». The badge says what a customer sees and what to do about it. */
export function lineBadge(line: ShowcaseLine): { label: string; meaning: Meaning; hint: string } {
  switch (line.status) {
    case "hidden": return { label: "مخفي", meaning: "info", hint: "لا يراه زبائنكِ. أظهريه متى شئتِ." };
    case "no_profit": return { label: "غير منشور", meaning: "attention", hint: "أضيفي ربحاً لنشره." };
    case "over_ceiling": return { label: "فوق السقف", meaning: "problem", hint: "ربحكِ أعلى من السقف الحالي؛ عدّليه ليعود إلى معرضكِ." };
    case "partial": return { label: "بعض الخيارات", meaning: "attention", hint: "خيارات بلا ربح لا يراها زبائنكِ." };
    default:
      if (!line.live) return { label: "جاهز للنشر", meaning: "info", hint: "يظهر لزبائنكِ بعد النشر." };
      if (line.live_price !== line.customer_price) return { label: "سعر جديد", meaning: "info", hint: "يسري السعر الجديد بعد النشر." };
      return { label: "منشور", meaning: "done", hint: "يراه زبائنكِ بهذا السعر." };
  }
}

export type ShowcaseCategory = { id: string; name: string; position?: number };
export type RenderedSection = { key: string; kind: ShowcaseSectionKey; title: string; ids: string[] };

/**
 * The sections in her order. «كما يراه الزبون» (`all` false) keeps only what a customer will see after she publishes and
 * drops a section left empty; «تحرير» (`all` true) keeps every product, hidden and unpriced ones included, so she can act
 * on them where they sit. Categories follow her order first, then the catalogue's.
 */
export function showcaseSections(draft: ShowcaseArrangement, lines: ShowcaseLine[], categories: ShowcaseCategory[], all: boolean): RenderedSection[] {
  const byId = new Map(lines.map((line) => [line.id, line]));
  const keep = (ids: string[]) => ids.filter((id) => { const line = byId.get(id); return !!line && (all || visibleInDraft(line)); });
  const out: RenderedSection[] = [];
  for (const kind of draft.sections) {
    if (kind === "picks") out.push({ key: "picks", kind, title: SECTION_TITLES.picks, ids: keep(draft.picks) });
    else if (kind === "collections") {
      for (const c of draft.collections) out.push({ key: "collection:" + c.id, kind, title: c.name, ids: keep(c.product_ids) });
    } else if (kind === "offers") {
      out.push({ key: "offers", kind, title: SECTION_TITLES.offers, ids: keep(lines.filter((line) => line.offer).map((line) => line.id)) });
    } else {
      for (const category of orderedCategories(categories, draft.category_order)) {
        out.push({ key: "category:" + category.id, kind, title: category.name,
          ids: keep(lines.filter((line) => line.category_id === category.id).map((line) => line.id)) });
      }
    }
  }
  return all ? out.filter((s) => s.ids.length || s.kind === "picks" || s.kind === "collections") : out.filter((s) => s.ids.length);
}

export function orderedCategories(categories: ShowcaseCategory[], order: string[]) {
  const rank = new Map(order.map((id, i) => [id, i]));
  return categories.map((c, i) => ({ c, i })).sort((a, b) =>
    (rank.get(a.c.id) ?? order.length + a.i) - (rank.get(b.c.id) ?? order.length + b.i)).map(({ c }) => c);
}

/** «مختاراتي»: add or take back; past twelve she is told why nothing happened. */
export function togglePick(draft: ShowcaseDraft, id: string): { draft: ShowcaseDraft; refused?: string } {
  if (draft.picks.includes(id)) return { draft: { ...draft, picks: draft.picks.filter((x) => x !== id) } };
  if (draft.picks.length >= SHOWCASE_LIMITS.picks) return { draft, refused: `«مختاراتي» ${SHOWCASE_LIMITS.picks} منتجاً على الأكثر. أزيلي واحداً أولاً.` };
  return { draft: { ...draft, picks: [...draft.picks, id] } };
}

/** Her pins (none in a state from before pins existed). */
export const pinsOf = (draft: ShowcaseArrangement): ShowcasePin[] => draft.pins ?? [];

/** Pin a product at the top, or unpin it; at most four, the newest last. */
export function togglePin(draft: ShowcaseDraft, id: string): { draft: ShowcaseDraft; refused?: string } {
  const pins = pinsOf(draft);
  if (pins.some((p) => p.id === id)) return { draft: { ...draft, pins: pins.filter((p) => p.id !== id) } };
  if (pins.length >= SHOWCASE_LIMITS.pins) {
    return { draft, refused: `تُثبَّت ${SHOWCASE_LIMITS.pins} منتجات على الأكثر. ألغي تثبيت واحد أولاً.` };
  }
  return { draft: { ...draft, pins: [...pins, { id, note: "" }] } };
}

/** Her line under a pinned product, cut to its limit (the server trims its spaces). */
export function setPinNote(draft: ShowcaseDraft, id: string, note: string): ShowcaseDraft {
  return { ...draft, pins: pinsOf(draft).map((p) => (p.id === id ? { ...p, note: note.slice(0, SHOWCASE_LIMITS.pinNote) } : p)) };
}

export function toggleHidden(draft: ShowcaseDraft, id: string): ShowcaseDraft {
  return draft.hidden.includes(id) ? { ...draft, hidden: draft.hidden.filter((x) => x !== id) } : { ...draft, hidden: [...draft.hidden, id] };
}

/** Moves a section one place earlier (-1) or later (+1); the ends stay where they are. */
export function moveSection(sections: ShowcaseSectionKey[], key: ShowcaseSectionKey, step: -1 | 1): ShowcaseSectionKey[] {
  const i = sections.indexOf(key), j = i + step;
  if (i < 0 || j < 0 || j >= sections.length) return sections;
  const next = [...sections];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** A collection's id: the server accepts [a-z0-9-]{1,40} and her names are Arabic, so it is made, not typed. */
export function collectionId(existing: string[], now = Date.now(), random = Math.random()) {
  let id = "c-" + now.toString(36) + "-" + Math.floor(random * 1296).toString(36).padStart(2, "0");
  while (existing.includes(id)) id += "x";
  return id.slice(0, 40);
}

/** The draft with the status each line would have after it (hidden flips at once; the server confirms on save). */
export function withDraftStatus(lines: ShowcaseLine[], draft: ShowcaseDraft): ShowcaseLine[] {
  const hidden = new Set(draft.hidden);
  return lines.map((line) => {
    if (hidden.has(line.id)) return line.status === "hidden" ? line : { ...line, status: "hidden" };
    if (line.status !== "hidden") return line;
    const oks = line.skus.length ? line.skus.filter((s) => s.ok).length : line.customer_price != null ? 1 : 0;
    const total = line.skus.length || 1;
    const over = line.skus.length ? line.skus.some((s) => s.profit != null && s.profit > s.max_profit)
      : line.profit != null && line.profit > line.max_profit;
    return { ...line, status: oks === total ? "ready" : oks > 0 ? "partial" : over ? "over_ceiling" : "no_profit" };
  });
}

const plural = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
export const productsCount = (n: number) => plural(n, "منتج واحد", "منتجان", "منتجات", "منتجاً");

export type SummaryLine = { key: string; title: string; detail?: string; meaning: Meaning };
/** The publish review, one line per kind of change, in the order she reads them. `money` formats an amount. */
export function summaryLines(changes: Omit<ShowcaseChanges, "count">, name: (id: string) => string, money: (n: number) => string): SummaryLine[] {
  const out: SummaryLine[] = [];
  if (changes.identity.length) {
    out.push({ key: "identity", title: "هوية المعرض", detail: changes.identity.map((f) => IDENTITY_TITLES[f]).join("، "), meaning: "info" });
  }
  if (changes.published.length) {
    out.push({ key: "published", title: `يظهر لزبائنكِ ${productsCount(changes.published.length)}`,
      detail: changes.published.map((p) => `${name(p.id)} · ${money(p.price)}`).join("\n"), meaning: "done" });
  }
  for (const p of changes.prices) {
    out.push({ key: "price:" + p.id, title: name(p.id), detail: `${money(p.from)} ← ${money(p.to)}`, meaning: "info" });
  }
  if (changes.withdrawn.length) {
    out.push({ key: "withdrawn", title: `يختفي عن زبائنكِ ${productsCount(changes.withdrawn.length)}`,
      detail: changes.withdrawn.map(name).join("، "), meaning: "attention" });
  }
  if (changes.arrangement) out.push({ key: "arrangement", title: "ترتيب المعرض", detail: "المثبّتة والمختارات والمجموعات والأقسام كما رتّبتِها", meaning: "info" });
  if (changes.unpublished) {
    out.push({ key: "unpublished", title: `${productsCount(changes.unpublished)} بلا ربح لن ${changes.unpublished === 1 ? "يظهر" : "تظهر"}`,
      detail: "أضيفي ربحاً لنشرها متى شئتِ.", meaning: "attention" });
  }
  return out;
}

/** The status of the store in a word, for the cover. */
export function storeStatus(store: Pick<ShowcaseStore, "status" | "published_revision">): { label: string; meaning: Meaning } {
  if (store.published_revision === 0) return { label: "مسودة لم تُنشر", meaning: "info" };
  return store.status === "paused" ? { label: "موقوف مؤقتاً", meaning: "attention" } : { label: "منشور للزبائن", meaning: "done" };
}

/** The line she shares on WhatsApp. Customers can be anyone, so it speaks to them neutrally. */
export function showcaseShareText(store: Pick<ShowcaseStore, "display_name" | "link" | "code">) {
  return `تسوّق منتجات NatureCare من معرض ${store.display_name}:\n${store.link}\nرمز المعرض: ${store.code}`;
}

/** The link to one product of her showcase. */
export const productLink = (store: Pick<ShowcaseStore, "link">, id: string) => `${store.link}/p/${id}`;

export const hoursText = (hours: ShowcaseHours) => (hours.from && hours.to ? `من ${hours.from} إلى ${hours.to}` : "");
export const validHour = (value: string) => /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);

/** The filters of «تحرير»: what she is looking for among her products. */
export type ShowcaseFilter = "all" | "unpublished" | "pending" | "hidden" | "live";
export const SHOWCASE_FILTERS: { key: ShowcaseFilter; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "unpublished", label: "غير منشور" }, { key: "pending", label: "بانتظار النشر" },
  { key: "live", label: "منشور" }, { key: "hidden", label: "مخفي" },
];
export function matchesFilter(line: ShowcaseLine, filter: ShowcaseFilter) {
  switch (filter) {
    case "unpublished": return line.status === "no_profit" || line.status === "over_ceiling" || line.status === "partial";
    case "pending": return visibleInDraft(line) && (!line.live || line.live_price !== line.customer_price);
    case "live": return visibleInDraft(line) && line.live && line.live_price === line.customer_price;
    case "hidden": return line.status === "hidden";
    default: return true;
  }
}
