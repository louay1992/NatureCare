// Every offer a customer meets, said the same way wherever it is drawn (the owner, 17 December 2026: «راجع كل طرق عرض
// العرض بجميع انواعها واجعلها واضحة ومفهومة ومثيرة للاهتمام من اول نظرة»): one short tag for the picture's corner and one
// line of terms under the price that says what she gets, in the words of the offer's own kind.
//   discount   «خصم 10%» · «وفّر 5,800 ل.س»
//   1+1…3+1    «1+1» · «اشترِ قطعة وخذ الثانية مجاناً»
//   gift       «معه هدية» · «مع كل قطعة، «منتج 2» هدية مجانية»
//   2+1 half   «2+1 بنصف السعر» · «اشترِ قطعتين وخذ الثالثة بنصف السعر»
//   delivery   «توصيل مجاني» · «توصيل مجاني لطلبك مع هذا المنتج»
// The tag stays on one line; the terms carry the whole meaning and are what a screen reader says.
import { freeNext, freeOfferLabel, freeOfferSpoken, freePieces, freeTerms, type FreeOffer } from "./freeOffer.ts";
import { dealLabel, dealNext, dealPieces, dealTerms, halfWords, type DealOffer } from "./deals.ts";

export type OfferPitchIcon = "percent" | "free" | "gift" | "half" | "truck";
export type OfferPitch = { label: string; spoken: string; terms: string; icon: OfferPitchIcon; tone: "deal" | "brand" };

/** A discount: its size, and what it saves on the piece when the price is known. */
export function discountPitch(d: { discount_type?: string | null; discount_value?: number | null }, saving: number | null,
  money: (n: number) => string): OfferPitch {
  const value = d.discount_value ?? 0;
  const label = d.discount_type === "percent" ? `خصم ${value}%` : `خصم ${money(value)}`;
  // A percent says what it saves in money; an amount already says it (the tag, the struck price), so its line says the
  // one thing they do not: it holds on every piece.
  const terms = saving == null || saving <= 0 ? "" : d.discount_type === "percent" ? `وفّر ${money(saving)}` : "الخصم على كل قطعة";
  return { label, spoken: [label, terms].filter(Boolean).join("، "), terms, icon: "percent", tone: "deal" };
}

/** A free piece of the product itself (1+1 to 3+1) or a gift of another product. */
export function freePitch(o: Pick<FreeOffer, "kind" | "buy_qty" | "get_qty" | "gift_name">): OfferPitch {
  return { label: freeOfferLabel(o), spoken: freeOfferSpoken(o), terms: freeTerms(o), icon: o.kind === "gift" ? "gift" : "free", tone: "deal" };
}

/** The next pieces at a lower price (NatureCare's «2+1 بنصف السعر»). */
export function halfPitch(o: Pick<DealOffer, "buy_qty" | "get_qty" | "discount_value">): OfferPitch {
  const terms = dealTerms(o as DealOffer);
  return { label: dealLabel(o as DealOffer), spoken: terms, terms, icon: "half", tone: "deal" };
}

/** Free delivery for an order that carries the product. */
export const deliveryPitch: OfferPitch = {
  label: "توصيل مجاني", spoken: "توصيل مجاني لطلبك مع هذا المنتج", terms: "توصيل مجاني لطلبك مع هذا المنتج", icon: "truck", tone: "brand",
};

// ---- Speaking to the customer from her cart ----------------------------------------------------------------------------
// The offer does not wait to be noticed (the owner, 17 December 2026): once a piece is chosen it says what is missing for
// the free piece, the gift or the lower price, and once it is reached, what comes with the order.
const ordinals = ["", "الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];
const missingWord = (k: number) => (k === 1 ? "قطعة واحدة" : k === 2 ? "قطعتين" : k <= 10 ? `${k} قطع` : `${k} قطعة`);
const piecesOf = (k: number) => (k === 2 ? "قطعتان" : k <= 10 ? `${k} قطع` : `${k} قطعة`);
const freeWord = (k: number) => (k === 1 ? "قطعة مجانية" : k === 2 ? "قطعتين مجانيتين" : k <= 10 ? `${k} قطع مجانية` : `${k} قطعة مجانية`);
const freeNom = (k: number) => (k === 2 ? "قطعتان مجانيتان" : k <= 10 ? `${k} قطع مجانية` : `${k} قطعة مجانية`);

export type NudgeOffer =
  | (Pick<FreeOffer, "kind" | "buy_qty" | "get_qty" | "gift_name"> & Partial<Pick<FreeOffer, "max_per_order" | "remaining">>)
  | ({ kind: "half" } & Pick<DealOffer, "buy_qty" | "get_qty" | "discount_value"> & Partial<Pick<DealOffer, "max_per_order" | "remaining">>);
export type OfferNudge = { text: string; reached: boolean };

/** What the offer says to the customer for `qty` pieces of its product: null before any piece is chosen. */
export function offerNudge(offer: NudgeOffer, qty: number): OfferNudge | null {
  if (!(qty > 0)) return null;
  if (offer.kind === "half") {
    const deal = offer as unknown as DealOffer;
    const now = dealPieces(deal, qty);
    if (now > 0) return { text: `${now === 1 ? "قطعة" : piecesOf(now)} ${halfWords(deal)} في طلبك`, reached: true };
    const next = dealNext(deal, qty);
    if (!next) return null;
    const what = offer.get_qty === 1 && offer.buy_qty + 1 < ordinals.length ? ordinals[offer.buy_qty + 1] : missingWord(next.gain);
    return { text: `أضف ${missingWord(next.missing)} لتأخذ ${what} ${halfWords(deal)}`, reached: false };
  }
  const now = freePieces(offer, qty);
  if (now > 0) {
    if (offer.kind === "bundle") return { text: `${now === 1 ? "تصلك قطعة مجانية" : `تصلك ${freeNom(now)}`} مع طلبك`, reached: true };
    return { text: now === 1 ? `يصلك «${offer.gift_name}» هدية مجانية مع طلبك` : `تصلك ${piecesOf(now)} من «${offer.gift_name}» هدية مجانية مع طلبك`, reached: true };
  }
  const next = freeNext(offer, qty);
  if (!next) return null;
  if (offer.kind === "bundle") {
    const at = offer.buy_qty + 1;
    return { text: offer.get_qty === 1 && at < ordinals.length ? `أضف ${missingWord(next.missing)} وخذ ${ordinals[at]} مجاناً`
      : `أضف ${missingWord(next.missing)} لتحصل على ${freeWord(next.gain)}`, reached: false };
  }
  const gift = next.gain === 1 ? `«${offer.gift_name}»` : `${missingWord(next.gain)} من «${offer.gift_name}»`;
  return { text: `أضف ${missingWord(next.missing)} لتحصل على ${gift} هدية مجانية`, reached: false };
}
