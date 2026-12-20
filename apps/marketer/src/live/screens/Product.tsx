import { usePriceRules, usePriceCheck } from "../storefront/PriceAdvice";
import { assess } from "../storefront/priceGuidance";
import {PointCampaign} from "../storefront/PointCampaign";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { BookmarkPlus, BookmarkX, CircleCheck, Gift, Heart, PackageCheck, PackageMinus, RefreshCw, Palette, Share2, Tags, Timer, Truck, type LucideIcon } from "lucide-react-native";
import { ClearanceNote, DealPanel, DeliveryTag, DiscountTag, FreeOfferPanel, FreeOfferTag, OfferPanel, OfferPrice, KeyboardRoom, OptionPicker, PumpCounter, deliveryNote, offerTagColors, useReduceMotion, useUITheme } from "@naturecare/ui";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { useKitHaptics } from "../../design/Feedback";
import { pieces } from "../storefront/stockWords";
import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
import { EASE_IN_OUT, EASE_OUT } from "../../design/motion";
import { ActivityIndicator, Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Banner, Button, Row, Txt } from "../../design/kit";
import { productStackedAction } from "../../design/webLayout";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { saleRelations } from "../storefront/needs";
import { useAvailabilityCatalogue } from "../storefront/availabilityService";
import { SellHelper } from "./SellHelper";
import { formatMoney, formatAmount } from "../../design/format";
import type { Catalog, Item, Product } from "../model";
import { Photo, Stepper, coverOf } from "../parts";
import { webUnpin } from "../web/unpinLayer";
import { productDeckHeight, stackedProductAction } from "../storefront/productLayout";
import { IconButton, Sheet, rtlRow, windowFrame } from "../storefront/controls";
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
import { Gallery } from "../storefront/Gallery";
import { PriceCard } from "../storefront/PriceCard";
import { customerPriceRange, type PriceDisplay } from "../storefront/pricing";
import { useOfferTime } from "../storefront/useHomeRails";
import { expiredDiscount, liveOffer, offerLimitNote, offerPrefill, offerQty, priceRefreshMessage } from "../storefront/offers";
import { keepOfferChoice, linePreview, productFree } from "../storefront/freeOffers";
import { FreeOfferBlock, freeNotes } from "../storefront/FreeOfferParts";
import { familyOptions, initialOption, optionAvailable, optionDoc, optionSwatch, outNotice, unavailableNote } from "../storefront/options";

// «عرض السلة» arrives after the add button's tick (plan 009): it rises 6pt and fades in once the confirmation has
// landed, and the column grows to make room instead of jumping. With reduced motion it only fades.
const CART_ENTER = FadeInDown.duration(200).delay(360).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] });
const CART_ENTER_QUIET = FadeIn.duration(160);
const ACTION_GROW = LinearTransition.duration(220).easing(EASE_IN_OUT);

export type CartOrigin = { x: number; y: number; size: number; uri?: string };
/** What the page keeps for Back: the open sections (`expanded`: the description, kept for older memories) and the scroll. */
export type ProductViewMemory = { expanded: boolean; offset: number; sections?: string[] };

/** The input being typed in. React Native has currentlyFocusedInput; react-native-web only currentlyFocusedField. */
function focusedInput(): unknown {
  const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
  return state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.() ?? null;
}

function usePurchase(product: Product, current: Item | undefined, remembered: number | undefined, save: (item: Item, origin?: CartOrigin) => void, out = false, hidden = false) {
  const [qty, setQty] = useState(current?.qty ?? 1);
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
  // Another option chosen (same price, same caps): the typed profit stays; the quantity follows that option's cart line.
  // Adjusted while rendering (React's pattern for state that follows a prop), not in an effect.
  const [shownId, setShownId] = useState(product.id);
  if (shownId !== product.id) {
    setShownId(product.id);
    setSubmitError(""); setSaved("");
    if (current) setQty(current.qty);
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
    qty, profit, preview, submitError, confirm, modal: check.modal, submit: () => confirm(submit), source, saved, clampNote, touched,
    setQty: (value: number) => { submitted.current = false; setQty(value); setTouched(true); setSubmitError(""); setSaved(""); },
    setProfit: (value: string) => { submitted.current = false; setProfit(value); setSubmitError(""); setSaved(""); },
  };
}

