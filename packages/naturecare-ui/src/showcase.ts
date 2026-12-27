// «معرض الزبائن» (docs/customer-app-plan.ar.md §5.2): the shape the server sends (showcase_open/save/publish, migration
// 20261215170000) and the rules every screen draws it with. The marketer and supervisor apps use it today; the customer
// app (phase 2) draws the published showcase with the same sections. Pure: no React, no network.
import type { Meaning } from "./theme";

export type ShowcaseCover = "leaf" | "rose" | "sand" | "mint" | "night";
export type ShowcaseSectionKey = "picks" | "routines" | "collections" | "offers" | "categories";
export type ShowcaseStatus = "ready" | "partial" | "no_profit" | "over_ceiling" | "hidden";
export type ShowcaseHours = { from?: string; to?: string };
/** `photo` and `cover_photo` are paths in her own folder of the private «showcase-photos» bucket (migration 20261215210000),
 *  null when she has none: the cover is then the colour band alone. */
export type ShowcaseIdentity = {
  display_name: string; bio: string; welcome: string; cover: ShowcaseCover; reply_hours: ShowcaseHours;
  photo?: string | null; cover_photo?: string | null;
};
/** `cover`: the product of the collection whose photo opens it (migration 20261227004000); absent when she chose none. */
export type ShowcaseCollection = { id: string; name: string; product_ids: string[]; cover?: string | null };
/** A product pinned at the top of her showcase, with a line in her own voice (empty when she wrote none). */
export type ShowcasePin = { id: string; note: string };
/** Her own offer (migration 20261216000000, decisions ق16–ق20): a discount, n+1 on the product itself, or another product
 *  as a gift. It comes out of her profit only and publishes with her showcase. */
export type ShowcaseOfferKind = "discount" | "bundle" | "gift";
export type ShowcaseOffer = {
  id: string; kind: ShowcaseOfferKind; product_id: string; ends_at: string | null;
  discount_type?: "percent" | "amount"; discount_value?: number; buy_qty?: number; gift_product_id?: string;
  /** Stopped by her (migration 20261227000000): kept, never sold, and never started again by a price. */
  paused?: true;
  /** A copy she is still preparing: it does not publish, and does not compete with the offer it came from. */
  draft?: true;
};
/** «روتيني» (migration 20261216010000): numbered steps, each a product of her catalogue with her word for it («غسول»;
 *  empty: the product's own name), that a customer adds whole. */
export type ShowcaseRoutineStep = { product_id: string; label: string };
export type ShowcaseRoutine = { id: string; name: string; note: string; steps: ShowcaseRoutineStep[] };
/**
 * What an offer of hers does now (server: showcase_offer_checks). Only `ok` publishes; `needs_order_profit` is no longer
 * given (20261217170000) and stays for a state read before it.
 */
