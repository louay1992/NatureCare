import {Count} from "../../design/interaction/Count";
import { usePriceRules, usePriceCheck } from "../storefront/PriceAdvice";
import { assess } from "../storefront/priceGuidance";
import {PointCampaign} from "../storefront/PointCampaign";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftRight, ChevronLeft, CircleCheck, Heart, Minus, Plus, PackageCheck, PackageMinus, Share2, ShoppingBag, SlidersHorizontal, Tags, Timer, Truck } from "lucide-react-native";
import { Landing, ClearanceNote, DealPanel, DeliveryTag, FreeOfferPanel, OfferPanel, availabilityBadge, OfferPrice, KeyboardRoom, OptionPicker, PumpCounter, deliveryNote, offerTagColors, useReduceMotion, useUITheme } from "@naturecare/ui";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { useKitHaptics } from "../../design/Feedback";
import { pieces } from "../storefront/stockWords";
import Animated, { LinearTransition } from "react-native-reanimated";
import { EASE_IN_OUT } from "../../design/motion";
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Banner, Button, Txt } from "../../design/kit";
import { productStackedAction } from "../../design/webLayout";
import { BrandIcon } from "../../design/icons";
import { font, radius, space } from "../../design/tokens";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { saleRelations } from "../storefront/needs";
import { useCollection } from "../collection/CollectionContext";
import { useCollectionPalette } from "../collection/collectionPalette";
import { productMedia } from "../storefront/media";
import { useAvailabilityCatalogue } from "../storefront/availabilityService";
import { SellHelper } from "./SellHelper";
import { formatMoney, formatAmount } from "../../design/format";
import type { Catalog, Item, Product } from "../model";
import { Photo, coverOf } from "../parts";
import { productDeckHeight, stackedProductAction } from "../storefront/productLayout";
import { Sheet, rtlRow, windowFrame } from "../storefront/controls";
import { KeyboardFocus, type FieldRef } from "../../design/KeyboardFocus";
import { restingScroll, revealTarget } from "../storefront/keyboardRoom";
import { restingOffset } from "../storefront/viewMemory";
import { nameKind, nameUnderHeader } from "../storefront/productName";
import { measureList, useKeyboardRoom } from "../storefront/useKeyboardRoom";
import { RankingTags } from "../storefront/cards";
import { ProductAvailability } from "../storefront/AvailabilityParts";
import { clearanceOf, productDelivery, productHalf } from "../storefront/dealOffers";
import { rankingTags } from "../storefront/catalogue";
import { ProductShare } from "./ProductShare";
import { Gallery, QuickZoom } from "../storefront/Gallery";
import { ItemConnected, type PricingAccount } from "../pricing/ItemConnected";
import { PriceCard } from "../storefront/PriceCard";
import { type PriceDisplay } from "../storefront/pricing";
import { useOfferTime } from "../storefront/useHomeRails";
import { expiredDiscount, liveOffer, offerLimitNote, offerPrefill, offerQty, priceRefreshMessage } from "../storefront/offers";
import { keepOfferChoice, linePreview, productFree } from "../storefront/freeOffers";
import { FreeOfferBlock, freeNotes } from "../storefront/FreeOfferParts";
import { familyOptions, initialOption, optionAvailable, optionDoc, optionSwatch, outNotice, unavailableNote } from "../storefront/options";

// «عرض السلة» arrives after the add button's tick (plan 009): it rises 6pt and fades in once the confirmation has
// landed, and the column grows to make room instead of jumping. With reduced motion it only fades.
const CART_ENTER = { from: { y: 6 }, ms: 200, gentle: true } as const;
const ACTION_GROW = LinearTransition.duration(220).easing(EASE_IN_OUT);

export type CartOrigin = { x: number; y: number; size: number; uri?: string };
/** What the page keeps for Back: the open sections (`expanded`: the description, kept for older memories) and the scroll. */
export type ProductViewMemory = { expanded: boolean; offset: number; sections?: string[] };

/** The input being typed in. React Native has currentlyFocusedInput; react-native-web only currentlyFocusedField. */
function focusedInput(): unknown {
  const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
  return state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.() ?? null;
}