type Purchase = Omit<ReturnType<typeof usePurchase>, "source">;

/** A family's option (product options, phase 3): the one chosen drives the images, the stock and the cart line (the
 *  option's own id, «العنوان · القيمة»). A single product is its own «option». */
function useOption(card: Product, cart: Item[] | undefined, current: Item | undefined) {
  const options = familyOptions(card);
  const [chosen, setChosen] = useState(() => initialOption(card, new Set((cart ?? []).map((i) => i.product_id)))?.id);
  const changed = useRef(false);
  const option = options.find((o) => o.id === chosen);
  const active = option ? optionDoc(card, option) : card;
  return {
    options, chosen, active, changed,
    line: option ? cart?.find((i) => i.product_id === option.id) : current,
    out: !!option && !optionAvailable(option),
    choose: (id: string) => { changed.current = true; setChosen(id); },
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
  saveSkuProfit?: (id: string, amount: number | null) => Promise<void>;
  remembered?: number;
  remember: (amount: number | null) => Promise<void>;
  refreshPrice: () => void;
};


/** A secondary action set in the text's own line: an icon and a bold brand label, no frame or fill, 40dp tall with 6dp
 *  of reach above and below (52dp to press). Presses dim it; a busy one turns its icon into the spinner. */
function QuietAction({ icon: Icon, title, hint, onPress, busy, disabled, soft }: {
  icon: LucideIcon; title: string; hint?: string; onPress: () => void; busy?: boolean; disabled?: boolean; soft?: boolean;
}) {
  const styles = useStyles();
  const color = usePalette();
  const off = !!disabled || !!busy;
  const tint = soft ? color.inkSoft : color.brand;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={hint} accessibilityState={{ disabled: off, busy: !!busy }}
      disabled={off} onPress={onPress} hitSlop={{ top: 6, bottom: 6 }} style={({ pressed }) => [styles.quiet, (pressed || disabled) && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator size="small" color={tint} /> : <Icon size={16} color={tint} strokeWidth={2.2} />}
      <Txt kind="small" tone={soft ? "soft" : "brand"} style={{ fontFamily: font.bold }}>{title}</Txt>
    </Pressable>
  );
}

function ProfitPreference({ purchase, remembered, remember, max, deal }: {
  purchase: Purchase;
  remembered?: number;
  remember: (amount: number | null) => Promise<void>;
  max: number;
  /** On an offer the lower cap is the offer's: a saved profit above it stays saved for the regular price. */
  deal?: boolean;
}) {
  const styles = useStyles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amount = purchase.preview.line?.profit;
  const refreshRequired = remembered != null && remembered > max;
  const keptForRegular = !!deal && refreshRequired;
  async function save(amount: number | null) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await remember(amount); }
    catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }
  const canSave = amount != null && amount !== remembered && !keptForRegular;
  const status = keptForRegular ? "ربحك المحفوظ أعلى من سقف العرض، ويبقى محفوظاً لطلبات السعر العادي."
    : refreshRequired ? "الربح المحفوظ يحتاج مراجعة بعد تغيير سقف المنتج." : remembered == null ? "الربح غير محدد للطلبات القادمة." : "ربح هذا المنتج محفوظ للطلبات القادمة.";
  // A compact secondary action under the price, not a full-width button: with nothing saved, «حفظ الربح للمرات القادمة»
  // says it all (the status becomes its hint); once saved, the status leads and «تحديث»/«إلغاء» follow on the same line.
  const quiet = remembered == null && canSave && !refreshRequired;
  return (
    <View style={styles.preference}>
      {!quiet && <Txt kind="caption" style={styles.preferenceStatus} tone={keptForRegular ? "soft" : refreshRequired ? "warning" : remembered == null ? "soft" : "success"}>{status}</Txt>}
      {(canSave || remembered != null) && (
        <View style={styles.preferenceActions}>
          {canSave && <QuietAction icon={remembered == null ? BookmarkPlus : RefreshCw} title={remembered == null ? "حفظ الربح للمرات القادمة" : "تحديث الربح المحفوظ"}
            hint={quiet ? status : undefined} busy={busy} onPress={() => purchase.confirm(() => void save(amount))} />}
          {remembered != null && <QuietAction icon={BookmarkX} title="إلغاء حفظ الربح" soft disabled={busy} onPress={() => void save(null)} />}
        </View>
      )}
      {!!error && <Banner tone="danger" message={error} />}
    </View>
  );
}