export type ShowcaseOfferStatus = "ok" | "needs_order_profit" | "too_deep" | "gift_over_profit" | "free_over_profit" | "not_visible" | "ended";
/** Said beside `not_visible` (20261227000000), which is what an app that does not know the reason reads. */
export type ShowcaseOfferReason = "gift_not_visible" | "gift_out" | "paused" | "draft";
export type ShowcaseOfferCheck = {
  id: string; kind: ShowcaseOfferKind; product_id: string; customer_price: number | null; profit: number | null;
  /** discount: one piece after it; free piece: the whole deal. */
  offer_price?: number | null;
  /** discount: her profit on a piece after it; free piece: what the whole deal leaves her (below zero: her order's profit pays it). */
  profit_after?: number | null;
  pieces?: number; free_cost?: number | null; status: ShowcaseOfferStatus; reason?: ShowcaseOfferReason;
};
/** A NatureCare offer on her catalogue, as the catalogue carries it, with its products and whether she hides it. */
export type ShowcaseCompanyOffer = {
  id: string; title: string; kind: string; product_ids: string[]; everywhere: boolean; hidden: boolean;
  discount_type?: "percent" | "amount" | null; discount_value?: number | null; buy_qty?: number | null; get_qty?: number | null;
  gift_name?: string | null; ends_at?: string | null;
};
export type ShowcaseArrangement = {
  studio?: import("./studio").Storefront;
  picks: string[]; hidden: string[]; collections: ShowcaseCollection[]; category_order: string[]; sections: ShowcaseSectionKey[];
  /** Absent only in a state from before 20261215210000. */
  pins?: ShowcasePin[];
  /** Absent only in a state from before 20261216000000. */
  offers?: ShowcaseOffer[]; hidden_offers?: string[];
  /** Absent only in a state from before 20261216010000. */
  routines?: ShowcaseRoutine[];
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
  /** Her offers that stay in the draft when she publishes, and why. */
  offers_blocked?: { id: string; status: ShowcaseOfferStatus; reason?: ShowcaseOfferReason }[];
};
export type ShowcaseSummary = Omit<ShowcaseChanges, "count"> & { revision: number };
export type ShowcaseStore = {
  id: string; code: string; status: "draft" | "active" | "paused"; link: string; published_revision: number; published_at: string | null;
} & ShowcaseIdentity;
export type ShowcaseState = {
  store: ShowcaseStore; draft: ShowcaseDraft; draft_revision: number; published: ShowcaseArrangement | null;
  products: ShowcaseLine[]; counts: ShowcaseCounts; changes: ShowcaseChanges;
  company_offers?: ShowcaseCompanyOffer[]; offer_checks?: ShowcaseOfferCheck[];
  /** What the offers her customers have now do at today's prices (absent from a server before 20261227000000). */
  published_offer_checks?: ShowcaseOfferCheck[];
};

