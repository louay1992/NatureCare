import { deliveryValue, type AdvertisedOrder } from "./price.ts";
import type { Product, Catalog, Item } from "../model.ts";
import { formatDate, formatDay, formatMoney } from "../../design/format.ts";
import { optionAvailable, productIndex } from "../storefront/options.ts";
import { liveOffer, expiredDiscount } from "../storefront/offers.ts";
import { productFree } from "../storefront/freeOffers.ts";
import { productHalf } from "../storefront/dealOffers.ts";
import { quoteSavings } from "../storefront/savings.ts";
import { purchasePreview } from "../storefront/pricing.ts";
import { dealLabel, dealTerms, readCombos } from "../../../../../packages/naturecare-ui/src/deals.ts";
import { discountLabel } from "../../../../../packages/naturecare-ui/src/offer.ts";
import { freeTerms } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import {
  actions,
  phrases,
  direction,
  sets,
  type CampaignKind,
  type Artwork,
} from "../../../../../packages/naturecare-ui/src/studio/design-art.js";

export type Template = {
  /** Earlier of the campaign and its linked offer. Absent on older servers. */
  until?: string;
  supervisor?: boolean;
  id: string;
  revision: number;
  spec: {
    title: string;
    theme: number;
    layout: number;
    font: number;
    badge: string;
    gallery: boolean;
    collection?: "classic" | "library";
    phrases: string[];
    category: string | null;
    product: string | null;
    offer?: string | null;
    photo: string | null;
    background: string | null;
    end: string | null;
  };
};
export type Subject = {
  key: string;
  title: string;
  kind: "منتجات" | "عروض" | "باقات" | "هدايا";
  category: string;
  campaign: CampaignKind;
  offer: string | null;
  parts: { p: Product; qty: number }[];
  pictures: string[];
  badge: string;
  templates: Template[];
};
export type Quote = {
  items: {
    product_id: string;
    qty: number;
    name: string;
    image: string | null;
    cutout?: boolean;
    unit_price: number;
    offer: { role?: string; id?: string; regular_unit_price?: number };
  }[];
  amount: number;
  discount: number;
  goods: number;
  minimum_delivery: number;
  included_delivery: number;
  free_delivery: boolean;
  expires: string | null;
};
export type Draft = {
  id: string;
  subject: string;
  offer: string | null;
  template: string;
  revision: number;
  layout: number;
  theme: number;
  font: number;
  phrase: number;
  cta: number;
  scale: number;
  prices: boolean;
  savings: boolean;
  amounts: string[];
  delivery?: string | null;
  format: number;
  plate?: number;
};
export type Library = { drafts: Draft[]; favorites: string[]; prices?: AdvertisedOrder[] };
export const keyFor = (owner: string) => "plus.studio.v1." + owner;
export const applicable = (t: Template, p: Product) =>
  (!t.spec.product || t.spec.product === p.id) && (!t.spec.category || t.spec.category === p.category_id);