function usePurchase(product: Product, current: Item | undefined, remembered: number | undefined, save: (item: Item, origin?: CartOrigin) => void, out = false, hidden = false, initialPaid?: number, fromQuick = false) {
  const openingQty = initialPaid && Number.isInteger(initialPaid) && initialPaid > 0 ? initialPaid : undefined;
  const [qty, setQty] = useState(fromQuick && openingQty ? openingQty : current?.qty ?? openingQty ?? 1);
  const [entered, setProfit] = useState<string>();
  // On an offer, a saved profit above the offer's lower cap starts at the cap, and the field says why (offers.ts).
  const now = useOfferTime();
  const prefill = offerPrefill(product, remembered, now);
  const profit = entered ?? String(current?.profit ?? prefill.amount ?? (remembered != null && remembered <= product.max_profit ? remembered : 0));
  const clampNote = entered == null && current == null ? prefill.note : "";
  const submitted = useRef(false);
  const source = useRef<React.ComponentRef<typeof View>>(null);
  const [submitError, setSubmitError] = useState("");
  const [saved, setSaved] = useState("");
  // She changed the quantity here: free pieces that appear now play their arrival (not those already there on open).
  const [touched, setTouched] = useState(false);
  // Each option restores its own cart or saved amount.
  // Adjusted while rendering (React's pattern for state that follows a prop), not in an effect.
  const [shownId, setShownId] = useState(product.id);
  if (shownId !== product.id) {
    setShownId(product.id);
    setSubmitError(""); setSaved("");
    setProfit(undefined); setQty(current?.qty ?? 1);
  }
  useEffect(() => { submitted.current = false; }, [product.id]);
  // A free-piece offer (phase 5): the paid pieces of a bundle are a normal sale with her profit (owner, 7 December 2026);
  // a line she sells without the offer in the cart keeps that choice when saved again here.
  const preview = linePreview(product, qty, profit, current?.offer === false, now);
  const rules = usePriceRules();
  const check = usePriceCheck([product.id, product.price, preview.unit, profit, qty, out].join("|"), hidden);
  const confirm = (action: () => void) => {
    const price = preview.unit != null && preview.line ? preview.unit - preview.line.profit : product.price;
    check.check([assess(rules, { ...product, price }, preview.line?.profit)], action);
  };
  function submit() {
    if (!preview.line || submitted.current || out) return;
    submitted.current = true;
    const item = keepOfferChoice(current, preview.line);
    function finish(origin?: CartOrigin) {
      try {
        save(item, origin);
        setSaved(current ? "حُفظ تعديل السلة" : "أُضيف إلى السلة");
        Keyboard.dismiss();
      } catch (e) {
        submitted.current = false;
        setSubmitError((e as Error).message);
      }
    }
    if (!source.current) { finish(); return; }
    source.current.measureInWindow((x, y, width, height) => {
      if (width <= 0 || height <= 0) { finish(); return; }
      const size = Math.min(64, width, height);
      finish({ x: x + (width - size) / 2, y: y + (height - size) / 2, size, uri: coverOf(product) });
    });
  }
  return {
    qty, profit, explicit: entered != null || current != null || prefill.amount != null || (remembered != null && remembered <= product.max_profit), preview, removed: current?.offer === false, submitError, confirm, modal: check.modal, submit: () => confirm(submit), source, saved, clampNote, touched,
    setQty: (value: number) => { submitted.current = false; setQty(value); setTouched(true); setSubmitError(""); setSaved(""); },
    setProfit: (value: string) => { submitted.current = false; setProfit(value); setSubmitError(""); setSaved(""); },
  };
}

type Purchase = Omit<ReturnType<typeof usePurchase>, "source">;

/** A family's option (product options, phase 3): the one chosen drives the images, the stock and the cart line (the
 *  option's own id, «العنوان · القيمة»). A single product is its own «option». */
function useOption(card: Product, cart: Item[] | undefined, current: Item | undefined, pricing?: PricingAccount, initialOptionId?: string) {
  const options = familyOptions(card);
  const [chosen, setChosen] = useState(() => options.find((o) => o.id === initialOptionId && optionAvailable(o))?.id ?? initialOption(card, new Set((cart ?? []).map((i) => i.product_id)))?.id);
  const changed = useRef(false);
  const option = options.find((o) => o.id === chosen);
  const availability = useAvailabilityCatalogue();
  const active = option ? optionDoc(card, option) : card;
  return {
    options, chosen, active, changed,
    line: option ? cart?.find((i) => i.product_id === option.id) : current,
    out: (!!option && !optionAvailable(option)) || !!availabilityBadge(availability?.products[active.id])?.blocked,
    choose: (id: string) => {
      if (id === chosen) return;
      const go = () => { changed.current = true; setChosen(id); };
      if (!pricing?.guard.current?.(go)) go();
    },
  };
}

/** The picker itself: colours when the options have them, else words; the dimmed ones say why. */
function OptionChoice({ card, pick }: { card: Product; pick: ReturnType<typeof useOption> }) {
  if (pick.options.length < 2 || !card.family) return null;
  return (
    <OptionPicker testID="product-options" name={card.family.option_name} value={pick.chosen} onChange={pick.choose} note={unavailableNote(pick.options)}
      options={pick.options.map((o) => ({ id: o.id, label: o.option_value, swatch: optionSwatch(o), disabled: !optionAvailable(o) }))} />
  );
}

type SalesProps = {
  product: Product;
  current?: Item;
  /** The cart, so a family's screen finds the chosen option's line. */
  cart?: Item[];
  save: (item: Item, origin?: CartOrigin) => void;
  hideAmounts: boolean;
  priceDisplay: PriceDisplay;
  profitMap?: Record<string, number>;
  remembered?: number;
  savedPrice?: PricingAccount;
  refreshPrice: () => void;
};