function Terms({ product, hideAmounts, purchase, remembered, remember, refreshPrice }: { product: Product; hideAmounts: boolean; purchase: Purchase; remembered?: number; remember: SalesProps["remember"]; refreshPrice: () => void }) {
  const styles = useStyles();
  const now = useOfferTime();
  if (expiredDiscount(product, now)) return <Banner tone="warning" message={priceRefreshMessage} action={{ title: "تحديث السعر", onPress: refreshPrice }} />;
  // The most one order may take: the product's limit, the offer's per-order limit and the pieces left of the offer.
  const limit = offerQty(product, now);
  const max = limit.max;
  const deal = liveOffer(product, now);
  const { line, unit, problem, free } = purchase.preview;
  const bundle = !!free?.bundle;
  const quantityInvalid = purchase.qty > max;
  return (
    <>
      {/* The price first (owner's brief, 7 December 2026): what the customer pays for one piece, her profit typed inside
          the equation, before the quantity. */}
      {purchase.modal}
      <PriceCard product={product} qty={purchase.qty} value={purchase.profit} onChange={purchase.setProfit}
        preview={{ unit, profit: line?.profit, total: purchase.preview.total, problem }} remembered={remembered} hideAmounts={hideAmounts}
        note={purchase.clampNote} bundle={bundle} quantityInvalid={quantityInvalid}
        footer={<ProfitPreference purchase={purchase} remembered={remembered} remember={remember} max={product.max_profit} deal={!!deal} />} />
      <View style={styles.quantity}>
        <View style={styles.flex}>
          <Txt kind="heading">الكمية</Txt>
          {limit.by !== "product" ? <Txt kind="caption" tone="warning" testID="offer-limit">{offerLimitNote(limit)}</Txt>
            : product.max_order_qty != null && <Txt kind="caption" tone="soft">حتى {max} لكل طلب</Txt>}
          {quantityInvalid && <Txt kind="caption" tone="danger">خفّضي الكمية إلى الحد الحالي للطلب.</Txt>}
        </View>
        <Stepper label="الكمية" value={purchase.qty} min={1} max={max} onChange={purchase.setQty} />
      </View>
      {free && <FreeOfferBlock free={free} arrive={purchase.touched} testID="product-free" />}
      {bundle && <Txt kind="caption" tone="soft" testID="free-normal-sale">القطع المدفوعة بيع عادي بربحك ونقاطها، والقطع المجانية بلا ربح.</Txt>}
      {!!deal && !bundle && <Txt kind="caption" tone="soft" testID="offer-no-points">لا نقاط على منتجات العروض.</Txt>}
    </>
  );
}