/** The product's running offer as one sentence for a card she shares (the owner, 17 December 2026), or "" without one. */
export function offerSentence(p: Product, now = Date.now()) {
  // With its end when it has one: a card read days later should not promise an offer that is over.
  const until = (text: string, ends: string | null | undefined) => (ends ? `${text} · حتى ${formatDay(ends)}` : text);
  const free = productFree(p, now);
  if (free) return until(freeTerms(free), free.ends_at);
  const half = productHalf(p, now);
  if (half) return until(dealTerms(half), half.ends_at);
  const discount = liveOffer(p, now)?.offer;
  if (!discount) return "";
  return until(
    `${discount.discount_type === "percent" ? `خصم ${discount.discount_value}%` : discountLabel(discount)} على هذا المنتج`,
    discount.ends_at,
  );
}
export function inventory(c: Catalog, templates: Template[], now = Date.now()) {
  const subjects: Subject[] = [],
    categories = new Map(c.categories.map((x) => [x.id, x.name])),
    byId = productIndex(c);
  const add = (
    key: string,
    title: string,
    kind: Subject["kind"],
    parts: Subject["parts"],
    offer: string | null,
    badge: string,
    images?: string[],
  ) => {
    const allowed = templates.filter((t) => (!t.spec.offer || t.spec.offer === offer) && parts.every((x) => applicable(t, x.p)));
    if (!allowed.length || parts.some(({ p }) => !optionAvailable(p as Product & { available?: boolean }) || expiredDiscount(p, now)))
      return;
    const pictures =
      images ??
      parts.flatMap(({ p, qty }) => {
        const url =
          p.media.find((m) => m.kind === "image" && m.gallery)?.gallery ??
          p.media.find((m) => m.kind === "image" && m.role === "card")?.url ??
          p.media.find((m) => m.kind === "image")?.url ??
          p.media.find((m) => m.kind === "spin360")?.frames?.[0];
        return url ? (Array(Math.min(qty, 4)).fill(url) as string[]) : [];
      });
    const category = categories.get(parts[0].p.category_id) ?? "";
    const campaign = kind === "هدايا" ? "gift" : kind === "باقات" ? "bundle" : offer ? "offer" : "product";
    subjects.push({ key, title, kind, parts, offer, badge, pictures, templates: allowed, category, campaign });
  };
  for (const p of byId.values()) {
    const free = productFree(p, now),
      half = productHalf(p, now),
      discount = liveOffer(p, now)?.offer;
    const offer = free ?? half ?? discount;
    const qty = free?.buy_qty ?? (half ? half.buy_qty + half.get_qty : 1);
    // The offer in its own words, as her customer reads it on the card (the owner, 17 December 2026).
    const badge = free
      ? free.kind === "bundle"
        ? free.buy_qty + " + " + free.get_qty
        : free.gift_name.length <= 14
          ? `معه هدية: ${free.gift_name}`
          : "معه هدية" // a badge stays a short tag
      : half
        ? dealLabel(half)
        : discount
          ? discount.discount_type === "percent"
            ? `خصم ${discount.discount_value}%`
            : discountLabel(discount)
          : "";
    add(p.id, p.name, free?.kind === "gift" ? "هدايا" : offer ? "عروض" : "منتجات", [{ p, qty }], offer?.id ?? null, badge);
  }
  for (const combo of readCombos(c.combos, now)) {
    const parts = combo.parts.flatMap(({ product_id, qty }) => {
      const p = byId.get(product_id);
      return p ? [{ p, qty }] : [];
    });
    if (parts.length === combo.parts.length && parts.length <= 4)
      add("combo:" + combo.id, combo.title, "باقات", parts, combo.id, "باقة");
  }
  return subjects;
}
export function templateDefaults(t: Template) {
  return { template: t.id, revision: t.revision, layout: t.spec.layout, theme: t.spec.theme, font: t.spec.font, phrase: 0, plate: -1 };
}
export function createDraft(s: Subject, profits: Record<string, number>): Draft {
  return {
    id: Date.now().toString(36),
    subject: s.key,
    offer: s.offer,
    ...templateDefaults(s.templates[0]),
    cta: 0,
    scale: 1,
    prices: true,
    savings: true,
    format: 0,
    delivery: null,
    amounts: s.parts.map(({ p }) => String(Math.max(0, Math.min(p.max_profit, profits[p.id] ?? 0)))),
  };
}
export function packet(d: Draft, s: Subject) {
  if (d.offer !== s.offer) throw Error("تغيّر العرض منذ آخر حفظ. اختاريه من الكتالوج مجدداً.");
  const items: Item[] = [];
  for (const [i, { p, qty }] of s.parts.entries()) {
    const { line, problem } = purchasePreview(p, qty, d.amounts[i] ?? "");
    if (!line) throw Error(problem);
    items.push({ product_id: line.product_id, profit: line.profit, qty: line.qty });
  }
  return { p_id: d.template, p_revision: d.revision, p_items: items, p_offer: s.offer, p_delivery: deliveryValue(d.delivery) };
}
export function words(t: Template, s?: Subject) {
  if (t.spec.phrases.length) return t.spec.phrases;
  return t.spec.collection === "library" && s ? [...direction(s.category, s.campaign).titles, ...phrases] : phrases;
}
export function art(c: Catalog, s: Subject, d: Draft, t: Template, q: Quote | null, signature: string, logo?: string) {
  const grouped = new Map<string, { name: string; qty: number; image: string; framed: boolean }>();
  for (const x of q?.items ?? []) {
    const prev = grouped.get(x.product_id);
    grouped.set(x.product_id, { name: x.name, qty: (prev?.qty ?? 0) + x.qty, image: x.image ?? "", framed: x.cutout !== true });
  }
  // A gift belongs after its paid product, regardless of the order of checkout lines.
  const rows = [...grouped]
    .sort(([left], [right]) => Number(!s.parts.some((x) => x.p.id === left)) - Number(!s.parts.some((x) => x.p.id === right)))
    .map(([, r]) => r);
  const detail = rows.length ? rows.map((r) => (r.qty > 1 ? r.qty + " × " : "") + r.name).join("  +  ") : s.title;
  const images = q
    ? rows.flatMap((r) => Array(rows.length === 1 ? Math.min(r.qty, 3) : 1).fill(r.image) as string[])
    : t.spec.photo
      ? [t.spec.photo]
      : s.pictures;
  const saving = q && d.prices && d.savings ? quoteSavings(q, c) : 0;
  const free = q?.items.filter((x) => x.offer.role === "free").reduce((n, x) => n + x.qty, 0) ?? 0;
  const count = q?.items.reduce((n, x) => n + x.qty, 0) ?? 0;
  const badge = free
    ? s.campaign === "gift"
      ? free === 1
        ? "هدية مع الطلب"
        : free + " مجاناً"
      : "‎" + (count - free) + " + " + free
    : t.spec.badge || s.badge;
  const delivery = q && d.prices ? "شامل التوصيل" : "";
  const expiry = q?.expires ? "حتى " + formatDate(q.expires) : "";
  const note = [delivery, expiry].filter(Boolean).join("  ·  ");
  const choices = words(t, s);
  const headline = choices[d.phrase] ?? choices[0];
  const style = t.spec.collection === "library" && !t.spec.background ? direction(s.category, s.campaign) : undefined;
  if (style && t.spec.gallery && d.plate != null && sets[d.plate]) style.plate = d.plate;
  const a: Artwork = {
    theme: t.spec.gallery ? d.theme : t.spec.theme,
    layout: t.spec.gallery ? d.layout : t.spec.layout,
    font: t.spec.gallery ? d.font : t.spec.font,
    images: images.filter(Boolean),
    direction: style,
    framed: rows.length === 1 ? images.map(() => rows[0].framed) : rows.map((row) => row.framed),
    logo,
    background: t.spec.background,
    scale: d.scale,
    badge,
    headline,
    detail,
    signature,
    note,
    price: q && d.prices ? formatMoney(q.amount) : "",
    previous: q && saving > 0 ? formatMoney(q.amount + saving) : "",
    saving: saving > 0 ? "وفّري " + formatMoney(saving) : "",
    cta: actions[d.cta],
    secondary: expiry || delivery ? "" : "حسب التوفّر",
  };
  const caption = [
    headline,
    detail,
    free ? "منها " + free + " مجاناً" : badge,
    a.price ? "الإجمالي " + a.price + " شامل التوصيل" : "",
    a.saving,
    expiry,
    a.cta,
    signature,
  ]
    .filter(Boolean)
    .join("\n");
  return { a, caption, complete: !!q && images.length > 0 && images.every((url) => url.startsWith("https://")) && rows.length <= 4 };
}
export function saveDraft(lib: Library, d: Draft) {
  return { ...lib, drafts: [d, ...lib.drafts.filter((x) => x.id !== d.id)].slice(0, 60) };
}