function QuantityControl({ value, max, change }: { value: number; max: number; change: (n: number) => void }) {
  const color = useCollectionPalette();
  const adjust = (delta: number) => change(Math.max(1, Math.min(max, value + delta)));
  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel="الكمية" accessibilityValue={{ min: 1, max, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => adjust(e.nativeEvent.actionName === "increment" ? 1 : -1)}
      style={[rtlRow, { backgroundColor: color.brandSoft, borderRadius: 14 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="زيادة الكمية" accessibilityState={{ disabled: value >= max }}
        disabled={value >= max} onPress={() => adjust(1)}
        style={({ pressed }) => [quantityButton, { opacity: value >= max ? 0.4 : pressed ? 0.65 : 1 }]}>
        <Plus size={19} color={color.brand} />
      </Pressable>
      <Landing ms={200} from={{ y: 4 }} start={0.45}>
        <Count><Txt numeric kind="heading" style={{ minWidth: 31, textAlign: "center", color: color.brand }}>{value}</Txt></Count>
      </Landing>
      <Pressable accessibilityRole="button" accessibilityLabel="إنقاص الكمية" accessibilityState={{ disabled: value <= 1 }}
        disabled={value <= 1} onPress={() => adjust(-1)}
        style={({ pressed }) => [quantityButton, { opacity: value <= 1 ? 0.4 : pressed ? 0.65 : 1 }]}>
        <Minus size={19} color={color.brand} />
      </Pressable>
    </View>
  );
}
const quantityButton = { width: 44, height: 44, alignItems: "center", justifyContent: "center" } as const;

function Terms({ product, hideAmounts, purchase, savedPrice, refreshPrice }: { product: Product; hideAmounts: boolean; purchase: Purchase; savedPrice: SalesProps["savedPrice"]; refreshPrice: () => void }) {
  const styles = useStyles();
  const color = useCollectionPalette();
  const now = useOfferTime();
  if (expiredDiscount(product, now)) return <Banner tone="warning" message={priceRefreshMessage} action={{ title: "تحديث السعر", onPress: refreshPrice }} />;
  // The most one order may take: the product's limit, the offer's per-order limit and the pieces left of the offer.
  const limit = offerQty(product, now);
  const max = limit.max;
  const { line, unit, problem, free } = purchase.preview;
  const deal = liveOffer(product, now);
  const bundle = !!free?.bundle;
  const quantityInvalid = purchase.qty > max;
  const paidBase = (purchase.removed || bundle || (!line && linePreview(product,purchase.qty,"0",purchase.removed,now).free?.bundle))
    ? deal?.regular ?? product.price : product.price;
  const quantity = <View style={styles.quantity}>
    <View style={styles.flex}>
      <View style={[rtlRow, {gap:5,flexWrap:"wrap"}]}>
        <Txt kind="small" style={styles.bold}>الكمية</Txt>
        {limit.by !== "product" ? <Txt kind="caption" tone="warning" testID="offer-limit">{offerLimitNote(limit)}</Txt>
          : product.max_order_qty != null && <Txt kind="caption" tone="soft">حتى {max} لكل طلب</Txt>}
        {(!deal || bundle) && !!product.marketer_points && <Txt kind="caption" tone="gold">{product.marketer_points * purchase.qty} نقطة</Txt>}
      </View>
      {quantityInvalid && <Txt kind="caption" tone="danger">خفّضي الكمية إلى الحد الحالي للطلب.</Txt>}
      {!hideAmounts && line && <View style={[rtlRow,{gap:4,flexWrap:"wrap"}]}>
        <Txt kind="caption" tone="soft">ربحكِ للكمية</Txt>
        <PumpCounter testID="profit-total" value={line.profit * line.qty} color={color.brand} size={13} pace="brisk" />
      </View>}
    </View>
    <QuantityControl value={purchase.qty} max={max} change={purchase.setQty} />
  </View>;
  const priceProps={product,qty:purchase.qty,value:purchase.profit,onChange:purchase.setProfit,
    preview:{unit,profit:line?.profit,total:purchase.preview.total,problem},inCart:!!purchase.saved,hideAmounts,
    note:purchase.clampNote,paidBase,quantityInvalid};
  return (
    <>
      {purchase.modal}
      {free && <FreeOfferBlock free={free} arrive={purchase.touched} testID="product-free" />}
      {bundle && <Txt kind="caption" tone="soft" testID="free-normal-sale">القطع المدفوعة بيع عادي بربحك ونقاطها، والقطع المجانية بلا ربح.</Txt>}
      {!!deal && !bundle && <Txt kind="caption" tone="soft" testID="offer-no-points">لا نقاط على منتجات العروض.</Txt>}
      {savedPrice ? <ItemConnected key={savedPrice.owner+product.id} {...priceProps} account={savedPrice}>{quantity}</ItemConnected>
        : <PriceCard key={product.id} {...priceProps}>{quantity}</PriceCard>}
    </>
  );
}

/** The action bar's figure: the customer's total for every piece, before delivery, rolling with the price card. */
function ActionTotal({ total, unit, qty, inline }: { total?: number; unit?: number; qty: number;
  /** Above a full-width add (a narrow phone or large text): the words and the figure share one line. */
  inline?: boolean }) {
  const color = useCollectionPalette();
  const textScale = useTextScale();
  const figure = total == null
    ? <Txt kind="heading" tone="brand">—</Txt>
    : <PumpCounter testID="action-total" value={total} color={color.brand} size={formatAmount(total).length > 9 ? 14 : 17} pace="brisk" accessible={false}
        style={inline ? undefined : { alignSelf: "flex-end" }} />;
  const label = <Txt kind="caption" tone="soft" numberOfLines={1} testID="delivery-note" accessibilityHint="أجرة التوصيل تُحسب عند المراجعة">قبل التوصيل</Txt>;
  const perPiece = inline && qty > 1 && unit != null
    ? <Txt kind="caption" tone="soft" testID="action-pieces" numberOfLines={1} style={{ fontSize: Math.round(12 * Math.min(textScale, 1.2)) }}>
        {qty} × {formatAmount(unit)}</Txt>
    : null;
  return (
    <View accessible testID="action-summary" style={inline ? { ...rtlRow, alignItems: "center", justifyContent: "space-between", gap: space.sm } : undefined}
      accessibilityLabel={total == null ? "إجمالي المنتجات للزبون غير متاح حتى يصح الربح"
      : `إجمالي المنتجات للزبون ${formatMoney(total)}${qty > 1 && unit != null ? `، ${pieces(qty)} بسعر ${formatMoney(unit)} للقطعة` : ""}، قبل أجرة التوصيل`}>
      {inline ? <><View style={{ flexShrink: 1 }}>{label}{perPiece}</View>{figure}</> : <>{label}{figure}{perPiece}</>}
    </View>
  );
}

export function QuickProduct({ product: card, current: cardLine, cart, save, hideAmounts, catalog, openDetail, settings, initialPaid, initialOptionId, remembered: fallbackProfit, savedPrice, profitMap, refreshPrice, close, openCart, closeRef }: SalesProps & { catalog?:Catalog; openDetail?:(card:Product,optionId:string,qty:number)=>void; settings?:()=>void; initialPaid?:number; initialOptionId?: string; close: () => void; openCart: () => void;
  /** Receives the sheet's animated close: the catalogue's entry closes it after a save, then flies the card to the cart. */
  closeRef?: React.MutableRefObject<(() => void) | null> }) {
  const styles = useStyles();
  const color = useCollectionPalette();
  const pick = useOption(card, cart, cardLine, savedPrice, initialOptionId);
  const product = pick.active, current = pick.line;
  const remembered = profitMap ? profitMap[product.id] : fallbackProfit;
  const { source, ...purchase } = usePurchase(product, current, remembered, save, pick.out, hideAmounts,initialPaid);
  const collection = useCollection();
  const frame = collection?.frame(product.id) ?? 0;
  const shown = productMedia(product)[frame];
  const photo = shown?.kind==="image" ? shown.url : coverOf(product);
  const category = catalog?.categories.find(c=>c.id===card.category_id)?.name;
  const width = useWindowDimensions().width, scale = useTextScale();
  const stacked = width<340 || scale>1.2;
  const expand = () => {
    if (!openDetail) return;
    const go = () => openDetail(card, product.id, purchase.qty);
    if (!savedPrice?.guard.current?.(go)) go();
  };
  return (
    <Sheet collectionHeader={{ action: settings ? { icon: SlidersHorizontal, label: "تفضيلات العرض", press: () => { Keyboard.dismiss(); settings(); } } : undefined }}
      title={current ? "تعديل المنتج في السلة" : "الكمية والربح"} onClose={close} closeRef={closeRef}
      holdClose={() => !!savedPrice?.guard.current?.(() => closeRef?.current ? closeRef.current() : close())} footer={<>
      <View style={[styles.actionRow,stacked&&styles.stackedAction]}>
        {!hideAmounts && <View style={!stacked&&styles.actionTotal}><ActionTotal total={purchase.preview.total} unit={purchase.preview.unit} qty={purchase.qty} inline={stacked}/></View>}
        <View style={!stacked&&styles.actionButton}>
          <Button title={pick.out ? "نفد حالياً" : purchase.saved || (current ? "تحديث السلة" : "أضيفي إلى السلة")} completed={!!purchase.saved}
            disabled={!purchase.preview.line || pick.out} style={{backgroundColor:color.brand,borderRadius:17}} onPress={purchase.submit} />
        </View>
      </View>
      {!!purchase.saved && <Button title="عرض السلة" variant="secondary" onPress={openCart} />}
    </>}>
      <View style={[styles.quickTitle,{padding:0,paddingBottom:12,borderBottomWidth:1,borderRadius:0,borderBottomColor:color.line,backgroundColor:color.surface}]}>
        <View ref={source} collapsable={false} style={{width:90}}>
          <Landing key={product.id} ms={220} play={pick.changed.current}>
            <QuickZoom product={product}><Photo product={frame ? undefined : product} uri={photo} label={product.name} height={90} /></QuickZoom>
          </Landing>
        </View>
        <View style={styles.flex}>
          {!!category && <Txt kind="caption" tone="soft">{category}</Txt>}
          <Txt style={styles.bold} numberOfLines={2}>{card.name}</Txt>
          {openDetail && <Pressable onPress={expand} accessibilityRole="button" accessibilityLabel="تفاصيل المنتج"
            style={({pressed})=>[rtlRow,{gap:4,minHeight:38,opacity:pressed?.68:1}]}>
            <Txt kind="small" style={[styles.bold,{color:color.brand}]}>تفاصيل المنتج</Txt>
            <ChevronLeft size={16} color={color.brand}/>
          </Pressable>}
        </View>
      </View>
      <OptionChoice card={card} pick={pick} />
      {catalog && <ProductAvailability product={product} catalog={catalog} qty={purchase.qty}/>}
      {pick.out && <Banner tone="warning" message={outNotice(pick.options)} />}
      <Terms product={product} purchase={purchase} hideAmounts={hideAmounts} savedPrice={savedPrice} refreshPrice={refreshPrice} />
      {!!purchase.submitError && <Banner tone="danger" message={purchase.submitError} />}
    </Sheet>
  );
}

export function ProductScreen({ product: card, current: cardLine, cart, save, hideAmounts, remembered: fallbackProfit, savedPrice, profitMap, refreshPrice, category, favorite, toggleFavorite, related: approved, sameCategory, open, memory, rememberView, openCart, nameShown, catalog, onStudio, askAssistant, expanded }: SalesProps & {
  expanded?: React.MutableRefObject<{cardId: string; optionId: string; qty: number} | null>;
  askAssistant?: (id: string) => React.ReactNode;
  onStudio?: (id: string, profit: string) => void;
  memory?: ProductViewMemory;
  rememberView?: (value: ProductViewMemory) => void;
  openCart: () => void;
  category?: string;
  favorite: boolean;
  toggleFavorite: () => void;
  related: { complements: Product[]; alternatives: Product[] };
  sameCategory: Product[];
  open: (product: Product) => void;
  /** Told when the page's name scrolls under the header (true) or back into view (false): the header then carries it. */
  nameShown?: (shown: boolean) => void;
  /** The governorates and areas for the availability check and «نبّهيني عند التوفّر» (server 20261213100000). */
  catalog?: Catalog;
}) {
  const styles = useStyles();
  const color = useCollectionPalette();
  const collection = useCollection();
  const reduced = useReduceMotion();
  // A family: the chosen option is the product shown and sold; the card keeps the title, the favourite and the links.
  const [opening] = useState(() => expanded?.current?.cardId === card.id ? expanded.current : null);
  useEffect(() => { if (expanded) expanded.current = null; }, [expanded]);
  const pick = useOption(card, cart, cardLine, savedPrice, opening?.optionId);
  const product = pick.active, current = pick.line;
  const remembered = profitMap ? profitMap[product.id] : fallbackProfit;
  const { source, ...purchase } = usePurchase(product, current, remembered, save, pick.out, hideAmounts, opening?.optionId === product.id ? opening.qty : undefined, !!opening);
  const [openSections, setOpenSections] = useState<string[]>(memory?.sections ?? (memory?.expanded ? ["about"] : []));
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastView = useRef<ProductViewMemory>(memory ?? { expanded: false, offset: 0 });
  const restored = useRef(false);
  const [sharing, setSharing] = useState<"assistant" | "card" | "no-price-card">();
  const shown = productMedia(product)[collection?.frame(product.id) ?? 0];
  const photo = shown?.kind === "image" ? shown.url : undefined;
  const closeSharing = () => setSharing(undefined);
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const appTextScale = useTextScale();
  // The web stacks at 360 px too: a 360 px phone in a browser has less room (its toolbar and scrollbar; design/webLayout).
  const stackedAction = stackedProductAction(width, fontScale * appTextScale) || productStackedAction(width, fontScale, Platform.OS);
  const height = Math.min(productDeckHeight(width, windowHeight, stackedAction),Math.round(width*.55));
  const base = product.description?.trim();
  const total = purchase.preview.total;
  // A time-limited discount: its block under the name, the regular price struck in the price bar, the lower cap.
  const now = useOfferTime();
  const related = saleRelations(card, approved, now, useAvailabilityCatalogue());
  const priceExpired = !!expiredDiscount(product, now);
  const deal = liveOffer(product, now);
  // A free-piece offer: its block (terms, her profit, the points) before the discount's.
  const free = productFree(product, now);
  // The owner's new offers (8 December 2026): the half-price piece (its block, with what this quantity takes), free
  // delivery (a tag and a line under the price) and a clearance's pieces left with its governorates.
  const half = productHalf(product, now);
  const theme = useUITheme();
  const kitHaptic = useKitHaptics();
  const delivery = productDelivery(product, now);
  const clearance = clearanceOf(product, now);
  const [ended, setEnded] = useState("");
  const offerIcons = {
    clock: (ink: string) => <Timer size={15} color={ink} strokeWidth={2} aria-hidden />,
    stock: (ink: string) => <PackageMinus size={15} color={ink} strokeWidth={2} aria-hidden />,
    limit: (ink: string) => <PackageCheck size={15} color={ink} strokeWidth={2} aria-hidden />,
  };

  // ---- Keyboard ------------------------------------------------------------------------------------------------
  // The page keeps its full height under the keyboard (edge-to-edge Android, and iOS: see keyboardRoom.ts), so without
  // this the keyboard covered the action bar («أضيفي إلى السلة») and, low on the screen, the profit field itself. The
  // page pads its own foot by the part the keyboard covers, so the list shortens and the action bar sits on the
  // keyboard; then the field being typed in is scrolled just enough to stay above it. Not a KeyboardAvoidingView: on a
  // page it froze its height at the first layout and left an empty band once the keyboard closed (ComposerFrame).
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  // The list's offset as last reported (scroll, drag end, momentum end): only a fallback where the list's content view
  // cannot be measured (measureList); the reveal and the resting scroll read the offset from their own measurement.
  const offset = useRef(0);
  // The list's height as last laid out, to tell when it grew (the keyboard's room given back).
  const listHeight = useRef(0);
  // The first web layout may be shorter than the saved position plus the
  // viewport. Retry while the lower sections settle, unless she scrolls away.
  const restoreTarget = useRef(Platform.OS === "web" ? memory?.offset ?? 0 : 0);
  // The whole field that asked on focus (label, box, error line): what must stay in view, not only its input.
  const field = useRef<FieldRef | undefined>(undefined);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const revealDue = useRef(0);
  const still = useRef(reduced);
  useEffect(() => { still.current = reduced; }, [reduced]);
  const reveal = useCallback((target?: FieldRef, delay = 160) => {
    // The web's reveal is KeyboardRoom's (pageFrame), which knows the browser's keyboard: two scrolls would race.
    if (Platform.OS === "web") return;
    if (target) field.current = target;
    // A focus and a keyboard opening ask within a few milliseconds of each other: the later deadline wins, so the list
    // is measured once the keyboard's room has been laid out, not halfway.
    const due = Math.max(Date.now() + delay, revealTimer.current ? revealDue.current : 0);
    revealDue.current = due;
    clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => {
      revealTimer.current = undefined;
      const list = scroll.current;
      if (!list) return;
      const place = (node: unknown) => measureList(list, offset.current, (view) => windowFrame(node, (_x, top, _w, height) => {
        const y = revealTarget({ ...view, top, height, margin: space.md });
        // With reduced motion the field is brought into view at once.
        if (y != null) list.scrollTo({ y, animated: !still.current });
      }));
      const asked = field.current?.current;
      if (asked) { place(asked); return; }
      // No field asked (an input still focused after the keyboard was closed with Back, then tapped again: no new
      // focus event): the focused input itself, as the sheet does, but only one inside this page's list (measureLayout
      // fails for any other), so a keyboard opened by a layer over the page never scrolls it.
      if (Platform.OS === "web" || !Keyboard.isVisible()) return;
      const input = focusedInput() as { measureLayout?: (to: unknown, ok: () => void, fail: () => void) => void } | null;
      const inner = list.getInnerViewRef?.();
      if (input?.measureLayout && inner) input.measureLayout(inner, () => place(input), () => {});
    }, Math.max(0, due - Date.now()));
  }, []);
  const room = useCallback((delay: number, open: boolean) => {
    if (open) { reveal(undefined, delay); return; }
    // Closed: nothing to reveal. The list growing back is handled where it is laid out (settle, below), since only iOS
    // needs it. The field asks again on its next focus, so a keyboard opened later by something else never brings this
    // one back.
    clearTimeout(revealTimer.current);
    revealTimer.current = undefined;
    field.current = undefined;
  }, [reveal]);
  const { inset } = useKeyboardRoom(frame, room);
  useEffect(() => () => clearTimeout(revealTimer.current), []);
  // The list grew (the keyboard closed and the padding went back to 0, or the error line under it went away): a list
  // left at its foot is pulled back to its new end, or iOS would keep showing an empty band where the keyboard was
  // (restingScroll; Android clamps by itself, so there this finds nothing to do). Run from the list's own onLayout, at
  // the commit that grows it, so on iOS the scroll glides alongside the keyboard's LayoutAnimation instead of after it.
  const settle = useCallback((height: number) => {
    const grew = listHeight.current > 0 && height > listHeight.current + 1;
    listHeight.current = height;
    const list = scroll.current;
    if (!grew || !list) return;
    measureList(list, offset.current, (view) => {
      const y = restingScroll(view);
      if (y != null) list.scrollTo({ y, animated: !still.current });
    });
  }, []);
  // The name's bottom edge in the scrolled content (the title block's top + the name's bottom within it), and whether
  // the header carries it now. Told only when that changes, so scrolling redraws nothing.
  const titleTop = useRef(0), nameEnd = useRef(0), nameAway = useRef(false);
  const passName = (at: number) => {
    const away = nameUnderHeader(at, titleTop.current + nameEnd.current);
    if (away === nameAway.current) return;
    nameAway.current = away;
    nameShown?.(away);
  };
  // Another product (an option or a related one) starts with its name in the page; leaving the page gives the header back.
  useEffect(() => { nameAway.current = false; nameShown?.(false); }, [card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => nameShown?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Every place the list reports where it stands: a throttled scroll event, and the end of a drag and of a fling, which
  // Android reports only there (it drops scroll events within the throttle and sends no trailing one), so both the
  // fallback offset and the place remembered for Back are where the list really stopped.
  const tracked = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
    if (restoreTarget.current) {
      const { contentSize, layoutMeasurement } = event.nativeEvent;
      if (offset.current >= restoreTarget.current - 1 || offset.current + layoutMeasurement.height < contentSize.height - 1)
        restoreTarget.current = 0;
    }
    passName(offset.current);
    if (!restored.current) return;
    // Shell keeps this in a ref (viewMemory.ts), so reporting each event redraws nothing; the offset kept is never above
    // the top, so a bounce she leaves on is not restored as a page pulled down.
    lastView.current = { ...lastView.current, offset: restingOffset(event.nativeEvent.contentOffset.y) };
    rememberView?.(lastView.current);
  };

  const titleActions = (
    <View style={styles.titleActions}>
      <Pressable accessibilityRole="button" accessibilityLabel={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}
        accessibilityState={{ selected: favorite }} onPress={toggleFavorite}
        style={({ pressed }) => [styles.titleAction, pressed && styles.pressed]}>
        {({ pressed }) => <>
          <BrandIcon name="heart" size={18} color={color.brand} on={favorite} item={card.id} pressed={pressed}
            classic={{ draw: () => <Heart size={18} color={color.brand} fill={favorite ? color.brand : "none"} /> }} />
          <Txt kind="small" style={[styles.bold, { color: color.brand }]}>{favorite ? "في المفضلة" : "المفضلة"}</Txt>
        </>}
      </Pressable>
      <Pressable testID="open-sell-helper" accessibilityRole="button" onPress={() => setSharing("assistant")}
        style={({ pressed }) => [styles.titleAction, pressed && styles.pressed]}>
        <Share2 size={17} color={color.brand} />
        <Txt kind="small" style={[styles.bold, { color: color.brand }]}>مشاركة ومساعدة البيع</Txt>
      </Pressable>
    </View>
  );
  // The page's foot is padded by the part of it the keyboard covers: the list and the action bar end on the keyboard.
  // The padding sits inside this frame, so its outer box (what the keyboard is measured against) never changes.
  // The phones pad the page frame by the keyboard's overlap (useKeyboardRoom). The web (no keyboard events there) wraps it
  // in KeyboardRoom, which measures the browser's on-screen keyboard (visualViewport), pads the foot so «أضيفي إلى السلة»
  // rides on it, and keeps the focused field and the action in view (reveal); the page's own reveal-on-focus is then
  // left to it (reveal stands aside there), so two scrolls never race.
  const pageFrame = (children: React.ReactNode) => Platform.OS === "web"
    ? <KeyboardRoom reveal style={styles.page}>{children}</KeyboardRoom>
    : <View ref={frame} collapsable={false} style={[styles.page, { paddingBottom: inset }]}>{children}</View>;
  return pageFrame(<>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
        scrollEventThrottle={100} onScroll={tracked} onScrollEndDrag={tracked} onMomentumScrollEnd={tracked}
        onLayout={(event) => settle(event.nativeEvent.layout.height)} onContentSizeChange={(_, height) => {
          if (restoreTarget.current || (!restored.current && height >= lastView.current.offset)) {
            restored.current = true;
            scroll.current?.scrollTo({ y: restoreTarget.current || lastView.current.offset, animated: false });
          }
        }}>
        {/* The profit field asks to be revealed on focus (kit Field): this page answers by scrolling it above the keyboard. */}
        <KeyboardFocus.Provider value={reveal}>
        {/* The chosen option's pictures fade in over the last one's (220ms ease-out; at once with reduced motion). */}
        <Landing key={product.id} ms={220} play={pick.changed.current}>
          <Gallery product={product} height={height} originRef={source} />
        </Landing>
        <View style={styles.productTitle} onLayout={(e) => { titleTop.current = e.nativeEvent.layout.y; }}>
          {/* The category sits above the full-width name and the two actions sit below. */}
          {!!category && <Txt kind="caption" tone="soft" numberOfLines={1}>{category}</Txt>}
          <Txt kind={nameKind(card.name)} accessibilityRole="header" testID="product-name" selectable style={{fontSize:17*appTextScale,lineHeight:25*appTextScale,fontFamily:font.bold}}
            onLayout={(e) => { nameEnd.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height; passName(offset.current); }}>{card.name}</Txt>
          <RankingTags tags={rankingTags(product)} size="regular" delivery={!!delivery} style={styles.tags} />
          {titleActions}
          {!deal && !free && <PointCampaign product={product} qty={purchase.qty}/>}
          {!!product.summary && <Txt kind="small" tone="soft">{product.summary}</Txt>}
          {!!product.tags?.length && <Txt kind="caption" tone="faint">{product.tags.join(" · ")}</Txt>}
        </View>
        <OptionChoice card={card} pick={pick} />
        {/* Availability (server 20261213100000): the badge, the check at her governorate, «نبّهيني عند التوفّر». */}
        {catalog && <View style={styles.availability}><ProductAvailability product={product} catalog={catalog} qty={purchase.qty} /></View>}
        {pick.out && <Banner tone="warning" message={outNotice(pick.options)} />}
        {!!free && <FreeOfferPanel offer={free} notes={freeNotes(free, !!deal)} icons={offerIcons}
          onEnd={() => setEnded(`انتهى عرض «${free.title}»؛ لا قطع مجانية عند مراجعة الطلب.`)} />}
        {!!half && <DealPanel offer={half} qty={purchase.qty} voice="her" onHaptic={kitHaptic} icons={{ tag: <Tags size={13} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />, clock: offerIcons.clock,
          done: <CircleCheck size={16} color={theme.success} strokeWidth={2.4} aria-hidden /> }}
          notes={["القطعة المخفّضة بلا نقاط، وربحك فيها من سعرها المخفّض."]}
          onEnd={() => setEnded(`انتهى عرض «${half.title}»؛ تُحسب كل القطع بسعرها عند مراجعة الطلب.`)} />}
        {!!deal && <OfferPanel offer={deal.offer} onEnd={() => setEnded(`انتهى عرض «${deal.offer.title}»؛ يعود السعر العادي عند مراجعة الطلب.`)}
          icons={offerIcons} />}
        {!!clearance && <ClearanceNote remaining={clearance.remaining} total={clearance.total_limit} provinces={clearance.provinces}
          icon={(ink) => <PackageMinus size={15} color={ink} strokeWidth={2} aria-hidden />} />}
        {!!delivery && <View style={styles.deliveryLine} testID="product-delivery">
          <DeliveryTag icon={<Truck size={13} color={color.brand} strokeWidth={2.2} aria-hidden />} />
          <Txt kind="small" tone="soft" style={styles.flex}>{deliveryNote()}</Txt>
        </View>}
        {!!ended && <Banner tone="warning" message={ended} />}
        <Terms product={product} purchase={purchase} hideAmounts={hideAmounts} savedPrice={savedPrice} refreshPrice={refreshPrice} />
        {askAssistant?.(product.id)}
        <View style={[rtlRow, {gap: space.sm}]}>
          {collection && <View style={styles.flex}><Button small title="قارني" variant="ghost" icon={ArrowLeftRight} onPress={() => collection.compare(card)} /></View>}
          <View style={styles.flex}><Button small title="السلة" variant="ghost" icon={ShoppingBag} onPress={openCart} /></View>
        </View>
        {/* The approved warning stays in sight; the rest folds into light sections (the description shows its first lines). */}
        {!!product.warnings && <Banner tone="warning" message={product.warnings} />}
        <ProductExtras restoring={!!memory?.offset}>
        <View>
          {[
            { key: "about", title: "عن المنتج", content: base, preview: true },
            { key: "usage", title: "طريقة الاستخدام", content: product.usage?.trim(), preview: false },
            { key: "ingredients", title: "المكوّنات", content: product.ingredients?.trim(), preview: false },
          ].map(({ key, title, content, preview }) => !!content && (
            <Disclosure key={key} title={title} open={openSections.includes(key)} preview={preview ? content : undefined} testID={`product-section-${key}`}
              onToggle={() => {
                const next = openSections.includes(key) ? openSections.filter((k) => k !== key) : [...openSections, key];
                setOpenSections(next);
                lastView.current = { ...lastView.current, expanded: next.includes("about"), sections: next };
                rememberView?.(lastView.current);
              }}>
              <Txt tone="soft">{content}</Txt>
            </Disclosure>
          ))}
        </View>
        {[
          { title: "منتجات مكملة", items: related.complements },
          { title: "بدائل", items: related.alternatives },
          { title: "من نفس الصنف", items: sameCategory.filter((item) =>
            ![...approved.complements, ...approved.alternatives].some((existing) => existing.id === item.id)) },
        ].map(({ title, items }) => items.length > 0 && (
          <View key={title} style={styles.related}>
            <Txt kind="heading" accessibilityRole="header">{title}</Txt>
            {items.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={hideAmounts?item.name:relatedLabel(item, now)} accessibilityHint="يفتح تفاصيل المنتج"
                onPress={() => open(item)} style={({ pressed }) => [styles.quickTitle, pressed && styles.pressed]}>
                <View style={styles.quickImage}><Photo product={item} uri={coverOf(item)} label={item.name} height={64} /></View>
                <View style={styles.flex}>
                  <Txt kind="small" style={styles.bold} numberOfLines={2}>{item.name}</Txt>
                  {!hideAmounts && <RelatedPrice item={item} />}
                </View>
              </Pressable>
            ))}
          </View>
        ))}
        </ProductExtras>
        </KeyboardFocus.Provider>
      </ScrollView>
      {sharing === "assistant" && <Sheet title="ساعديني أبيع" collectionHeader={{}} onClose={closeSharing}>
        <SellHelper key={product.id} product={product} photo={photo} category={category} related={related} now={now}
          disabled={priceExpired || pick.out} hidden={hideAmounts} amount={purchase.explicit ? purchase.preview.line?.profit : undefined}
          apply={profit => { closeSharing(); purchase.setProfit(profit); }}
          card={withPrice => setSharing(withPrice ? "card" : "no-price-card")} open={item => { closeSharing(); open(item); }}
          studio={onStudio ? (id, value) => { closeSharing(); onStudio(id, value); } : undefined} />
      </Sheet>}
      {(sharing === "card" || sharing === "no-price-card") && !priceExpired && !pick.out && !hideAmounts && <ProductShare key={product.id} product={product} photo={photo}
        profit={sharing === "card" ? purchase.profit : undefined} remembered={remembered} close={closeSharing} back={() => setSharing("assistant")} />}
      {!!purchase.submitError && <Txt accessibilityRole="alert" accessibilityLiveRegion="polite" tone="danger" kind="small" style={styles.error}>{purchase.submitError}</Txt>}
      <View style={styles.action}>
        <View style={[styles.actionRow, stackedAction && styles.stackedAction]}>
          {!hideAmounts && <View style={!stackedAction && styles.actionTotal}>
            <ActionTotal total={total} unit={purchase.preview.unit} qty={purchase.qty} inline={stackedAction} />
          </View>}
          <Animated.View layout={reduced ? undefined : ACTION_GROW} style={!stackedAction && styles.actionButton}>
            <Button title={pick.out ? "نفد حالياً" : purchase.saved || (current ? "تحديث السلة" : "أضيفي إلى السلة")} completed={!!purchase.saved}
              disabled={!purchase.preview.line || pick.out} style={{backgroundColor:color.brand,borderRadius:17}} onPress={purchase.submit} testID="product-add" />
            {!!purchase.saved && <Landing {...CART_ENTER} delay={reduced ? 0 : 360}>
              <Button title="عرض السلة" variant="secondary" onPress={openCart} testID="product-open-cart" />
            </Landing>}
          </Animated.View>
        </View>

      </View>
  </>);
}

// Keep the gallery, purchase, and warnings in the opening commit. Let React
// mount the lower sections independently, except when restoring a scroll offset.
function ProductExtras({ restoring, children }: { restoring: boolean; children: React.ReactNode }) {
  const [ready, setReady] = useState(Platform.OS !== "web" || restoring);
  useEffect(() => {
    if (ready) return;
    const frame = requestAnimationFrame(() => React.startTransition(() => setReady(true)));
    return () => cancelAnimationFrame(frame);
  }, [ready]);
  return ready ? <>{children}</> : null;
}

/** A related product's row for a screen reader: one name with its price (and the price before an offer), not the photo's
 *  label and loose text read one by one. */
function relatedLabel(item: Product, now?: number) {
  if (expiredDiscount(item, now)) return `${item.name}، ${priceRefreshMessage}`;
  const deal = liveOffer(item, now);
  const before = deal?.regular != null ? `، السعر قبل العرض ${formatAmount(deal.regular)}` : "";
  return `${item.name}، ${formatMoney(item.price)}${before}`;
}

/** A related product's price: struck regular price and the offer's price when it has one. */
function RelatedPrice({ item }: { item: Product }) {
  const color = usePalette();
  const now = useOfferTime();
  if (expiredDiscount(item, now)) return <Txt kind="caption" tone="warning">{priceRefreshMessage}</Txt>;
  const deal = liveOffer(item, now);
  if (!deal) return <Txt kind="caption" tone="brand">{formatMoney(item.price)}</Txt>;
  return <OfferPrice size="compact" color={color.brand} amount={formatMoney(item.price)} regular={deal.regular == null ? undefined : formatAmount(deal.regular)} />;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: space.lg, gap: 8, backgroundColor: color.surface },
  productTitle: { gap: 2 },
  availability: { gap: space.xs },
  titleActions: { ...rtlRow, flexWrap: "wrap", gap: 4, justifyContent: "space-between", borderBottomWidth: 1, borderColor: color.line },
  titleAction: { ...rtlRow, gap: 5, minHeight: 44 },
  tags: { ...rtlRow, flexWrap: "wrap", gap: 6, marginVertical: 2 },
  deliveryLine: { ...rtlRow, gap: space.sm, alignItems: "center" },
  bold: { fontFamily: font.bold },
  quantity: { ...rtlRow, justifyContent: "space-between", gap: space.md, borderTopWidth:1,borderColor:color.line,paddingTop:10 },
  related: { gap: space.sm },
  quickImage: { width: 64 },
  quickTitle: { ...rtlRow, gap: space.md, padding: space.sm, backgroundColor: color.ivory, borderRadius: radius.md },
  // «عرض المزيد» and a related product answer the touch at once: the text grows, or the next product opens, a beat later.
  pressed: { opacity: 0.74 },
  error: { paddingHorizontal: space.lg, paddingVertical: space.xs, backgroundColor: color.dangerSoft },
  action: { paddingTop: space.md, paddingBottom: space.sm, paddingHorizontal: space.lg, gap: space.xs, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  actionRow: { ...rtlRow, gap: space.md, alignItems: "center" },
  stackedAction: { flexDirection: "column", alignItems: "stretch", gap: space.xs },
  actionTotal: { flex: 1 },
  actionButton: { flex: 1.55 },
}));