/** The action bar's figure: the customer's total for every piece, before delivery, rolling with the price card. */
function ActionTotal({ total, unit, qty, inline }: { total?: number; unit?: number; qty: number;
  /** Above a full-width add (a narrow phone or large text): the words and the figure share one line. */
  inline?: boolean }) {
  const color = usePalette();
  const textScale = useTextScale();
  const figure = total == null
    ? <Txt kind="heading" tone="brand">—</Txt>
    : <PumpCounter testID="action-total" value={total} color={color.brand} size={formatAmount(total).length > 9 ? 18 : 21} pace="brisk" accessible={false}
        style={inline ? undefined : { alignSelf: "flex-end" }} />;
  const label = <Txt kind="caption" tone="soft" numberOfLines={1}>إجمالي المنتجات للزبون</Txt>;
  const perPiece = qty > 1 && unit != null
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

export function QuickProduct({ product: card, current: cardLine, cart, save, hideAmounts, priceDisplay, remembered: fallbackProfit, remember: fallbackSave, profitMap, saveSkuProfit, refreshPrice, close, openCart, closeRef }: SalesProps & { close: () => void; openCart: () => void;
  /** Receives the sheet's animated close: the catalogue's entry closes it after a save, then flies the card to the cart. */
  closeRef?: React.MutableRefObject<(() => void) | null> }) {
  const styles = useStyles();
  const color = usePalette();
  const reduced = useReduceMotion();
  const pick = useOption(card, cart, cardLine);
  const product = pick.active, current = pick.line;
  const remembered = profitMap ? profitMap[product.id] : fallbackProfit;
  const remember = saveSkuProfit ? (amount: number | null) => saveSkuProfit(product.id, amount) : fallbackSave;
  const { source, ...purchase } = usePurchase(product, current, remembered, save, pick.out, hideAmounts);
  const now = useOfferTime();
  const priceExpired = !!expiredDiscount(product, now);
  const deal = liveOffer(product, now);
  const free = productFree(product, now);
  const theme = useUITheme();
  return (
    <Sheet title={current ? "تعديل المنتج في السلة" : "إضافة سريعة"} onClose={close} closeRef={closeRef} footer={<>
      <Row label="إجمالي الزبون" value={purchase.preview.total == null ? "—" : formatMoney(purchase.preview.total)} strong />
      <Button title={pick.out ? "نفد حالياً" : purchase.saved || (current ? "تحديث السلة" : "أضيفي إلى السلة")} completed={!!purchase.saved}
        disabled={!purchase.preview.line || pick.out} onPress={purchase.submit} />
      {!!purchase.saved && <Button title="عرض السلة" variant="secondary" onPress={openCart} />}
    </>}>
      <View style={styles.quickTitle}>
        <View ref={source} collapsable={false} style={styles.quickImage}>
          {/* The chosen option's picture fades in over the last one's place (220ms; at once with reduced motion). */}
          <Animated.View key={product.id} entering={pick.changed.current && !reduced ? FadeIn.duration(220).easing(EASE_OUT) : undefined}>
            <Photo product={product} uri={coverOf(product)} label={product.name} height={64} />
          </Animated.View>
        </View>
        <View style={styles.flex}>
          <Txt kind="heading" numberOfLines={2}>{card.name}</Txt>
          {deal ? <View style={styles.quickDeal}>
            <OfferPrice size="compact" color={color.brand} drawKey={`${product.id}:${deal.offer.id}`}
              label={priceDisplay === "customer" && !hideAmounts ? "سعر الزبون" : "سعر القطعة"}
              amount={priceDisplay === "customer" && !hideAmounts ? customerPriceRange(product) : formatMoney(product.price)}
              regular={priceDisplay === "customer" && !hideAmounts || deal.regular == null ? undefined : formatAmount(deal.regular)} />
            <DiscountTag offer={deal.offer} size="small" />
            {!!free && <FreeOfferTag offer={free} size="small" icon={<Gift size={11} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />} />}
          </View>
          : <View style={styles.quickDeal}>
            {!priceExpired && <Txt kind="small" tone="brand">{priceDisplay === "customer" && !hideAmounts
              ? `سعر الزبون ${customerPriceRange(product)}`
              : `سعر القطعة ${formatMoney(product.price)}`}</Txt>}
            {!!free && <FreeOfferTag offer={free} size="small" icon={<Gift size={11} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />} />}
          </View>}
        </View>
      </View>
      <OptionChoice card={card} pick={pick} />
      <Terms product={product} purchase={purchase} hideAmounts={hideAmounts} remembered={remembered} remember={remember} refreshPrice={refreshPrice} />
      {!!purchase.submitError && <Banner tone="danger" message={purchase.submitError} />}
    </Sheet>
  );
}

export function ProductScreen({ product: card, current: cardLine, cart, save, hideAmounts, priceDisplay, remembered: fallbackProfit, remember: fallbackSave, profitMap, saveSkuProfit, refreshPrice, category, favorite, toggleFavorite, related: approved, sameCategory, open, memory, rememberView, openCart, nameShown, catalog, onStudio, askAssistant }: SalesProps & {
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
  const color = usePalette();
  const reduced = useReduceMotion();
  // A family: the chosen option is the product shown and sold; the card keeps the title, the favourite and the links.
  const pick = useOption(card, cart, cardLine);
  const product = pick.active, current = pick.line;
  const remembered = profitMap ? profitMap[product.id] : fallbackProfit;
  const remember = saveSkuProfit ? (amount: number | null) => saveSkuProfit(product.id, amount) : fallbackSave;
  const { source, ...purchase } = usePurchase(product, current, remembered, save, pick.out, hideAmounts);
  const [openSections, setOpenSections] = useState<string[]>(memory?.sections ?? (memory?.expanded ? ["about"] : []));
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastView = useRef<ProductViewMemory>(memory ?? { expanded: false, offset: 0 });
  const restored = useRef(false);
  const [sharing, setSharing] = useState(false);
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const appTextScale = useTextScale();
  // The web stacks at 360 px too: a 360 px phone in a browser has less room (its toolbar and scrollbar; design/webLayout).
  const stackedAction = stackedProductAction(width, fontScale * appTextScale) || productStackedAction(width, fontScale, Platform.OS);
  const height = productDeckHeight(width, windowHeight, stackedAction);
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
    passName(offset.current);
    if (!restored.current) return;
    // Shell keeps this in a ref (viewMemory.ts), so reporting each event redraws nothing; the offset kept is never above
    // the top, so a bounce she leaves on is not restored as a page pulled down.
    lastView.current = { ...lastView.current, offset: restingOffset(event.nativeEvent.contentOffset.y) };
    rememberView?.(lastView.current);
  };

  const titleActions = (
    <View style={styles.titleActions}>
      <IconButton icon={Heart} label={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"} selected={favorite} filled={favorite} onPress={toggleFavorite}
        brand={{ name: "heart", size: 20, color: favorite ? color.brand : color.ink, on: favorite, item: card.id }} />
      {onStudio && <IconButton icon={Palette} label="صمّمي إعلاناً" disabled={priceExpired || pick.out} onPress={() => onStudio(product.id, purchase.profit)} />}
      <IconButton icon={Share2} label="مشاركة المنتج" disabled={priceExpired} onPress={() => setSharing(true)} />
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
          if (!restored.current && height >= lastView.current.offset) {
            restored.current = true;
            scroll.current?.scrollTo({ y: lastView.current.offset, animated: false });
          }
        }}>
        {/* The profit field asks to be revealed on focus (kit Field): this page answers by scrolling it above the keyboard. */}
        <KeyboardFocus.Provider value={reveal}>
        {/* The chosen option's pictures fade in over the last one's (220ms ease-out; at once with reduced motion). */}
        <Animated.View key={product.id} entering={pick.changed.current && !reduced ? FadeIn.duration(220).easing(EASE_OUT) : undefined}>
          <Gallery product={product} height={height} originRef={source} />
        </Animated.View>
        <View style={styles.productTitle} onLayout={(e) => { titleTop.current = e.nativeEvent.layout.y; }}>
          {/* The category and the two actions share one line above the name, so the name has the full width: a long
              one wraps across the page instead of a narrow column beside the buttons. */}
          <View style={styles.categoryRow}>
            {category ? <Txt kind="small" tone="brand" style={styles.flex} numberOfLines={1}>{category}</Txt> : <View style={styles.flex} />}{titleActions}
          </View>
          {/* Both rankings, when both apply: the page has room for what a compact row keeps to one. */}
          <RankingTags tags={rankingTags(product)} size="regular" delivery={!!delivery} style={styles.tags} />
          {/* A long name takes the heading size, so it keeps to about two lines (productName.ts). */}
          <Txt kind={nameKind(card.name)} accessibilityRole="header" testID="product-name" selectable
            onLayout={(e) => { nameEnd.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height; passName(offset.current); }}>{card.name}</Txt>
          {!deal && !free && <PointCampaign product={product} />}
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
        <Terms product={product} purchase={purchase} hideAmounts={hideAmounts} remembered={remembered} remember={remember} refreshPrice={refreshPrice} />
        {askAssistant?.(product.id)}
        <SellHelper key={product.id} product={product} related={related} now={now}
          disabled={priceExpired || pick.out} hidden={hideAmounts} amount={purchase.preview.line?.profit}
          apply={purchase.setProfit} open={open} studio={onStudio} />
        {/* The approved warning stays in sight; the rest folds into light sections (the description shows its first lines). */}
        {!!product.warnings && <Banner tone="warning" message={product.warnings} />}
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
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={relatedLabel(item, now)} accessibilityHint="يفتح تفاصيل المنتج"
                onPress={() => open(item)} style={({ pressed }) => [styles.quickTitle, pressed && styles.pressed]}>
                <View style={styles.quickImage}><Photo product={item} uri={coverOf(item)} label={item.name} height={64} /></View>
                <View style={styles.flex}>
                  <Txt kind="small" style={styles.bold} numberOfLines={2}>{item.name}</Txt>
                  <RelatedPrice item={item} />
                </View>
              </Pressable>
            ))}
          </View>
        ))}
        </KeyboardFocus.Provider>
      </ScrollView>
      {sharing && !priceExpired && <ProductShare product={card} profit={purchase.profit} remembered={remembered} close={() => setSharing(false)} />}
      {!!purchase.submitError && <Txt accessibilityRole="alert" accessibilityLiveRegion="polite" tone="danger" kind="small" style={styles.error}>{purchase.submitError}</Txt>}
      <View style={styles.action}>
        <View style={[styles.actionRow, stackedAction && styles.stackedAction]}>
          <View style={!stackedAction && styles.actionTotal}>
            <ActionTotal total={total} unit={purchase.preview.unit} qty={purchase.qty} inline={stackedAction} />
          </View>
          <Animated.View layout={reduced ? undefined : ACTION_GROW} style={!stackedAction && styles.actionButton}>
            <Button title={pick.out ? "نفد حالياً" : purchase.saved || (current ? "تحديث السلة" : "أضيفي إلى السلة")} completed={!!purchase.saved}
              disabled={!purchase.preview.line || pick.out} onPress={purchase.submit} testID="product-add" />
            {!!purchase.saved && <Animated.View entering={reduced ? CART_ENTER_QUIET : CART_ENTER} ref={webUnpin}>
              <Button title="عرض السلة" variant="secondary" onPress={openCart} testID="product-open-cart" />
            </Animated.View>}
          </Animated.View>
        </View>
        {/* One quiet line under the bar: the total is the products' only; the delivery comes at the review. */}
        <Txt kind="caption" tone="faint" numberOfLines={2} style={styles.deliveryNote} testID="delivery-note">أجرة التوصيل تُحسب عند المراجعة</Txt>
      </View>
  </>);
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
  quickDeal: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  page: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" },
  preference: { gap: 2 },
  preferenceStatus: { paddingTop: space.xs },
  preferenceActions: { ...rtlRow, flexWrap: "wrap", columnGap: space.lg },
  quiet: { ...rtlRow, minHeight: 40, gap: space.xs },
  content: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  productTitle: { gap: 2 },
  availability: { gap: space.xs },
  titleActions: { ...rtlRow, gap: space.xs, alignItems: "center" },
  categoryRow: { ...rtlRow, alignItems: "center", gap: space.sm },
  tags: { ...rtlRow, flexWrap: "wrap", gap: 6, marginVertical: 2 },
  deliveryLine: { ...rtlRow, gap: space.sm, alignItems: "center" },
  priceBar: { ...rtlRow, gap: space.sm },
  bold: { fontFamily: font.bold },
  profitChip: { backgroundColor: color.successSoft, padding: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, flexShrink: 1 },
  purchase: { borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.md, backgroundColor: color.surface, gap: space.md },
  quantity: { ...rtlRow, justifyContent: "space-between", gap: space.md },
  estimate: { backgroundColor: color.brandSoft, borderRadius: radius.md, padding: space.md, gap: space.xs },
  description: { borderTopWidth: 1, borderColor: color.line, gap: space.xs, paddingTop: space.md },
  more: { minHeight: touch, alignSelf: "flex-end", justifyContent: "center" },
  related: { gap: space.sm },
  quickTitle: { ...rtlRow, gap: space.md, padding: space.sm, backgroundColor: color.ivory, borderRadius: radius.md },
  // «عرض المزيد» and a related product answer the touch at once: the text grows, or the next product opens, a beat later.
  pressed: { opacity: 0.74 },
  quickImage: { width: 64 },
  error: { paddingHorizontal: space.lg, paddingVertical: space.xs, backgroundColor: color.dangerSoft },
  action: { paddingTop: space.md, paddingBottom: space.sm, paddingHorizontal: space.lg, gap: space.xs, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  actionRow: { ...rtlRow, gap: space.md, alignItems: "center" },
  deliveryNote: { textAlign: "center" },
  stackedAction: { flexDirection: "column", alignItems: "stretch", gap: space.xs },
  actionTotal: { flex: 1 },
  actionButton: { flex: 1.15 },
}));