export const SHOWCASE_LIMITS = {
  picks: 12, collections: 8, collectionProducts: 30, name: 80, bio: 500, welcome: 300, collectionName: 40, pins: 4, pinNote: 80,
  offers: 12, offerDays: 90, percent: 90, buy: 3,
  routines: 3, routineSteps: 6, routineName: 40, routineNote: 140, stepLabel: 24,
} as const;
/** The title of the pinned products, above every other section. */
export const PINS_TITLE = "أنصح بها";
export const SHOWCASE_SECTIONS: ShowcaseSectionKey[] = ["picks", "routines", "collections", "offers", "categories"];
export const SECTION_TITLES: Record<ShowcaseSectionKey, string> = {
  picks: "مختاراتي", routines: "روتيني", collections: "مجموعاتي", offers: "العروض", categories: "التصنيفات",
};
export const IDENTITY_TITLES: Record<keyof ShowcaseIdentity, string> = {
  display_name: "اسم المتجر", bio: "النبذة", welcome: "رسالة الترحيب", cover: "الغلاف", reply_hours: "ساعات الرد",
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

/** A product without a price its customers can pay. Only she sees this; the price itself is set in the products gallery. */
export const NEEDS_PRICE = "بحاجة لتسعير";

/** The word and meaning of a product's badge in «تحرير». The badge says what a customer sees and what to do about it. */
export function lineBadge(line: ShowcaseLine): { label: string; meaning: Meaning; hint: string } {
  switch (line.status) {
    case "hidden": return { label: "مخفي", meaning: "info", hint: "لا يراه زبائنكِ. أظهريه متى شئتِ." };
    case "no_profit": return { label: NEEDS_PRICE, meaning: "attention", hint: "سعّريه من معرض المنتجات ليراه زبائنكِ." };
    case "over_ceiling": return { label: NEEDS_PRICE, meaning: "attention", hint: "ربحكِ أعلى من المسموح الآن. عدّليه من معرض المنتجات ليعود إلى متجركِ." };
    case "partial": return { label: "بعض الخيارات", meaning: "attention", hint: "خيارات بلا سعر لا يراها زبائنكِ. سعّريها من معرض المنتجات." };
    default:
      if (!line.live) return { label: "جاهز للنشر", meaning: "info", hint: "يظهر لزبائنكِ بعد «نشر التغييرات»." };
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
    else if (kind === "routines") {
      for (const r of routinesOf(draft)) out.push({ key: "routine:" + r.id, kind, title: r.name, ids: keep(r.steps.map((s) => s.product_id)) });
    } else if (kind === "collections") {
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
  // A routine reaches customers with two steps or more left; in «تحرير» it stays, as a collection does.
  return all ? out.filter((s) => s.ids.length || s.kind === "picks" || s.kind === "collections" || s.kind === "routines")
    : out.filter((s) => s.ids.length >= (s.kind === "routines" ? 2 : 1));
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

/** What is wrong with a collection's name, said at its field, or null (the server's rule: 2 to 40 letters). */
export const collectionNameProblem = (name: string): string | null =>
  name.trim().length < 2 || name.trim().length > SHOWCASE_LIMITS.collectionName ? `اسم المجموعة بين حرفين و${SHOWCASE_LIMITS.collectionName} حرفاً.` : null;

/** Adds a collection, or replaces the one with its id; eight at most. A cover that left it goes with its product. */
export function saveCollection(draft: ShowcaseDraft, given: ShowcaseCollection): { draft: ShowcaseDraft; refused?: string } {
  const { cover, ...rest } = given;
  const collection = cover && given.product_ids.includes(cover) ? { ...rest, cover } : rest;
  if (draft.collections.some((c) => c.id === given.id)) return { draft: { ...draft, collections: draft.collections.map((c) => (c.id === given.id ? collection : c)) } };
  if (draft.collections.length >= SHOWCASE_LIMITS.collections) return { draft, refused: `${SHOWCASE_LIMITS.collections} مجموعات على الأكثر. احذفي واحدة أولاً.` };
  return { draft: { ...draft, collections: [...draft.collections, collection] } };
}
export const removeCollection = (draft: ShowcaseDraft, id: string): ShowcaseDraft => ({ ...draft, collections: draft.collections.filter((c) => c.id !== id) });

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
export const changesCount = (n: number) => plural(n, "تغيير واحد", "تغييران", "تغييرات", "تغييراً");
export const setsCount = (n: number) => plural(n, "مجموعة واحدة", "مجموعتان", "مجموعات", "مجموعة");
export const routinesCount = (n: number) => plural(n, "روتين واحد", "روتينان", "روتينات", "روتيناً");
export const productsCount = (n: number) => plural(n, "منتج واحد", "منتجان", "منتجات", "منتجاً");

export type SummaryLine = { key: string; title: string; detail?: string; meaning: Meaning };
/** The publish review, one line per kind of change, in the order she reads them. `money` formats an amount; `offer` names
 *  one of her offers (its id when absent). */
export function summaryLines(changes: Omit<ShowcaseChanges, "count">, name: (id: string) => string, money: (n: number) => string,
  offer: (id: string) => string = (id) => id): SummaryLine[] {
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
  if (changes.arrangement) out.push({ key: "arrangement", title: "ترتيب المتجر", detail: "المثبّتة والمختارات والمجموعات والأقسام وعروضكِ كما رتّبتِها", meaning: "info" });
  if (changes.unpublished) {
    out.push({ key: "unpublished", title: `${productsCount(changes.unpublished)} ${NEEDS_PRICE} ولن ${changes.unpublished === 1 ? "يظهر" : "تظهر"}`,
      detail: "سعّريها من معرض المنتجات متى شئتِ.", meaning: "attention" });
  }
  const blocked = changes.offers_blocked ?? [];
  if (blocked.length) {
    out.push({ key: "offers_blocked", title: `${offersCount(blocked.length)} لن ${blocked.length === 1 ? "يظهر" : "تظهر"}`,
      detail: blocked.map((b) => `${offer(b.id)} · ${offerStatus(b.status, b.reason).label}`).join("\n"), meaning: "attention" });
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
  { key: "all", label: "الكل" }, { key: "unpublished", label: NEEDS_PRICE }, { key: "pending", label: "جاهز للنشر" },
  { key: "live", label: "منشور" }, { key: "hidden", label: "مخفي" },
];
export function matchesFilter(line: ShowcaseLine, filter: ShowcaseFilter) {
  switch (filter) {
    case "unpublished": return line.status === "no_profit" || line.status === "over_ceiling" || line.status === "partial";
    case "pending": return visibleInDraft(line) && !line.live;
    case "live": return visibleInDraft(line) && line.live;
    case "hidden": return line.status === "hidden";
    default: return true;
  }
}

// Her offers (decisions ق16–ق20). The server checks each one with every save and publishes only those that hold; the
// preview below mirrors that check so she sees what an offer leaves her while she writes it.

export const offersOf = (draft: ShowcaseArrangement): ShowcaseOffer[] => draft.offers ?? [];
export const hiddenOffersOf = (draft: ShowcaseArrangement): string[] => draft.hidden_offers ?? [];
export const offersCount = (n: number) => plural(n, "عرض واحد", "عرضان", "عروض", "عرضاً");
const piecesWord = (n: number) => (n === 1 ? "قطعة" : n === 2 ? "قطعتين" : `${n} قطع`);

/** The offer in a few words, as her customer reads it on a card («خصم 10%», «2+1», «هدية»). */
export function offerTitle(offer: ShowcaseOffer, _name: (id: string) => string, money: (n: number) => string) {
  if (offer.kind === "discount") {
    return offer.discount_type === "percent" ? `خصم ${offer.discount_value}%` : `خصم ${money(offer.discount_value ?? 0)}`;
  }
  return offer.kind === "bundle" ? `${offer.buy_qty ?? 1}+1` : "هدية";
}

/** A free-piece offer in a sentence her customer reads (neutral: her customers can be anyone). */
export function offerLine(offer: ShowcaseOffer, name: (id: string) => string) {
  const every = `مع كل ${piecesWord(offer.buy_qty ?? 1)}`;
  if (offer.kind === "bundle") return `قطعة مجانية ${every}`;
  if (offer.kind === "gift") return `${name(offer.gift_product_id ?? "")} هدية ${every}`;
  return "";
}

/** What keeps an offer from her customers, in two or three words (the full reason and its fix are the marketer app's). */
export function offerStatus(status: ShowcaseOfferStatus, reason?: ShowcaseOfferReason): { label: string; meaning: Meaning } {
  switch (reason) {
    case "gift_not_visible": return { label: "الهدية غير ظاهرة", meaning: "attention" };
    case "gift_out": return { label: "نفدت الهدية", meaning: "attention" };
    case "paused": return { label: "متوقف", meaning: "attention" };
    case "draft": return { label: "مسوّدة", meaning: "info" };
  }
  switch (status) {
    case "needs_order_profit": return { label: "من ربح الطلب", meaning: "attention" };
    case "too_deep": return { label: "الخصم أكبر من ربحكِ", meaning: "problem" };
    case "free_over_profit": return { label: "القطعة المجانية أغلى من ربحكِ", meaning: "problem" };
    case "gift_over_profit": return { label: "الهدية أغلى من ربحكِ", meaning: "problem" };
    case "not_visible": return { label: "المنتج غير ظاهر", meaning: "attention" };
    case "ended": return { label: "منتهٍ", meaning: "info" };
    default: return { label: "جاهز للنشر", meaning: "done" };
  }
}

/** What she needs to know before she offers anything (ق17, ق19, ق16/ق20). */
export const OFFER_NOTES = {
  threshold: "المنتج الذي عليه عرض، منكِ أو من NatureCare، لا يُحسب في عتبة السلة، وبقية السلة تُحسب.",
  points: "عرضكِ لا يمسّ نقاطكِ. ولا نقاط على منتج عليه عرض من NatureCare.",
  free: "القطعة المجانية بلا ربح لكِ، ويُخصم ثمنها بسعر الشركة من ربحكِ على القطع المدفوعة، ولا يُقبل عرض يتجاوز هذا الربح.",
} as const;

const cutOf = (offer: ShowcaseOffer, price: number) =>
  offer.discount_type === "percent" ? Math.round(price * (offer.discount_value ?? 0)) / 100 : offer.discount_value ?? 0;

/**
 * What an offer of hers does now, as the server's showcase_offer_checks computes it: a discount comes out of her profit and
 * may not go deeper than it on any option she sells; a free piece earns her nothing and costs her its company price (after
 * NatureCare's own offer) out of her profit in the same order. `gift` is the gift's line, for a gift.
 */
export function previewOffer(offer: ShowcaseOffer, line: ShowcaseLine | undefined, gift?: ShowcaseLine, now = Date.now()): ShowcaseOfferCheck {
  const price = line?.customer_price ?? null, profit = line?.profit ?? null;
  const out: ShowcaseOfferCheck = { id: offer.id, kind: offer.kind, product_id: offer.product_id, customer_price: price, profit, status: "ok" };
  if (price != null && profit != null && line) {
    if (offer.kind === "discount") {
      const cut = cutOf(offer, price);
      out.offer_price = price - cut;
      out.profit_after = profit - cut;
      const options = line.skus.length ? line.skus : [line];
      if (options.some((o) => o.customer_price != null && o.profit != null && cutOf(offer, o.customer_price) > o.profit)) out.status = "too_deep";
    } else {
      const buy = offer.buy_qty ?? 1;
      const free = offer.kind === "gift" ? gift?.price ?? null : line.price;
      out.pieces = buy + 1;
      out.offer_price = price * buy;
      out.free_cost = free;
      out.profit_after = free == null ? null : profit * buy - free;
      // Never below her profit on the paid pieces, a gift or a free piece of the same product (the owner, 17 December 2026).
      if (out.profit_after != null && out.profit_after < 0) out.status = offer.kind === "gift" ? "gift_over_profit" : "free_over_profit";
    }
  }
  if (!line || (line.status !== "ready" && line.status !== "partial") || price == null) out.status = "not_visible";
  if (offer.ends_at && Date.parse(offer.ends_at) <= now) out.status = "ended";
  return out;
}

/** A new offer's id: the server accepts [a-z0-9-]{1,40}, so it is made, not typed. */
export function newOfferId(existing: string[], now = Date.now(), random = Math.random()) {
  let id = "o-" + now.toString(36) + "-" + Math.floor(random * 1296).toString(36).padStart(2, "0");
  while (existing.includes(id)) id += "x";
  return id.slice(0, 40);
}

/** Adds an offer, or replaces the one with its id. One offer of hers per product (a copy still in draft aside), twelve at most. */
export function saveOffer(draft: ShowcaseDraft, offer: ShowcaseOffer): { draft: ShowcaseDraft; refused?: string } {
  const offers = offersOf(draft);
  if (!offer.draft && offers.some((o) => o.id !== offer.id && !o.draft && o.product_id === offer.product_id)) {
    return { draft, refused: "على هذا المنتج عرض منكِ. عدّليه أو احذفيه، أو احفظي هذا كمسوّدة." };
  }
  if (offers.some((o) => o.id === offer.id)) return { draft: { ...draft, offers: offers.map((o) => (o.id === offer.id ? offer : o)) } };
  if (offers.length >= SHOWCASE_LIMITS.offers) {
    return { draft, refused: `عروضكِ ${SHOWCASE_LIMITS.offers} عرضاً على الأكثر. احذفي واحداً أولاً.` };
  }
  return { draft: { ...draft, offers: [...offers, offer] } };
}

export const removeOffer = (draft: ShowcaseDraft, id: string): ShowcaseDraft => ({ ...draft, offers: offersOf(draft).filter((o) => o.id !== id) });

/** Hides a NatureCare offer from her showcase, or shows it again; one the administration shows everywhere stays. */
export function toggleCompanyOffer(draft: ShowcaseDraft, offer: ShowcaseCompanyOffer): { draft: ShowcaseDraft; refused?: string } {
  if (offer.everywhere) return { draft, refused: "قرّرت الإدارة أن يظهر هذا العرض عند الجميع." };
  const hidden = hiddenOffersOf(draft);
  return { draft: { ...draft, hidden_offers: hidden.includes(offer.id) ? hidden.filter((id) => id !== offer.id) : [...hidden, offer.id] } };
}

/** Her offers that will reach her customers when she publishes. */
export function holdingOffers(draft: ShowcaseArrangement, checks: ShowcaseOfferCheck[]) {
  const holds = new Set(checks.filter((c) => c.status === "ok" || c.status === "needs_order_profit").map((c) => c.id));
  return offersOf(draft).filter((o) => holds.has(o.id));
}

/** Her routines (none in a state from before routines existed). */
export const routinesOf = (draft: ShowcaseArrangement): ShowcaseRoutine[] => draft.routines ?? [];
export const stepsCount = (n: number) => plural(n, "خطوة واحدة", "خطوتان", "خطوات", "خطوة");

/** A new routine's id: the server accepts [a-z0-9-]{1,40}, so it is made, not typed. */
export function routineId(existing: string[], now = Date.now(), random = Math.random()) {
  let id = "r-" + now.toString(36) + "-" + Math.floor(random * 1296).toString(36).padStart(2, "0");
  while (existing.includes(id)) id += "x";
  return id.slice(0, 40);
}

const routineNameText = `اسم الروتين بين حرفين و${SHOWCASE_LIMITS.routineName} حرفاً.`;
/** What is wrong with a routine's name, said at its field, or null. */
export const routineNameProblem = (name: string): string | null =>
  name.trim().length < 2 || name.trim().length > SHOWCASE_LIMITS.routineName ? routineNameText : null;

/** Why a routine cannot be saved yet, in her words, or null. The same rules as the server's (showcase_routines). */
export function routineProblem(routine: ShowcaseRoutine): string | null {
  const name = routineNameProblem(routine.name);
  if (name) return name;
  if (routine.note.trim().length > SHOWCASE_LIMITS.routineNote) return `وصف الروتين ${SHOWCASE_LIMITS.routineNote} حرفاً على الأكثر.`;
  if (routine.steps.length < 2) return "أضيفي خطوتين على الأقل.";
  if (routine.steps.length > SHOWCASE_LIMITS.routineSteps) return `${SHOWCASE_LIMITS.routineSteps} خطوات على الأكثر.`;
  if (new Set(routine.steps.map((s) => s.product_id)).size < routine.steps.length) return "كل منتج مرة واحدة في الروتين.";
  if (routine.steps.some((s) => s.label.trim().length > SHOWCASE_LIMITS.stepLabel)) return `اسم الخطوة ${SHOWCASE_LIMITS.stepLabel} حرفاً على الأكثر.`;
  return null;
}

/** Adds a routine, or replaces the one with its id; three at most. */
export function saveRoutine(draft: ShowcaseDraft, routine: ShowcaseRoutine): { draft: ShowcaseDraft; refused?: string } {
  const routines = routinesOf(draft);
  if (routines.some((r) => r.id === routine.id)) return { draft: { ...draft, routines: routines.map((r) => (r.id === routine.id ? routine : r)) } };
  if (routines.length >= SHOWCASE_LIMITS.routines) return { draft, refused: "ثلاثة روتينات على الأكثر. احذفي واحداً أولاً." };
  return { draft: { ...draft, routines: [...routines, routine] } };
}

export const removeRoutine = (draft: ShowcaseDraft, id: string): ShowcaseDraft =>
  ({ ...draft, routines: routinesOf(draft).filter((r) => r.id !== id) });

/** A step moved one place earlier (-1) or later (+1); the ends stay where they are. */
export function moveStep(steps: ShowcaseRoutineStep[], at: number, step: -1 | 1): ShowcaseRoutineStep[] {
  const to = at + step;
  if (at < 0 || at >= steps.length || to < 0 || to >= steps.length) return steps;
  const next = [...steps];
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

/** What a routine costs a customer, one piece of each step: `price` is what each step costs now, `was` what it cost before
 *  an offer (absent: no offer on it). `saving` is what the offers on its steps take off. */
export function routineTotals(steps: { price: number; was?: number | null }[]) {
  const total = steps.reduce((sum, s) => sum + s.price, 0);
  const was = steps.reduce((sum, s) => sum + (s.was != null && s.was > s.price ? s.was : s.price), 0);
  return { total, was, saving: was - total };
}
