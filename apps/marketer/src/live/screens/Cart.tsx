import { ViewportScrollView } from "@naturecare/ui/src/ImageWindow";
import { usePriceRules, usePriceCheck } from "../storefront/PriceAdvice";
import { assess } from "../storefront/priceGuidance";
import { DeliveryReview, OrderServiceStatus, PriceShare, useServiceAreas, useServiceOrder } from "../storefront/Express";
import { expressGone, payerNow, serviceChoice, serviceNow, type Payer, type ServiceSelection } from "../storefront/expressLive";
import { personalCartAccess } from "../personalAccess";
import { matchDelivery, promiseProblem } from "../studio/price";
import { wheelSaleBonus } from "../plus/wheelStock";
import { RewardVoucherReceipt } from "../plus/RewardVoucherReceipt";
import { rewardSaleLine } from "../plus/rewardAdvice";
import { RewardAdvice, RewardVoucherEntry } from "../plus/RewardVoucherEntry";
import { customerArea, recentAreas, recentCustomerOrder } from "../storefront/activity";
import {PointCampaign} from "../storefront/PointCampaign";
import { needsPaymentCheck } from "../submissionRecovery";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Keyboard, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import { FlexSwitch } from "../../design/FlexSwitch";
import Animated, { FadeOut, FadeOutRight, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { shareText, textShareNotice } from "../share/shareText";
import { ArrowLeft, CircleCheck, CirclePlus, Gift, Package, Pencil, Plus, Trash2 } from "lucide-react-native";
import { Banner, Button, Card, Field, Row, Txt } from "../../design/kit";
import { EmptyCart } from "../storefront/EmptyCart";
import { cartView } from "../storefront/cartView";
import { leavingLine } from "../storefront/lineExit";
import { Receipt } from "../../design/Receipt";
import { radius, space, touch } from "../../design/tokens";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { BrandLoading } from "../../design/BrandLoading";
import { ValuePulse } from "../../design/ValuePulse";
import { MotionIcon } from "../../design/MotionIcon";
import { BagGlyph, bagHints, useIconStyle, type OrderSend } from "../../design/icons";
import type { BagShape } from "../../design/icons/bag";
import { Sheet } from "../storefront/controls";
import { useKeyboardReveal } from "../storefront/useKeyboardReveal";
import { checkoutBack, checkoutErrors, checkoutStages, newestBack, stageIndex, type CheckoutStage } from "../storefront/checkoutSteps";
import { useWebBack } from "../web/history";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { formatAmount, formatDate, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { checkoutCustomer, localPhone, type Catalog, type Item, type Order, type Product } from "../model";
import { SyrianMobileField } from "../SyrianMobileField";
import { getSyrianMobileError } from "../syrianMobile";
import { Photo, Stepper, coverOf } from "../parts";
import { EASE_IN_OUT, EASE_OUT, EASE_POP, timing } from "../../design/motion";
import { duration } from "@naturecare/ui/src/motion";
import { SearchSelect } from "../storefront/SearchSelect";
import { ProfitInput } from "../storefront/ProfitInput";
import { purchasePreview } from "../storefront/pricing";
import type { Sales } from "../sales";
import { sendPhase } from "../sendPhase";
import { useSound } from "../../sound/SoundProvider";
import { confirmOnDevice } from "../authProtection";
import { balanceEstimate, balanceNotice, balanceShort } from "../balance";
import { OffersCard } from "./PersonalOffers";
import { personalOrders, personalOrderState, type PersonalContext, type PersonalOrder } from "../personalOrders";
import { DiscountTag, FreeLineTag, FreeOfferTag, KeyboardRoom, OfferLineTag, OfferNudgeLine, OfferPrice, OfferSavings, PlacePicker, StateGlyph, Stepper as StepTrack, offerTagColors,
  readBasketTiers, readFreeLineOffer, DealLineTag, DealTag, OfferTag, comboSets, dealHint, dealReached, dealLineTag, dealLineRegular, dealTerms, readCombos, readLineOffer, orderOfferRows, readOrderOffer, readOrderTiers, soldLines, useReduceMotion, useUITheme, type PlaceSuggestion } from "@naturecare/ui";
import { useOfferTime } from "../storefront/useHomeRails";
import { expiredDiscount, liveOffer, offerQty, priceRefreshMessage } from "../storefront/offers";
import { productHalf } from "../storefront/dealOffers";
import { cartSavingsOf, quoteSavings } from "../storefront/savings";
import { keepOfferChoice, linePreview, productFree, removeOffer, restoreOffer } from "../storefront/freeOffers";
import { CartBasketTiers, FreeOfferBlock, QuoteBasket, QuoteBasketGift, QuoteFreeLines } from "../storefront/FreeOfferParts";
import { CartOrderTiers, OrderOfferRows, QuoteOrderOffer } from "../storefront/OrderOfferParts";
import { PriceChangeCard } from "../storefront/PriceChange";
import { priceStamp, quoteRefused } from "../storefront/reconfirm";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKitHaptics } from "../../design/Feedback";
import { service } from "../api";
import { vault } from "../vault";
import { CollectionRow, DeliveryModeChoice, DoorFields, PaymentChoice, PaymentTags, PrepaidCodeCard, ShippingNotice, plusMoney } from "../storefront/CheckoutChoices";
import { allowedChoice, allowedMethods, doorProblems, doorSentence, hasChoices, isShipping, methodLabel, shippingLine, totalLabel,
  type CheckoutOptions, type PaymentMethod } from "../storefront/checkoutOptions";
import { OutboxCard, type OutboxActions } from "../storefront/OutboxPanel";
import { asksFirst, type OutboxEntry } from "../storefront/outboxModel";
import { AlternativesGallery, StockLineNote, StockReviewCard, useCartStock } from "../storefront/StockNotice";
import { productIndex } from "../storefront/options";
import { CartLineAvailability, PlaceAvailabilityCard, WaitingSummary, useCartAvailability } from "../storefront/AvailabilityParts";
import { blockingLines, reviewedAvailability } from "../storefront/availability";

// A cart line she removes slides right as it fades (duration.exit, 200ms, ease-out), and the lines below glide up to
// close the gap on the same clock (ease-in-out: they move on screen). With reduced motion it only fades, on the same
// clock, and the lines below move up at once (the product page's CART_ENTER / CART_ENTER_QUIET pair).
const LINE_EXIT = FadeOutRight.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
const LINE_EXIT_QUIET = FadeOut.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const LINE_SHIFT = LinearTransition.duration(duration.exit).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System);

function DeleteButton({ label, remove }: { label: string; remove: () => void }) {
  const color = usePalette();
  const angle = useSharedValue(0);
  const scale = useSharedValue(1);
  const visual = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }, { scale: scale.value }] }));
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    onPressIn={() => { angle.set(timing(-14, 90)); scale.set(timing(0.9, 90)); }}
    onPressOut={() => { angle.set(timing(0, 140)); scale.set(timing(1, 140)); }} onPress={remove}
    style={({ pressed }) => ({ width: touch, height: touch, borderRadius: radius.pill, backgroundColor: pressed ? color.dangerSoft : color.surface,
      alignItems: "center", justifyContent: "center" })}>
    <Animated.View style={visual}><Trash2 color={color.danger} size={20} strokeWidth={1.8} /></Animated.View>
  </Pressable>;
}

export function CartScreen({ sales, catalog, hideAmounts, profits, browse, checkout, refreshPrice, onLine }: {
  sales: Sales; catalog: Catalog; hideAmounts: boolean; profits: Record<string, number>; browse: () => void; checkout: () => void; refreshPrice: () => void;
  /** A line she changed here (its quantity, its offer): the host asks about a gift it has just reached. */
  onLine?: (before: Item | undefined, after: Item) => void;
}) {
  const color = usePalette();
  const corners = useCorners();
  const textScale = useTextScale();
  const reduced = useReduceMotion();
  const sound = useSound();
  const { width, fontScale } = useWindowDimensions();
  const compactWidth = width < 360 || fontScale * textScale > 1.15;
  const [undo, setUndo] = useState<Item | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [undoError, setUndoError] = useState("");
  // Lines on their way out: inert for one render before they leave the cart, so the copy that plays their exit can
  // never be pressed or read beside a line restored by «تراجع» inside that window (storefront/lineExit.ts).
  const [leaving, setLeaving] = useState<Item[]>([]);
  // Counts the times the last line was removed here: the empty scene replays its arrival on each.
  const [emptied, setEmptied] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // She changed a quantity here: free pieces that appear now play their arrival (not those already in the cart on open).
  const [touched, setTouched] = useState(false);
  // Availability in the warehouse of the captain serving the chosen area (shown once an area is chosen).
  const stock = useCartStock(sales);
  // Product availability at the chosen governorate (server 20261213100000): once she has picked it, each line says
  // whether it can be ordered there, waits for supply (with her consent) or needs an alternative. The older stock
  // notes stay for a server without it.
  const availability = useCartAvailability(sales, catalog, { profits, hideAmounts });
  const legacyStock = availability.supported === false;
  const basketTiers = useMemo(() => readBasketTiers(catalog.basket_offers), [catalog.basket_offers]);
  // The tiers that take a discount off the order or waive its delivery (stage C2): before the quote, the review shows the one reached.
  const orderTiers = useMemo(() => readOrderTiers(catalog.order_offers), [catalog.order_offers]);
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  // A family's option is its own product, named «العنوان · القيمة» (options.ts).
  const index = productIndex(catalog);
  const now = useOfferTime();
  // A free-piece offer (phase 5): the paid pieces of a bundle at its condition, like a line sold without the offer, sell
  // at the regular price with her profit (owner, 7 December 2026; storefront/freeOffers.ts); the free pieces are predicted
  // until the quote.
  const lines = sales.cart.map((i) => {
    const p = index.get(i.product_id);
    return { i, p, preview: p ? linePreview(p, i.qty, String(i.profit), i.offer === false, now) : undefined };
  });
  const estimate = lines.reduce((a, { preview }) => a + (preview?.total ?? 0), 0);
  const profit = lines.reduce((a, { i, preview }) => a + (preview?.profit ?? i.profit) * i.qty, 0);
  const stale = lines.filter((l) => !l.p).length;
  const priceExpired = lines.some(({ p }) => p && expiredDiscount(p, now));
  const needsReview = lines.some(({ p, preview }) => p && !preview?.line);
  // What the customer saves on the offers, estimated from the catalogue until the server quotes it.
  const saving = cartSavingsOf(sales.cart, catalog);
  // Each change by her hand: the host asks about a gift the line has just reached (GiftAsk.tsx).
  const change = (item: Item) => {
    const before = sales.cart.find((line) => line.product_id === item.product_id);
    setTouched(true);
    sales.upsert(item);
    onLine?.(before, item);
  };
  const total = stale || needsReview ? "—" : formatMoney(estimate);
  const longAmount = total.length > 20;
  const stack = compactWidth || longAmount;
  // The empty scene only once the cart is known to be empty: the restoring wait and its error until then (cartView.ts).
  // Only an unconfirmed earlier send shows the recovery card; a send in flight keeps the cart (sendPhase.ts).
  const view = cartView({ ready: sales.ready, storageError: sales.storageError, lines: lines.length, pending: sendPhase(sales) === "recovering" });
  if (view === "pending") return <PendingCard sales={sales} resume={checkout} />;
  if (view === "loading") return <BrandLoading label="جارٍ استعادة سلّتك…" />;
  if (view === "error") return (
    <View style={{ flex: 1, padding: space.md, gap: space.md, justifyContent: "center" }} testID="cart-restore-error">
      <Banner tone="danger" message={`تعذّر استعادة سلّتك من الجهاز. ${sales.storageError}`} />
      <Button title="إعادة المحاولة" onPress={sales.retryRestore} />
    </View>
  );
  if (view === "empty") return <EmptyCart browse={browse} undo={undo ? restore : undefined} undoError={undoError} play={emptied} />;
  function remove(i: Item) {
    if (leaving.some((l) => l.product_id === i.product_id)) return;
    setLeaving((now) => [...now, i]);
    // Two frames later, once the inert line is on screen (mounted on the phones, painted on the web), the cart drops it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setLeaving((now) => now.filter((l) => l.product_id !== i.product_id));
      drop(i);
    }));
  }
  function drop(i: Item) {
    // The last line removed: the empty scene plays its arrival (the «تراجع» stays above it).
    if (sales.cart.length === 1 && sales.cart[0].product_id === i.product_id) setEmptied((n) => n + 1);
    sales.remove(i.product_id);
    sound("remove");
    if (editing === i.product_id) setEditing(null);
    setUndoError("");
    setUndo(i);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), 6000);
  }
  function restore() {
    if (!undo) return;
    const product = productIndex(catalog).get(undo.product_id);
    const valid = product && purchasePreview(product, undo.qty, String(undo.profit)).line;
    if (valid && !sales.cart.some((item) => item.product_id === undo.product_id)) {
      // The animated bag receives it back with the real count (and her choice about the offer).
      bagHints.emit({ type: "undo", at: Date.now() });
      sound("add");
      sales.upsert(keepOfferChoice(undo, valid));
    }
    else setUndoError("تعذّر استرجاع البند. راجعي توفر المنتج وحدود الكمية والربح في الكتالوج.");
    setUndo(null);
    clearTimeout(timer.current);
  }
  return (
    <View style={{ flex: 1 }}>
    <ViewportScrollView contentContainerStyle={{ padding: space.md, gap: space.md }} keyboardShouldPersistTaps="handled">
      {!!undo && (
        <Banner tone="info" message="أُزيل المنتج من السلة." action={{ title: "تراجع", onPress: restore }} />
      )}
      {priceExpired && <Banner tone="warning" message={priceRefreshMessage} action={{ title: "تحديث السعر", onPress: refreshPrice }} />}
      {!!undoError && <Banner tone="warning" message={undoError} />}
      {stale > 0 && <Banner tone="danger" message="بعض المنتجات لم تعد في الكتالوج. أزيليها قبل المتابعة." />}
      {!!stock.swapped && <Banner tone="success" message={`استبدلتِ المنتج بـ${stock.swapped}.`} action={{ title: "حسناً", onPress: stock.clearSwapped }} />}
      {lines.map(({ i, p, preview }) => (
        <Animated.View key={i.product_id} layout={reduced ? undefined : LINE_SHIFT}
          exiting={reduced ? LINE_EXIT_QUIET : LINE_EXIT} {...leavingLine(leaving.some((l) => l.product_id === i.product_id))}>
          <Card style={{ padding: space.md, gap: space.sm }}>
{p && !liveOffer(p) && !productFree(p) && <PointCampaign product={p} qty={i.qty} compact />}
          <View style={{ flexDirection: "row-reverse", gap: space.md }}>
            <View style={{ width: touch }}>{p && (coverOf(p) ? <Photo product={p} uri={coverOf(p)} label={p.name} height={touch} /> : <View accessible accessibilityLabel="صورة المنتج غير متاحة" style={{ height: touch, borderRadius: corners.md, backgroundColor: color.surfaceAlt, alignItems: "center", justifyContent: "center" }}><Package size={24} color={color.brand} /></View>)}</View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt style={{ fontFamily: "ArabicBold" }}>{p?.name || sales.names[i.product_id] || "منتج خارج الكتالوج"}</Txt>
              {!p && <Txt kind="small" tone="soft">{`الكمية ${i.qty} · لم يعد في الكتالوج`}</Txt>}
              {p && <CartUnit product={p} unit={preview?.free?.bundle ? preview.unit : undefined} removed={i.offer === false} />}
            </View>
            {/* A small icon (with undo) instead of a full-width red button under every product. */}
            <DeleteButton label={`إزالة ${p?.name || sales.names[i.product_id] || "المنتج"} من السلة`} remove={() => remove(i)} />
          </View>
          {p && (
            <>
              <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm, justifyContent: "space-between", alignItems: "center" }}>
                <Stepper label={p.name} value={i.qty} min={1} max={offerQty(p).max} onChange={(q) => change({ ...i, qty: q })} />
                <View style={{ alignItems: "flex-start" }}><ValuePulse value={preview?.total ?? "—"}><Txt kind="heading" tone="brand">{preview?.total == null ? "—" : formatMoney(preview.total)}</Txt></ValuePulse></View>
              </View>
              {!!preview?.problem && <Txt kind="small" tone="warning" accessibilityLiveRegion="polite">{preview.problem}</Txt>}
              {preview?.free && <FreeOfferBlock free={preview.free} arrive={touched} testID={`cart-free-${i.product_id}`}
                toggle={(off) => change(off ? removeOffer(i) : restoreOffer(i))} />}
              {!preview?.free && i.offer !== false && <CartDealHint product={p} qty={i.qty} />}
                <Pressable accessibilityRole="button" accessibilityLabel={`تعديل ربحك للقطعة، الحالي ${hideAmounts ? "مخفي" : formatMoney(i.profit)}`}
                  onPress={() => setEditing(i.product_id)} style={({ pressed }) => ({ flexDirection: "row-reverse", flexWrap: "wrap",
                    backgroundColor: color.surfaceAlt, borderRadius: corners.sm, paddingHorizontal: space.md,
                    alignItems: "center", alignContent: "center", justifyContent: "space-between", gap: space.sm, minHeight: touch, opacity: pressed ? 0.7 : 1 })}>
                  {({ pressed }) => <>
                  {/* The paid pieces of a bundle are a normal sale with her profit (owner, 7 December 2026). */}
                  <Txt kind="small" tone="soft" testID={`cart-profit-${i.product_id}`}>ربحك للقطعة <Txt kind="small" tone="success">{hide(i.profit)}</Txt></Txt>
                  <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.xs }}><MotionIcon icon={Pencil} size={16} color={color.brand} pressed={pressed} /><Txt kind="small" tone="brand">تعديل</Txt></View>
                  </>}
                </Pressable>
              {legacyStock && stock.byProduct.get(i.product_id) && <StockLineNote item={{ ...stock.byProduct.get(i.product_id)!, name: p.name }} onReplace={() => stock.setReplacing(i)} />}
              {!legacyStock && <CartLineAvailability availability={availability} item={i} productName={p.name} compactDone />}
            </>
          )}
          </Card>
        </Animated.View>
      ))}
      {/* Whole bundles in the cart (8 December 2026): each sells at its bundle price; the review prices them. */}
      <CartCombos catalog={catalog} cart={sales.cart} arrive={touched} />
      {/* Basket gifts (phase 6): the tiers before any quote; the progress comes with the review's quote. */}
      <CartBasketTiers tiers={basketTiers} hideAmounts={hideAmounts} />
      <CartOrderTiers tiers={orderTiers} hideAmounts={hideAmounts} />
      {!stale && !needsReview && !priceExpired && <RewardAdvice key={sales.owner} channel={sales.fromBalance ? "personal" : "customer"}
        items={sales.cart} area={sales.area} province={sales.province} selected={sales.rewardVoucher} gift={sales.basketGift}
        browse={browse} choose={sales.setRewardVoucher} hidden={hideAmounts} disabled={editing != null || !!sales.pending} />}
      <Card>
        <Row label="قيمة المنتجات (تقدير)" value={total} />
        {!sales.fromBalance && <Txt kind="small" tone="soft">قيمة المنتجات فقط، لا تشمل التوصيل. حددي المنطقة لمعرفة الإجمالي.</Txt>}
        <Row label="ربحك المتوقع" value={needsReview || stale ? "—" : hide(profit)} tone="success" />
        {!stale && !needsReview && <OfferSavings amount={saving} label="توفير الزبونة بالعروض (تقدير)" testID="cart-savings" />}
        <Txt kind="caption" tone="faint">أجرة التوصيل أو الشحن والإجمالي النهائي يحسبهما النظام في خطوة المراجعة.</Txt>
        {!sales.province && availability.supported !== false && <Txt kind="caption" tone="faint" testID="availability-cart-note">نتحقق من توفّر كل منتج حين تختارين محافظة الزبون في خطوة العنوان.</Txt>}
        {legacyStock && !!sales.area && stock.check?.covered && <Txt kind="caption" tone="faint" testID="stock-area-note">التوفر محسوب لمستودع كابتن {catalog.areas.find((a) => a.id === sales.area)?.name || "المنطقة المختارة"}.</Txt>}
        <Button icon={Plus} variant="secondary" title="إضافة منتج آخر" onPress={browse} />
      </Card>
    </ViewportScrollView>
    {/* The next step stays in reach however many products are in the cart (same bar as the product page). */}
    <View style={{ flexDirection: stack ? "column" : "row-reverse", alignItems: stack ? "stretch" : "center", gap: space.md, padding: space.md, paddingHorizontal: space.lg,
      borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface }}>
      <View style={stack ? { flexDirection: longAmount ? "column" : "row-reverse", gap: space.sm, alignItems: longAmount ? "stretch" : "center", justifyContent: "space-between" } : { flex: 1 }}>
        <Txt kind="caption" tone="soft" style={stack ? { flex: 1, minWidth: 0 } : undefined}>المنتجات قبل التوصيل</Txt>
        <Txt kind="heading" tone="brand" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 0, maxWidth: "100%" }}>{total}</Txt>
      </View>
      <View style={stack ? undefined : { flex: 1.4 }}>
        <Button icon={ArrowLeft} title="إتمام الطلب" disabled={!!stale || needsReview || editing != null || !lines.length} onPress={checkout} />
      </View>
    </View>
    {availability.sheets}
    {stock.replacing && <AlternativesGallery area={sales.area} line={stock.replacing} catalog={catalog} profits={profits} hideAmounts={hideAmounts}
      close={() => stock.setReplacing(null)} replaced={stock.replace} />}
    {lines.map(({ i, p }) => p && editing === i.product_id ? <ProfitEdit key={i.product_id} item={i} product={p} remembered={profits[p.id]} hidden={hideAmounts} close={() => setEditing(null)} onSave={sales.upsert} /> : null)}
    </View>
  );
}

/** A cart line's piece price: on an offer, the offer's price with the regular price struck and the discount. A bundle at
 *  its condition shows the paid piece's regular price with her profit (`unit`) with its tag; a line sold without the
 *  offer, its regular price. */
function CartUnit({ product, unit, removed }: { product: Product; unit?: number; removed?: boolean }) {
  const color = usePalette();
  const theme = useUITheme();
  const now = useOfferTime();
  const deal = liveOffer(product, now);
  const free = productFree(product);
  const freeTag = free && !removed ? <FreeOfferTag offer={free} size="small" icon={<Gift size={11} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />} /> : null;
  if (expiredDiscount(product, now)) return freeTag;
  if (unit != null) {
    return (
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
        <Txt tone="soft" kind="small">سعر القطعة بالعرض {formatMoney(unit)}</Txt>
        {freeTag}
      </View>
    );
  }
  if (!deal || removed) {
    const regular = removed ? deal?.regular ?? product.price : product.price;
    return <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
      <Txt tone="soft" kind="small">سعر القطعة {formatMoney(regular)}</Txt>{freeTag}
    </View>;
  }
  return (
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
      <OfferPrice size="compact" label="سعر القطعة" color={color.brand} amount={formatMoney(product.price)} drawKey={`${product.id}:${deal.offer.id}`}
        regular={deal.regular == null ? undefined : formatAmount(deal.regular)} />
      <DiscountTag offer={deal.offer} size="small" />
      {freeTag}
    </View>
  );
}

/** A quoted line: name × quantity and its amount (emphasised when a new quote changes it); on an offer, the offer's tag
 *  and the unit price with the regular unit price struck (the server's own figures). */
/** The half-price piece under a cart line: its tag, then the kit's offer nudge with what this quantity takes or how many
 *  more pieces it needs (the customer's cart strip). When the line takes its reduced piece the strip lights once and its
 *  check pops; a sentence that only changes its count swaps in place. Without a sentence (nothing left to reduce), the
 *  terms. */
function CartDealHint({ product, qty }: { product: Product; qty: number }) {
  const theme = useUITheme();
  const haptic = useKitHaptics();
  const offer = productHalf(product);
  if (!offer) return null;
  const hint = dealHint(offer, qty, "her");
  return (
    <View testID={`cart-deal-${product.id}`} style={{ gap: space.xs }}>
      <View style={{ flexDirection: "row-reverse" }}><DealTag offer={offer} size="small" /></View>
      {hint
        ? <OfferNudgeLine text={hint} reached={dealReached(offer, qty)} onHaptic={haptic} testID={`cart-deal-${product.id}-hint`}
            icon={<CirclePlus size={16} color={theme.goldInk} strokeWidth={2.2} aria-hidden />}
            doneIcon={<CircleCheck size={18} color={theme.success} strokeWidth={2.4} aria-hidden />} />
        : <Txt kind="small" tone="brand" accessibilityLiveRegion="polite">{dealTerms(offer)}</Txt>}
    </View>
  );
}

/** The bundles the cart holds whole, with how many sets; the server prices them at the review. `arrive`: she has changed
 *  the cart here, so a bundle that becomes whole (or gains a set) now marks it. */
function CartCombos({ catalog, cart, arrive }: { catalog: Catalog; cart: Item[]; arrive: boolean }) {
  const held = readCombos(catalog.combos).map((combo) => ({ combo, sets: comboSets(combo, cart) })).filter((entry) => entry.sets > 0);
  if (!held.length) return null;
  return (
    <Card style={{ gap: space.xs }} tone="gold">
      {held.map(({ combo, sets }) => <CartComboRow key={combo.id} combo={combo} sets={sets} arrive={arrive} />)}
      <Txt kind="caption" tone="faint">تُحسب كل باقة كاملة بسعرها عند مراجعة الطلب.</Txt>
    </Card>
  );
}

// A bundle that becomes whole, or gains a set, after her own change here pops its tag once from 0.6 with the kit's
// success pop (duration.pop, 320ms, ease.pop), as the kit's ComboCard pops its «في السلة» count; with reduced motion the
// tag fades in over duration.feedback (180ms) instead. Bundles already whole when the cart opens stay still.
function CartComboRow({ combo, sets, arrive }: { combo: ReturnType<typeof readCombos>[number]; sets: number; arrive: boolean }) {
  const reduced = useReduceMotion();
  const last = useRef(arrive ? 0 : sets);
  // A row that mounts because of her change starts at the pop's first frame, so it never shows full size first.
  const scale = useSharedValue(arrive && !reduced ? 0.6 : 1);
  const opacity = useSharedValue(arrive && reduced ? 0 : 1);
  useEffect(() => {
    if (arrive && sets > last.current) {
      if (reduced) {
        opacity.set(0);
        opacity.set(withTiming(1, { duration: duration.feedback, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
      } else {
        scale.set(0.6);
        scale.set(withTiming(1, { duration: duration.pop, easing: EASE_POP, reduceMotion: ReduceMotion.Never }));
      }
    }
    last.current = sets;
  }, [arrive, sets, reduced, scale, opacity]);
  const pop = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  return (
    <View testID={`cart-combo-${combo.id}`} style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
      <Animated.View style={pop}><OfferTag label={sets > 1 ? `باقة ×${sets}` : "باقة"} tone="gold" size="small" /></Animated.View>
      <Txt kind="small" style={{ flex: 1 }}>{`«${combo.title}» بسعر ${formatMoney(combo.price)} بدل ${formatMoney(combo.regular_price)}`}</Txt>
    </View>
  );
}

function QuoteLine({ line }: { line: { product_id?: string; name: string; qty: number; unit_price: number; offer?: unknown } }) {
  const color = usePalette();
  const offer = readLineOffer(line.offer);
  // A free-piece offer's line (phase 5): the paid pieces of a bundle (a normal sale with her profit, owner 7 December 2026)
  // or the product that brings a gift; the free pieces themselves follow the sold lines (QuoteFreeLines).
  const free = readFreeLineOffer(line.offer);
  // The half-price piece and a bundle's line (8 December 2026): their own tag, the piece's price struck from its regular.
  const deal = dealLineTag(line.offer);
  const dealRegular = dealLineRegular(line.offer);
  const regular = (offer ?? free)?.regular_unit_price ?? dealRegular;
  return (
    <View style={{ gap: 2 }} testID={offer ? "quote-offer-line" : free ? `quote-${free.role}-line` : deal ? "quote-deal-line" : undefined}>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: space.md }}>
        <Txt style={{ flexShrink: 1 }}>{`${line.name} × ${line.qty}`}</Txt>
        {/* The amount keeps its width; a long name wraps instead. */}
        <OfferPrice size="compact" color={color.ink} amount={formatMoney(line.unit_price * line.qty)} emphasize style={{ flexShrink: 0 }} />
      </View>
      {(offer || free || deal) && <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
        {offer ? <OfferLineTag offer={offer} /> : free ? <FreeLineTag offer={free} /> : <DealLineTag offer={line.offer} />}
        <OfferPrice size="compact" label="للقطعة" color={color.brand} amount={formatAmount(line.unit_price)}
          regular={regular != null && regular > line.unit_price ? formatAmount(regular) : undefined} />
      </View>}
      {free?.role === "paid" && <Txt kind="caption" tone="soft">القطع المدفوعة بيع عادي بربحك، والمجانية بلا ربح.</Txt>}
    </View>
  );
}

function ProfitEdit({ item, product, remembered, onSave, close, hidden }: {
  item: Item; product: Product; remembered?: number; onSave: (i: Item) => void; close: () => void; hidden: boolean;
}) {
  const [value, setValue] = useState(String(item.profit));
  const { line, unit, problem, total, free } = linePreview(product, item.qty, value, item.offer === false);
  const rules = usePriceRules();
  const check = usePriceCheck([product.id, value, unit].join("|"), hidden);
  const price = line && unit != null ? unit - line.profit : product.price;
  return (
    <Sheet title="تعديل ربحك" onClose={() => { Keyboard.dismiss(); close(); }} footer={
      <View style={{ gap: space.sm }}>
        <Button title="حفظ التعديل في السلة" disabled={!line} onPress={() => {
          if (!line) return;
          check.check([assess(rules, { ...product, price }, line.profit)], () => {
            onSave(keepOfferChoice(item, line)); Keyboard.dismiss(); close();
          });
        }} />
        <Button variant="ghost" title="إلغاء التعديل" onPress={() => { Keyboard.dismiss(); close(); }} />
      </View>
    }>
      <Txt kind="heading">{product.name}</Txt>
      <Txt kind="small" tone="soft">تعدّلين ربح هذا البند في سلّتك قبل إرسال الطلب.</Txt>
      {free?.bundle && <Banner tone="info" message={`في عرض «${free.offer.title}» تُباع القطع المدفوعة بسعرها العادي مع ربحك هذا، والقطع المجانية بلا ربح.`} />}
      {check.modal}
      <ProfitInput base={price} product={product} value={value} onChange={setValue} amount={line?.profit} problem={problem}
        remembered={remembered} hideAmounts={hidden} autoFocus />
      <Row label="إجمالي الزبون لهذا البند" value={total == null ? "—" : formatMoney(total)} />
    </Sheet>
  );
}

function PendingCard({ sales, resume }: { sales: Sales; resume: () => void }) {
  const p = sales.pending!;
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Card tone="gold">
        <Txt kind="title">طلب بانتظار التأكيد</Txt>
        <Txt selectable>{p.p_customer.name} · {isolateLtr(formatPhone(p.p_customer.phone))}</Txt>
        <Txt tone="soft">لم يصلنا تأكيد استلام هذا الطلب (ربما انقطع الاتصال). أعيدي التحقق: النظام يحتفظ برقم واحد لهذا الطلب ولن ينشئ نسخة ثانية.</Txt>
        <Button title="التحقق من إرسال الطلب" onPress={resume} />
      </Card>
    </ScrollView>
  );
}

// ---- Checkout: customer -> place -> review/confirm ---------------------------------------------------------
/**
 * The system's Back steps through checkout before it leaves it (checkoutSteps.ts), while `active`; `onBack` returning
 * false passes Back on to the shell. The phone: BackHandler calls the newest listener first, and the shell adds its own
 * again whenever its state changes, in an effect that runs after this screen's in the same commit. So this listener is
 * added again after every commit, on a timer that runs once the shell's effect has, and stays the newest; the old one is
 * removed only once the new one is in (newestBack), so Back never finds the shell's on top between the two. The web: the
 * browser's Back, Android's gesture and the iOS edge swipe through useWebBack, registered once when checkout opens, so a
 * sheet or the place picker opened later (newer) still closes before a step goes back.
 */
function useStepBack(active: boolean, onBack: () => boolean) {
  const handler = useRef(onBack);
  useEffect(() => { handler.current = onBack; });
  useWebBack(Platform.OS === "web" && active, () => handler.current());
  const held = useRef<ReturnType<typeof newestBack> | null>(null);
  // Every commit puts the listener back on top (the shell may just have re-added its own); the old one stays until then.
  useEffect(() => {
    if (Platform.OS === "web" || !active) return;
    held.current ??= newestBack(BackHandler, () => handler.current());
    held.current.refresh();
  });
  useEffect(() => {
    if (Platform.OS === "web" || !active) return;
    return () => { held.current?.dispose(); held.current = null; };
  }, [active]);
}

type KnownCustomer = { name: string; phone: string; address?: string | null };
// Shipping areas seen online (area id → company), so an order written without a connection still knows it is shipped,
// and the payment methods last offered for shipping orders.
const shippingAreasKey = "checkout.shippingAreas";
const shippingMethodsKey = "checkout.shippingMethods";
async function rememberShippingArea(area: string, company: string | null) {
  const ships = (await vault.get<Record<string, string>>(shippingAreasKey).catch(() => null)) ?? {};
  if (company === null ? !(area in ships) : ships[area] === company) return;
  const next = { ...ships };
  if (company === null) delete next[area]; else next[area] = company;
  await vault.set(shippingAreasKey, next).catch(() => {});
}

export function CheckoutScreen({ cartShape = "bag", sales, catalog, hideAmounts, busy: working, error, run, confirm, customers = [], orders = [], openOrder, confirmationId, confirmationWallet = false, openWalletOrders, walletLocked = false, autofill = false, backToOrders, refresh, queued, keepOffline, outboxActions, newOrder, openCart }: { sales: Sales; catalog: Catalog; hideAmounts: boolean; busy: boolean; error: string; run: (t: () => Promise<void>) => Promise<boolean>; confirm: (selection?: ServiceSelection) => Promise<boolean | void>; customers?: KnownCustomer[]; orders?: Order[]; openOrder?: (id: string) => void; confirmationId?: string; confirmationWallet?: boolean; openWalletOrders?: () => void; walletLocked?: boolean; autofill?: boolean; backToOrders?: () => void; refresh?: () => void;
  /** The order just kept on the phone without a connection, and how to keep one (see ../outbox.ts). */
  queued?: OutboxEntry; keepOffline?: (options: CheckoutOptions | null) => Promise<void>; outboxActions?: OutboxActions; newOrder?: () => void;
  /** Back to her cart, when a price can no longer be given for what is in it. */
  openCart?: () => void;
  /** The cart shape she chose: the animated bag of the send button follows it. */
  cartShape?: BagShape }) {
  const color = usePalette();
  // The send starts at her tap, with the last look at availability: the screen waits from then on, so nothing she would
  // still change behind it is missing from the order.
  const [leaving, setLeaving] = useState(false);
  const busy = working || leaving;
  type Stage = CheckoutStage;
  const [stage, setStage] = useState<Stage>(sales.pending ? "review" : sales.quote || sales.estimate || (sales.fromBalance && sales.balanceQuote && sales.balanceQuote.remaining >= 0) ? "review" : "customer");
  // Door delivery and Sham Cash (20261202150000): what the administration allows now, read when the area is known.
  // undefined while loading; null on a server without the feature. The last answer is kept for offline orders.
  const [options, setOptions] = useState<CheckoutOptions | null | undefined>(undefined);
  const [optionsSaved, setOptionsSaved] = useState(false);
  const [doorErrors, setDoorErrors] = useState(false);
  const [prepaidSent, setPrepaidSent] = useState(false);
  // «شحن عبر …» for the order just sent from a shipping area, for its receipt.
  const [sentShipping, setSentShipping] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<string>();
  const [fieldError, setFieldError] = useState("");
  const [duplicateApproved, setDuplicateApproved] = useState("");
  const [shareError, setShareError] = useState("");
  const [shareCopied, setShareCopied] = useState("");
  // «متحرّك وتفاعلي»: the send button waits, confirms and refuses with the family's bag. The check appears only on the
  // confirmation, which exists only once the server created the order; a failed send shows the bag objecting.
  const animatedIcons = useIconStyle() === "animated";
  // A failed send keeps the bag's warning mark on the button until she sends again (beside the reason above it).
  const [sendFailed, setSendFailed] = useState(false);
  const sendBag = (order?: OrderSend) => animatedIcons
    ? <BagGlyph state={{ count: sales.cart.length }} order={order} shape={cartShape} size={26} color={color.onBrand} accent={color.onBrand} testID={`brand-order-${order ?? "ready"}`} />
    : undefined;
  const c = sales.customer;
  const insets = useSafeAreaInsets();
  const kitHaptic = useKitHaptics();
  const sound = useSound();
  // ---- Keyboard ------------------------------------------------------------------------------------------------
  // The customer and place steps type into fields with «التالي» right under them. The page makes its own room for the
  // keyboard (edge-to-edge Android and iOS keep its full height: useKeyboardReveal) and keeps the field and that button
  // above it. Called before the early returns below, which have no fields and do not use it.
  const { frame: keyboardFrame, scroll: keyboardList, action: keyboardAction, inset: keyboardInset, reveal, onScroll: keyboardScrolled, settle: keyboardSettle } = useKeyboardReveal(useReduceMotion());
  // Offered in the place picker, never chosen for her (owner, 3 December 2026): this customer's area, then her recent ones
  // (four, so the row stays full when the customer's area is also a recent one; the picker shows four at most).
  const placeIdeas = useMemo<PlaceSuggestion[]>(() => {
    const own = customerArea(orders, c.phone);
    return [...(own ? [{ area: own, tag: "منطقة الزبون", tone: "gold" as const }] : []), ...recentAreas(orders, 4).map((area) => ({ area, tag: "سابقاً" }))];
  }, [orders, c.phone]);
  const wallet = sales.fromBalance || !!(sales.pending && "p_team" in sales.pending);
  // A send in flight keeps the summary with a waiting state; only an unconfirmed earlier send shows the recovery card.
  const phase = sendPhase({ pending: sales.pending, sending: sales.sending || leaving });
  const recovering = phase === "recovering";
  // The balance and role prices are read once the checkout opens; the toggle appears only while the administration enables it.
  const [context, setContext] = useState<PersonalContext | null>(null);
  const [contextFailed, setContextFailed] = useState(false);
  const [walletOrders, setWalletOrders] = useState<PersonalOrder[]>();
  useEffect(() => {
    let live = true;
    personalOrders.context(undefined, sales.supervisorSale).then((value) => { if (live) { setContext(value); setContextFailed(false); } }).catch(() => { if (live) { setContext(null); setContextFailed(true); } });
    return () => { live = false; };
  }, [sales.fromBalance, confirmationId, sales.supervisorSale]);
  useEffect(() => {
    if (!confirmationId || !confirmationWallet) return;
    let live = true;
    personalOrders.list().then((value) => { if (live) setWalletOrders(value); }).catch(() => {});
    return () => { live = false; };
  }, [confirmationId, confirmationWallet]);
  const canPayFromBalance = !!context && context.enabled === true && personalCartAccess(context, sales.supervisorSale);
  const estimate = context && sales.fromBalance ? balanceEstimate(context, sales.cart, sales.area) : null;
  // A pre-voucher estimate can exceed the balance even when the authoritative discounted quote fits.
  const balanceBlocked = !!estimate?.short && !sales.rewardVoucher;
  const [saleError, setSaleError] = useState("");
  function pickVoucher(id: string | null) {
    setSaleError(sales.rewardVoucher?.endsWith(":sale") && sales.rewardVoucher !== id
      ? "لم يعد ربح الجائزة مفعلاً. بقي المنتج في السلة بالسعر العادي، راجعي الكمية قبل الإرسال." : "");
    sales.setRewardVoucher(id);
  }
  function selectWheelSale(item: Item, selection: string) {
    if (busy || sales.pending || wallet) return;
    const plan = rewardSaleLine(sales.cart, item);
    if (plan.status === "adjust") {
      setSaleError(`راجعي السلة أولاً. يجب أن تكون كمية هذا المنتج ${item.qty} تماماً. لم تتغيّر الكمية أو القسيمة.`);
      return;
    }
    const product = productIndex(catalog).get(item.product_id);
    if (!product || !Number.isInteger(item.qty) || item.qty < 1 || (product.max_order_qty != null && item.qty > product.max_order_qty)) {
      setSaleError("راجعي توفر منتج الجائزة والكمية المسموحة في الكتالوج.");
      return;
    }
    if (plan.status === "add") sales.upsert(item);
    pickVoucher(selection);
  }
  async function toggleBalance(on: boolean) {
    setFieldError("");
    if (on && walletLocked && !(await confirmOnDevice("استخدام رصيدك المالي في الطلب"))) return;
    // A customer-only sale or coupon must not silently travel to the other channel.
    if (sales.rewardVoucher) pickVoucher(null);
    sales.setFromBalance(on);
    if (on && autofill && context) sales.editCustomer({ ...c, name: c.name || context.name, phone: c.phone || localPhone(context.phone) });
  }
  // The area the options were read for: the next step waits for the chosen area's answer (a shipping area changes the step).
  const [optionsFor, setOptionsFor] = useState<string>();
  useEffect(() => {
    let live = true;
    const area = sales.area || "";
    service.checkoutOptions(area || undefined).then((value) => {
      if (!live) return;
      setOptions(value); setOptionsSaved(false); setOptionsFor(area);
      if (!value) return;
      // The administration's settings are kept from a delivery answer; a shipping area is remembered by itself.
      if (!isShipping(value)) void vault.set("checkout.options", value).catch(() => {});
      else if (value.methods) void vault.set(shippingMethodsKey, value.methods).catch(() => {});
      if (area) void rememberShippingArea(area, isShipping(value) ? value.shipping_company ?? "" : null);
    }).catch(() => {
      // No connection: the last answer saved on the phone (prepaid then waits for a connection).
      void Promise.all([vault.get<CheckoutOptions>("checkout.options"), vault.get<Record<string, string>>(shippingAreasKey).catch(() => null),
        vault.get<PaymentMethod[]>(shippingMethodsKey).catch(() => null)]).then(([saved, ships, shipMethods]) => {
        if (!live) return;
        const company = area ? ships?.[area] : undefined;
        setOptions(company !== undefined ? { door_enabled: false, door_fee: 0, shamcash_enabled: false, prepaid_ready: null,
          methods: Array.isArray(shipMethods) && shipMethods.length ? shipMethods : ["cash"], fulfillment: "shipping", shipping_company: company || null }
          : saved ? { ...saved, prepaid_ready: null } : null);
        setOptionsSaved(company !== undefined || !!saved); setOptionsFor(area);
      }).catch(() => { if (live) { setOptions(null); setOptionsFor(area); } });
    });
    return () => { live = false; };
  }, [sales.area]);
  const choices = !wallet && hasChoices(options);
  // A shipping area: no delivery choice and no street address. The customer pays the company in cash (with its collection
  // fee) or Sham Cash in advance, as the administration offers: a payment step only when there is more than cash.
  const shipping = !wallet && isShipping(options);
  const sendOptions = choices || shipping ? options ?? null : null;
  // Product availability at the customer's governorate (server 20261213100000): checked when she picks it (and again on
  // the area, a quantity, and before the final send); a replacement in the review prices the order again.
  const requoteRef = useRef<() => void>(() => {});
  const availability = useCartAvailability(sales, catalog, { hideAmounts, checkout: sendOptions, requote: () => requoteRef.current() });
  const legacyStock = availability.supported === false;
  const choice = sales.choice;
  // A choice left from another area or from settings that changed falls back to one this order allows.
  useEffect(() => {
    if (!options || wallet || sales.pending || stage === "review" || (!hasChoices(options) && !isShipping(options))) return;
    const next = allowedChoice(sales.choice, options);
    if (next.mode !== sales.choice.mode || next.payment !== sales.choice.payment) sales.setChoice(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, stage]);
  const set = (k: keyof typeof c, v: string) => {
    const edited = { ...c, [k]: v };
    // The field she was asked to fix now passes: a short resolving chime (the error line clears as she types).
    if (fieldError && passes(edited)) sound("inv_fixed");
    setFieldError(""); sales.editCustomer(edited);
  };
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const q = sales.quote;
  const ad = !recovering ? sales.ad : null;
  const adProblem = ad && q ? promiseProblem(ad,q) : "";
  const proposal = adProblem && ad && q && !sales.rewardVoucher
    ? matchDelivery(ad,q,sales.cart,id=>productIndex(catalog).get(id)?.max_profit) : null;
  // The live basket gift tiers (phase 6): their pictures for the gift line and the bar (a quote sends none).
  const tiers = useMemo(() => readBasketTiers(wallet ? context?.basket_offers ?? catalog.basket_offers : catalog.basket_offers),
    [wallet, context?.basket_offers, catalog.basket_offers]);
  const shipped = q?.fulfillment === "shipping";
  const { areas: policies, stale: policyStale, read: readPolicies } = useServiceAreas(!wallet && !confirmationId && (stage === "place" || stage === "review"));
  const listed = policies?.[sales.area || ""];
  // An Express the server refused for this very order is not offered on it again.
  const policy = listed && sales.expressOff ? { ...listed, available: false } : listed;
  const receiptId = confirmationId || (queued?.state === "sent" ? queued.orderId : "");
  const { info: receiptService, refresh: refreshReceipt } = useServiceOrder(receiptId || "", Boolean(receiptId && !wallet && !confirmationWallet));
  const disputed = receiptService?.approval === "dispute" || receiptService?.approval === "unknown";
  const serviceReview = !!q && !shipped && !wallet && !recovering && !!policy;
  const [delivery,setDelivery] = useState<{quote:typeof q;area:string;payer:Payer;checked:boolean;version?:string}>();
  const [consentQuote,setConsentQuote] = useState<{ quote: typeof q; phone: string }>();
  const whatsapp = !!q && consentQuote?.quote === q && consentQuote.phone === c.phone && !!policy;
  const current = delivery?.quote === q ? delivery : undefined;
  // A price asked again keeps the delivery she chose for this area; only her approval of its amount is asked again.
  const picked = (delivery?.area === sales.area ? delivery.payer : sales.chosenExpress?.payer) ?? "regular";
  const margin = q ? q.items.reduce((a,i)=>a+i.profit*i.qty,0)+wheelSaleBonus(q.reward_voucher) : 0;
  // The whole bill she agrees to is the server's quote and the Express on it. When her Express is not to be had any more
  // the order on screen is the regular one, shown against what she agreed to; until the terms are read, what she agreed to
  // stands and nothing is sent on it.
  const express = q && !wallet && !shipped ? (policies ? serviceNow(policy,picked,q,margin,!!ad) : sales.express) : undefined;
  const change = sales.changeFor(express);
  const payer = payerNow({ read: !!policies, policy, express, picked, changed: !!change });
  // Offline, the review falls back to an estimate: the last total the server gave her for this very order stays beside it.
  const { reviewedTotal } = sales;
  const preview = q ? serviceChoice(policy,payer,q,margin,!!ad) : null;
  const checked = !!current?.checked && current.payer === payer && current.version === policy?.updated;
  const policyDoubt = !!q && !recovering && !wallet && !shipped && policyStale && (!!policy || picked !== "regular");
  // She chose Express for another area (or this one left it since): said, for the order now goes as regular delivery.
  const noExpressHere = !!policies && !policy && !policyDoubt && !change && picked !== "regular";
  // On an estimate nobody can say whether Express can still be had: the order is kept with her choice, for her to confirm.
  const wished = shipping ? undefined : sales.chosenExpress;
  const wishedExtra = (who: Payer) => (wished?.payer === who ? wished.extra : 0);
  const estimated = sales.estimate?.total == null ? null : sales.estimate.total + wishedExtra("customer");
  const reviewBlocked = !recovering && !wallet && !shipped && (policyDoubt || (serviceReview ? !checked || !preview?.allowed : payer !== "regular"));
  // Whether she agreed to it on this price or chose it for another area: beside a price that moved, the card says it is gone.
  const expressLost = change && sales.chosenExpress && (express || sales.express) && !express?.extra
    ? `${expressGone(sales.expressOff, policy, sales.chosenExpress.payer, !!preview?.eligible)}. إن وافقتِ يصل بالتوصيل العادي.` : undefined;
  const serviceAreas = useMemo(()=>catalog.areas.map(a=>policies?.[a.id]?.available ? {...a,name:a.name+" · ⚡ Express متاح"} : a),[catalog.areas,policies]);
  const stages = checkoutStages(choices);
  const stageTitles: Record<Stage, string> = { customer: "الزبون", place: shipping ? "الشحن" : choices ? "التوصيل" : "العنوان", payment: "الدفع", review: "المراجعة" };
  const steps = stages.map((key) => stageTitles[key]);
  const stepIndex = stageIndex(stages, stage);
  // The system's Back walks the steps too (checkoutSteps.ts): from «المراجعة» to «الدفع», never out of the order at once.
  // An order sent, being sent or on its receipt leaves as before; a price review in flight keeps the step until it lands.
  const back = checkoutBack(stages, stage, { locked: !!sales.pending || sales.sending || !!confirmationId || !!queued, busy });
  useStepBack(back.kind !== "pass", () => {
    if (back.kind === "pass") return false;
    if (back.kind === "step") { setFieldError(""); if (back.clearQuote) sales.setQuote(null); setStage(back.to); }
    return true;
  });
  // A failed request shows above the button that asked for it; a field problem at the top (checkoutErrors).
  const errors = checkoutErrors({ stage, fieldError, error });
  const previous = sales.pending ? undefined : recentCustomerOrder(orders, c.phone);
  const duplicate = previous && previous.id !== duplicateApproved ? previous : undefined;
  const door = choices && !shipping && choice.mode === "door";
  /** Whether the typed details now pass this step's check (for the «fixed» sound). */
  function passes(edited: typeof c) {
    try {
      if (stage === "customer") { checkoutCustomer({ ...edited, address: edited.address || "---" }); return true; }
      if (stage === "place" && !door && !shipping) return !!sales.province && !!sales.area && edited.address.trim().length >= 3;
    } catch { /* still needs a fix */ }
    return false;
  }
  /** An empty required field (rather than a wrong value) stopped this step. */
  const missing = () => stage === "customer" ? !c.name.trim() || !c.phone.trim()
    : stage === "place" ? !sales.province || !sales.area || door || (!shipping && !c.address.trim()) : false;
  // The wizard's steps: forward rises (the review lands), back falls, each step on its own note (assets/sounds).
  const shownStep = useRef(stepIndex);
  useEffect(() => {
    const before = shownStep.current;
    shownStep.current = stepIndex;
    if (stepIndex > before) sound(stage === "review" ? "step_review" : "step_next", { index: stepIndex });
    else if (stepIndex < before) sound("step_back", { index: stepIndex });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex]);
  // The server refused (a reason appears above the button): its own sound, once per new reason.
  const shownError = useRef(error);
  useEffect(() => {
    if (error && error !== shownError.current) sound("inv_rejected");
    shownError.current = error;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
  // The order was created: the send flourish, once, when its confirmation arrives (not when reopening it).
  const shownConfirmation = useRef(confirmationId);
  useEffect(() => {
    if (confirmationId && confirmationId !== shownConfirmation.current) sound("send");
    shownConfirmation.current = confirmationId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmationId]);
  const [openedAt] = useState(Date.now);
  const offerNow = useOfferTime() ?? openedAt;
  // She changed the order while its price was being asked: that price was dropped, and the next one is hers to ask for.
  const [orderMoved, setOrderMoved] = useState(false);
  const priceLanded = (answer: unknown) => { setOrderMoved(answer === undefined); return answer !== undefined; };
  function review() {
    // A price in doubt puts the area's Express terms in doubt too: both are read before anything is said about either.
    const again = !wallet && (unsure || policyStale);
    void run(async () => {
      setOrderMoved(false);
      if (priceLanded(await sales.review(catalog, sendOptions, undefined, offerNow, again ? readPolicies() : undefined))) setStage("review");
    });
  }
  // The price on the review is the server's word when it was asked. A synced change to one of her products or to the
  // area's fee, an offer that ended, a draft reopened later or a send refused for its price make it the last price she
  // reviewed: it is asked again, once for each of those moments (never on a timer), and nothing is sent meanwhile.
  const shownQuote = wallet ? sales.balanceQuote : q;
  const stamp = useMemo(() => priceStamp(catalog, sales.cart, sales.area, offerNow), [catalog, sales.cart, sales.area, offerNow]);
  const reviewing = stage === "review" && !recovering && !sales.pending && !confirmationId && !queued;
  const moved = reviewing && !!shownQuote && sales.checked && sales.stamp !== null && sales.stamp !== stamp;
  useEffect(() => {
    if (moved && !busy) sales.uncheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved, busy]);
  const unsure = reviewing && !!shownQuote && !sales.checked;
  // The delivery and payment choices of this area are part of what is asked: a review reopened waits for them.
  const optionsRead = wallet || (options !== undefined && optionsFor === (sales.area || ""));
  const askedFor = useRef(-1);
  useEffect(() => {
    // Any other refusal keeps its reason on screen; asking again is then her choice (the button beside it).
    if (!unsure || busy || !optionsRead || askedFor.current === sales.unchecks || (error && !quoteRefused(error))) return;
    askedFor.current = sales.unchecks;
    review();
  });
  // On the review itself (a product replaced there) nothing else would ask for the changed order's price.
  useEffect(() => { if (orderMoved && reviewing && !busy && optionsRead && !shownQuote && !sales.estimate) review(); });
  useEffect(() => { requoteRef.current = () => { if (stage === "review") review(); }; });
  // The server refused the send for availability: back to the place step, where each named line says why; the cart and
  // the customer stay as they were.
  const refusedAt = sales.refusal?.at;
  const [seenRefusal, setSeenRefusal] = useState(refusedAt);
  if (refusedAt !== seenRefusal) {
    setSeenRefusal(refusedAt);
    if (refusedAt && stage !== "customer" && stage !== "place") setStage("place");
  }
  // The quote of the refused send is dropped with it.
  useEffect(() => {
    if (refusedAt) sales.setQuote(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refusedAt]);
  /** Lines that still need her before the order can go (consent to wait, a removal or replacement). */
  const availabilityStop = (check = availability.merged) => {
    const stop = blockingLines(sales.cart, check, sales.province, sales.area);
    const uncovered = wallet && check?.items.some((line) => line.state === "no_coverage");
    return stop.consent.length || stop.removal.length || stop.area || uncovered ? stop : null;
  };
  /** Picks the basket gift (null removes it) and prices the order again: the gift adds nothing to its totals. */
  function pickGift(gift: string | null) {
    void run(async () => { priceLanded(await sales.pickBasketGift(gift, catalog, sendOptions, offerNow)); });
  }
  // The first field that needs a fix takes the focus (and so the keyboard and the reveal above it), so she never hunts
  // for it under a banner. A picker has no field to focus: its error line says what to choose.
  const nameInput = useRef<React.ComponentRef<typeof TextInput>>(null), phoneInput = useRef<React.ComponentRef<typeof TextInput>>(null), addressInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusField = (field: React.RefObject<React.ComponentRef<typeof TextInput> | null>) => setTimeout(() => field.current?.focus(), 0);
  function next() {
    setFieldError("");
    try {
      if (stage === "customer") {
        try { checkoutCustomer({ ...c, address: c.address || "---" }); }
        catch (e) { focusField(c.name.trim().length < 1 ? nameInput : phoneInput); throw e; }
        // Release the focused field before Android removes it and looks for
        // another native editor in the retained tabs. Validation keeps focus.
        Keyboard.dismiss();
        setStage("place");
      }
      else if (stage === "place") {
        if (!sales.province || !sales.area) throw Error("اختاري المحافظة والمنطقة.");
        if (availabilityStop()) throw Error("راجعي توفّر المنتجات المعلّمة أدناه قبل المتابعة.");
        if (shipping) checkoutCustomer(c, true);
        else if (door) {
          if (Object.keys(doorProblems(choice.door)).length) { setDoorErrors(true); throw Error("أكملي عنوان باب المنزل: الشارع والبناء والطابق."); }
          checkoutCustomer({ ...c, address: doorSentence(choice.door) });
        } else {
          if (c.address.trim().length < 3) { focusField(addressInput); throw Error(choices ? "اكتبي عنوان نقطة الاستلام في الشارع." : "اكتبي عنواناً تفصيلياً."); }
          checkoutCustomer(c);
        }
        Keyboard.dismiss();
        if (choices) setStage("payment"); else review();
      } else if (stage === "payment") {
        Keyboard.dismiss();
        review();
      }
    } catch (e) { setFieldError((e as Error).message); sound(missing() ? "inv_required" : "inv_value"); }
  }
  const sendingNow = useRef(false);
  async function send() {
    if (sendingNow.current) return;
    sendingNow.current = true;
    setLeaving(true);
    try { await sendOnce(); } finally { sendingNow.current = false; setLeaving(false); }
  }
  async function sendOnce() {
    setSendFailed(false);
    // A last look before the order leaves: availability may have moved since the review (the server checks again too).
    if (!sales.pending) {
      const result = await availability.now();
      // Keep the reviewed packet and its single request id across a disconnect. Never reuse
      // a check superseded by a refusal, an estimate, or a balance-funded purchase.
      const fresh = result !== "offline" ? result
        : q && !wallet && availability.merged === availability.check
          ? reviewedAvailability(availability.check, sales.province, sales.area, sales.cart) : null;
      if (!fresh) {
        sales.setQuote(null); setStage("place");
        setFieldError("تعذّر تأكيد التوفّر الآن. تحققي من الاتصال وأعيدي المحاولة.");
        return;
      }
      if (fresh !== "legacy" && availabilityStop(fresh)) {
        sales.setQuote(null); setStage("place");
        setFieldError("تغيّر توفّر بعض المنتجات منذ المراجعة. راجعيها أدناه قبل الإرسال.");
        return;
      }
    }
    setPrepaidSent(!wallet && !!q?.payment_method && choice.payment === "shamcash_prepaid");
    setSentShipping(!wallet && q?.fulfillment === "shipping" ? shippingLine(q) : "");
    if (reviewBlocked) return;
    const sent = await confirm(serviceReview && preview?.selection ? {...preview.selection,whatsapp} : undefined);
    // Not sent (refused, cancelled or no answer): the bag objects for a moment beside the reason above.
    if (sent === false && animatedIcons) setSendFailed(true);
  }
  if (confirmationId && confirmationWallet) {
    const placed = walletOrders?.find((order) => order.id === confirmationId);
    return <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      {placed ? <Receipt title={`استلم النظام طلبك رقم ${placed.order_no}.`} number={placed.order_no} rows={[
        { label: "الزبون", value: placed.customer_name },
        { label: "خُصم من رصيدك", value: hide(placed.total), strong: true },
        { label: "أجرة التوصيل", value: hide(placed.delivery_fee) },
        ...((placed.discount ?? 0) + (placed.delivery_discount ?? 0) > 0 ? [{ label: "وفّرتِ بعرض الإدارة", value: hide((placed.discount ?? 0) + (placed.delivery_discount ?? 0)) }] : []),
        { label: "الحالة", value: personalOrderState(placed.state) },
        { label: "التاريخ", value: formatDate(placed.created_at) },
      ]} /> : <Banner tone="success" message="استلم النظام طلبك وحجز ثمنه من رصيدك. جارٍ تحميل رقمه وتفاصيله." />}
      <Button send completed title="أُرسل الطلب" onPress={() => {}} completedIcon={sendBag("sent")} />
      {openWalletOrders && <Button title="سجل طلباتي من الرصيد" onPress={openWalletOrders} />}
      {backToOrders && <Button title="العودة إلى طلباتي" variant="ghost" onPress={backToOrders} />}
    </ScrollView>;
  }
  if (queued && outboxActions) {
    const sent = queued.state === "sent";
    return <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <View style={{ alignItems: "center", gap: space.sm, paddingTop: space.md }} accessibilityLiveRegion="polite">
        <StateGlyph key={queued.state} meaning={sent ? "done" : queued.state === "failed" ? "problem" : queued.state === "review" ? "attention" : "info"} size={52} />
        <Txt kind="title" style={{ textAlign: "center" }} accessibilityRole="header">{sent ? "أُرسل الطلب المحفوظ" : (Platform.OS === "web" ? "حُفظ الطلب على هذا الجهاز" : "حُفظ الطلب على هذا الهاتف")}</Txt>
        <Txt tone="soft" style={{ textAlign: "center" }}>{sent
          ? "عاد الاتصال واستلم النظام الطلب."
          : queued.state === "failed" ? "لم يُرسل الطلب. السبب أدناه."
          : queued.state === "review" ? "لم يُرسل الطلب بعد. راجعي ما يلي وأكّدي كيف يُرسل."
          : asksFirst(queued) ? "اخترتِ Express، فلا يُرسل وحده. حين يعود الاتصال نعرض شروطه وإجمالي الطلب وربحك الآن، ويُرسل بعد تأكيدك."
          : "يُرسل تلقائياً حين يعود الاتصال، بالمعرّف نفسه فلا يتكرر. إن تغيّر السعر نطلب موافقتك أولاً."}</Txt>
      </View>
      {sent && <OrderServiceStatus info={receiptService} onRefresh={refreshReceipt} hideAmounts={hideAmounts} />}
      <OutboxCard entry={queued} hideAmounts={hideAmounts} actions={outboxActions} receipt />
      {newOrder && <Button title="طلب جديد" icon={Plus} onPress={newOrder} />}
      {backToOrders && <Button title="العودة إلى طلباتي" variant="ghost" onPress={backToOrders} />}
    </ScrollView>;
  }
  if (confirmationId) {
    const placed = orders.find((order) => order.id === confirmationId);
    return <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      {placed ? <Receipt title={receiptService ? "استلم النظام طلبك بنجاح" : `استلم النظام طلبك رقم ${placed.order_no}.`} number={placed.order_no} rows={[
        { label: "الزبون", value: placed.customer_name },
        { label: sentShipping ? totalLabel(placed.payment?.method ?? "cash", true, placed.payment?.status === "paid") : "المبلغ الإجمالي شامل التوصيل", value: hide(receiptService?.total ?? placed.total), strong: true },
        { label: sentShipping ? "أجرة الشحن" : "أجرة التوصيل", value: hide(receiptService?.fee ?? placed.delivery_fee) },
        ...(sentShipping && Number(placed.payment?.collection_fee) > 0 ? [{ label: "رسوم التحصيل", value: hide(Number(placed.payment?.collection_fee)) }]
          : sentShipping && placed.payment?.method === "shamcash_prepaid" ? [{ label: "رسوم التحصيل", value: hide(0) + " · لا تُحسب مع الدفع المسبق" }] : []),
        ...(sentShipping ? [{ label: "الاستلام", value: sentShipping + " · من فرع الشركة" }] : []),
        ...(placed.payment?.delivery_mode === "door" ? [{ label: "منها توصيل لباب المنزل", value: hide(placed.payment.door_fee) }] : []),
        ...orderOfferRows(readOrderOffer(placed)).map((row) => ({ label: row.label, value: hide(-row.amount) })),
        ...(placed.payment && (placed.payment.method !== "cash" || sentShipping)
          ? [{ label: "طريقة الدفع", value: placed.payment.method_label ?? methodLabel(placed.payment.method, !!sentShipping) }] : []),
        { label: "التاريخ", value: formatDate(placed.created_at) },
      ]}>
        <OrderServiceStatus receipt hideAmounts={hideAmounts} info={receiptService} />
        {!sentShipping && !receiptService && !disputed && !hideAmounts && <PriceShare total={placed.total} phone={placed.customer_phone} no={placed.order_no}/>}
        <Button title={receiptService ? "مشاركة ملخّص السعر فقط" : "مشاركة تأكيد الطلب"} variant="ghost" disabled={hideAmounts || disputed} onPress={() => {
          setShareError("");
          setShareCopied("");
          // A dismissed share sheet is not a failure; a browser without one copies the text instead.
          void shareText(`NatureCare · طلب ${placed.order_no}\nإجمالي طلبك ${hide(receiptService?.total ?? placed.total)} شامل ${sentShipping ? "الشحن" : "التوصيل"}\n${formatDate(placed.created_at)}`)
            .then((result) => {
              const notice = textShareNotice(result);
              if (result === "copied") setShareCopied(notice ?? "");
              else if (notice) setShareError(notice);
            });
        }} />
      </Receipt> : receiptService?.number ? <Receipt title="استلم النظام طلبك بنجاح" number={receiptService.number}
        rows={[{ label: "المبلغ الإجمالي شامل التوصيل", value: hide(receiptService.total), strong: true }]}>
        <OrderServiceStatus receipt hideAmounts={hideAmounts} info={receiptService} />
      </Receipt> : <Banner tone="success" message="استلم النظام طلبك. جارٍ تحميل رقمه وتفاصيله." />}
      {!!shareError && <Banner tone="warning" message={shareError} />}
      {!!shareCopied && <Banner tone="success" message={shareCopied} />}
      {(placed ? placed.payment?.method === "shamcash_prepaid" : prepaidSent) && <PrepaidCodeCard orderId={confirmationId} hideAmounts={hideAmounts} refreshKey={placed?.payment?.status} />}
      <Button send completed title="أُرسل الطلب" onPress={() => {}} completedIcon={sendBag("sent")} />
      {placed && openOrder && <Button title="فتح تفاصيل الطلب" onPress={() => openOrder(confirmationId)} />}
      {!placed && refresh && <Button title="تحديث تفاصيل الطلب" variant="secondary" onPress={refresh} loading={busy} />}
      {backToOrders && <Button title="العودة إلى طلباتي" variant="ghost" onPress={backToOrders} />}
    </ScrollView>;
  }
  // The foot is padded by the part of the page the keyboard covers, so the list ends on the keyboard and everything in
  // it, «التالي» included, can be scrolled above it. The padding sits inside this frame, whose outer box (what the
  // keyboard is measured against) never changes. The web has no keyboard events: KeyboardRoom measures the browser's
  // on-screen keyboard (visualViewport) instead and keeps the field and the step's action above it (reveal).
  // A request that failed (a price review, the send), right above the button that asked for it: the place and payment
  // steps' review buttons and the review's send, with the way to try again, the inputs untouched. On the review nothing
  // comes between the reason and the send, so what she can do about it (askAgain, her cart) sits right below it.
  const actionError = !!errors.action && <Banner tone="danger" message={errors.action}
    action={!sales.pending && !busy && (stage === "place" || stage === "payment") ? { title: "إعادة المحاولة", onPress: next } : undefined} />;
  const movedNote = orderMoved && !errors.action && !busy && <Banner tone="info" message="غيّرتِ الطلب ونحن نحسب سعره، فلم نعتمد السعر السابق. حين تنتهين راجعي السعر من جديد." />;
  const askAgain = stage === "review" && !!errors.action && !sales.pending && !busy && (unsure || (!shownQuote && !sales.estimate));
  const voucherAdvice = !sales.pending && <RewardAdvice key={sales.owner} channel={wallet ? "personal" : "customer"}
    items={sales.cart} area={sales.area} province={sales.province} team={wallet ? context?.team_id : null}
    gift={sales.basketGift} selected={sales.rewardVoucher} choose={pickVoucher} hidden={hideAmounts} disabled={busy} browse={newOrder} />;
  const checkoutFrame = (children: React.ReactNode) => Platform.OS === "web"
    ? <KeyboardRoom reveal style={{ flex: 1 }}>{children}</KeyboardRoom>
    : <View ref={keyboardFrame} collapsable={false} style={{ flex: 1, paddingBottom: keyboardInset }}>{children}</View>;
  return checkoutFrame(<>
    <ScrollView ref={keyboardList} style={{ flex: 1 }} contentContainerStyle={{ padding: space.md, gap: space.md }} keyboardShouldPersistTaps="handled"
      // Android's cursor-only scroll can interrupt the measured reveal of the field and the action.
      scrollsChildToFocus={Platform.OS === "android" && stage === "place" && keyboardInset > 0 ? false : undefined}
      scrollEventThrottle={32} onScroll={keyboardScrolled} onScrollEndDrag={keyboardScrolled} onMomentumScrollEnd={keyboardScrolled}
      onLayout={(event) => keyboardSettle(event.nativeEvent.layout.height)}>
      {/* The kit Fields ask to be revealed on focus and when an error arrives: this page answers with the field and the
          step's primary action (wrapped below in keyboardAction) kept above the keyboard. On the web KeyboardRoom does
          that (checkoutFrame) and useKeyboardReveal's own answer stands aside. */}
      <KeyboardFocus.Provider value={reveal}>
      <StepTrack steps={steps} current={stepIndex} onStep={sales.pending ? undefined : (index) => {
        if (index >= stepIndex) return;
        setFieldError(""); if (stage === "review") sales.setQuote(null); setStage(stages[index]);
      }} />
      {ad && <Card style={{ gap: space.sm }}>
        <Row label="سعر الإعلان شامل التوصيل" value={formatMoney(ad.total)} strong tone="brand" />
        <Txt kind="small">{ad.title} · أجرة التوصيل المحتسبة {formatMoney(ad.delivery)}</Txt>
        {q && stage === "review" ? <>
          <Row label="الإجمالي حسب العنوان" value={formatMoney(q.total)} />
          {adProblem ? <>
            <Banner tone="warning" message={adProblem} />
            {q.total !== ad.total && <Txt>{q.total>ad.total ? "السلة أعلى بمقدار " : "السلة أقل بمقدار "}{formatMoney(Math.abs(q.total-ad.total))}</Txt>}
            {proposal ? <>
              <Txt>لمطابقة السعر، يصبح ربح القطعة من {productIndex(catalog).get(proposal.id)?.name} {hide(proposal.after)} بدلاً من {hide(proposal.before)}. تبقى أجرة العنوان الفعلية كما هي.</Txt>
              <Button variant="secondary" title="أوافق على تعديل ربحي لهذا الطلب" disabled={busy} onPress={()=>void run(()=>sales.matchAdvertisedOrder(catalog, offerNow))} />
            </> : <Txt kind="small">راجعي السلة والعنوان. إذا تعذّرت المطابقة، راجعي الإعلان مع الزبونة قبل بدء طلب جديد.</Txt>}
          </> : <Txt tone="success">الإجمالي يطابق سعر الإعلان</Txt>}
        </> : <Txt kind="small" tone="soft">سنتحقق من التطابق بعد تحديد عنوان الزبونة.</Txt>}
      </Card>}
      {!!errors.top && <Banner tone="danger" message={errors.top} />}
      {stage === "review" && !recovering && !legacyStock && <WaitingSummary availability={availability} catalog={catalog} />}
      {stage === "review" && !wallet && !recovering && legacyStock && <StockReviewCard sales={sales} catalog={catalog} hideAmounts={hideAmounts} requote={review} />}
      {stage === "customer" && (
        <Card style={{ gap: space.md }}>
          {(canPayFromBalance || sales.fromBalance) && <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: touch }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt style={{ fontFamily: "ArabicBold" }}>اطلب وادفع من رصيدي</Txt>
                <Txt kind="caption" tone="soft">بسعر الكلفة دون ربحك، ويُخصم من رصيدك المالي.</Txt>
              </View>
              {/* The kit's switch (identity, motion, reduced motion, keyboard) instead of the platform default. */}
              <FlexSwitch accessibilityLabel="اطلب وادفع من رصيدي" value={sales.fromBalance} disabled={busy || !!ad}
                onValueChange={(on) => void toggleBalance(on)} trackColor={{ true: color.brand, false: color.lineStrong }} />
            </View>
            {sales.fromBalance && <Banner tone="info" message={balanceNotice} />}
            {sales.fromBalance && !estimate && !contextFailed && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">جارٍ قراءة رصيدك…</Txt>}
            {sales.fromBalance && contextFailed && <Banner tone="warning" message="تعذّرت قراءة رصيدك الآن. تحققي من الاتصال ثم أعيدي المحاولة." />}
            {estimate && !estimate.short && <Row label="رصيدك المتاح" value={hide(estimate.available)} />}
            {estimate && !!sales.rewardVoucher && <Txt kind="small" tone="soft">يظهر المبلغ بعد القسيمة في المراجعة قبل الخصم من رصيدك.</Txt>}
            {estimate && !estimate.short && !sales.rewardVoucher && <Row label={estimate.fee == null ? "ثمن المنتجات (قبل التوصيل)" : "ثمن الطلب مع التوصيل"} value={hide(estimate.fee == null ? estimate.items - estimate.discount : estimate.total)} />}
            {estimate && <OffersCard offers={context?.offers} items={estimate.counted} applied={estimate.applied} hidden={hideAmounts} />}
            {balanceBlocked && <Banner tone="danger" message={balanceShort} />}
          </View>}
          {voucherAdvice}
          {!!saleError && <Banner tone="warning" message={saleError} />}
          <RewardVoucherEntry key={`${sales.owner}:${wallet ? "personal" : "customer"}`} channel={wallet ? "personal" : "customer"} selected={sales.rewardVoucher} onSelect={pickVoucher} onWheelSale={wallet ? undefined : selectWheelSale} hidden={hideAmounts} disabled={busy || !!sales.pending} />
          {!!customers.length && <SearchSelect label="زبون سابق" placeholder="البحث بالاسم أو الرقم" value={selectedCustomer || ""}
            options={customers.map((customer) => ({ id: customer.phone, name: customer.name, detail: isolateLtr(formatPhone(customer.phone)), keywords: localPhone(customer.phone) }))}
            onChange={(phone) => { const customer = customers.find((item) => item.phone === phone); if (customer) {
              sales.editCustomer({ ...c, name: customer.name, phone: localPhone(customer.phone), address: c.address || customer.address || "" });
              setSelectedCustomer(phone); setFieldError("");
            } }} />}
          {selectedCustomer && <Txt kind="small" tone="brand">رقم الزبون المختار {isolateLtr(formatPhone(c.phone))}</Txt>}
          <Field inputRef={nameInput} error={fieldError && c.name.trim().length < 2 ? "اكتبي اسم الزبون" : undefined} label="اسم الزبون" value={c.name} maxLength={120} onChangeText={(v) => { setSelectedCustomer(undefined); set("name", v); }} autoComplete="name" />
          <SyrianMobileField inputRef={phoneInput} error={fieldError ? getSyrianMobileError(c.phone) ?? undefined : undefined} label="رقم موبايل الزبون" value={c.phone} onChangeText={(v) => { setSelectedCustomer(undefined); set("phone", v); }} autoComplete="tel" />
          <View ref={keyboardAction} collapsable={false}>
            <Button title="التالي" sound={null} disabled={sales.fromBalance && (!estimate || balanceBlocked)} onPress={next} />
          </View>
        </Card>
      )}
      {stage === "place" && (
        <Card style={{ gap: space.md }}>
          {/* One sheet chooses both (owner, 3 December 2026): search over every area, the governorates, «غرس الدبوس». */}
          <PlacePicker provinces={catalog.provinces} areas={serviceAreas} province={sales.province} area={sales.area} suggestions={placeIdeas}
            provinceError={fieldError && !sales.province ? "اختاري المحافظة" : undefined} areaError={fieldError && !sales.area ? "اختاري المنطقة" : undefined}
            onPicking={() => setFieldError("")} onChange={(province, area) => sales.setPlace(province, area)} onHaptic={kitHaptic} bottomInset={insets.bottom} />
          {!legacyStock && <PlaceAvailabilityCard availability={availability} sales={sales} catalog={catalog} />}
          {!!sales.area && voucherAdvice}
          {choices && !shipping && options && <DeliveryModeChoice options={options} choice={choice} onChange={(next) => { setFieldError(""); setDoorErrors(false); sales.setChoice(next); }} />}
          {policy && !shipping && <Txt tone="success">{policy.rural ? "عادي · حتى ٧٢ ساعة للريف" : "عادي · خلال ٤٨ ساعة"}{policy.available ? " · Express بأجرة ×"+policy.factor+" عند قبول الكابتن. قارني المبلغ في المراجعة." : ""}</Txt>}
          {shipping ? <ShippingNotice company={options?.shipping_company} methods={allowedMethods(options)} />
          : door ? <DoorFields door={choice.door} showErrors={doorErrors} onChange={(d) => { setFieldError(""); sales.setChoice({ ...choice, door: d }); }} />
          : <Field inputRef={addressInput} error={fieldError && c.address.trim().length < 3 ? (choices ? "اكتبي عنوان نقطة الاستلام" : "اكتبي عنواناً تفصيلياً") : undefined} label={choices ? "عنوان نقطة الاستلام في الشارع" : "العنوان التفصيلي"} multiline maxLength={1000} value={c.address} onChangeText={(v) => set("address", v)} />}
          <Field label={shipping ? "ملاحظة للطلب (اختياري)" : "ملاحظة للكابتن (اختياري)"} multiline maxLength={1000} value={c.note} onChangeText={(v) => set("note", v)} />
          {estimate && <OffersCard offers={context?.offers} items={estimate.counted} applied={estimate.applied} hidden={hideAmounts} />}
          {balanceBlocked && <Banner tone="danger" message={balanceShort} />}
          <View ref={keyboardAction} collapsable={false} style={{ gap: space.md }}>
            {actionError}
            {movedNote}
            <Button title={choices ? "التالي: طريقة الدفع" : shipping ? "مراجعة السعر وأجرة الشحن" : "مراجعة السعر وأجرة التوصيل"} loading={busy} disabled={balanceBlocked || (options === undefined || optionsFor !== (sales.area || "")) && !wallet} sound={null} onPress={next} />
          </View>
          <Button variant="ghost" title="رجوع" sound={null} onPress={() => setStage("customer")} />
        </Card>
      )}
      {stage === "payment" && choices && options && (
        <Card style={{ gap: space.md }}>
          <Txt kind="heading">طريقة الدفع</Txt>
          <PaymentChoice options={options} choice={choice} offline={optionsSaved} onChange={(next) => { setFieldError(""); sales.setChoice(next); }} />
          {actionError}
          {movedNote}
          <Button title={shipping ? "مراجعة السعر وأجرة الشحن" : "مراجعة السعر وأجرة التوصيل"} loading={busy} sound={null} onPress={next} />
          <Button variant="ghost" title="رجوع" sound={null} onPress={() => setStage("place")} />
        </Card>
      )}
      {stage === "review" && (
        <Card style={{ gap: space.sm }}>
          {recovering ? (
            <Banner tone="warning" message={sales.pending && needsPaymentCheck(sales.pending)
              ? "هذا طلب سبق إرساله ولم يصلنا تأكيده. عند الضغط نتحقّق أولاً، ونعيد الإرسال بالمعرّف نفسه فقط إذا لم نجد طلباً مؤكداً."
              : "هذا طلب سبق إرساله ولم يصلنا تأكيده. اضغطي للتحقق من نفس الإرسال، ولن يُنشأ طلب ثانٍ."} />
          ) : wallet ? (
            sales.balanceQuote && (
              <>
                <Txt kind="title">مراجعة الطلب</Txt>
                <Banner tone="info" message={balanceNotice} />
                <Txt selectable>{c.name} · {isolateLtr(formatPhone(c.phone))}</Txt>
                <Txt tone="soft" selectable>{c.address}</Txt>
                {soldLines(sales.balanceQuote.items).map((i, n) => <Row key={n} label={`${i.name} × ${i.qty}`} value={hide(i.unit_price * i.qty)} />)}
                <QuoteFreeLines lines={sales.balanceQuote.items} arrive tiers={tiers} testID="balance-free-lines" />
                <Row label="قيمة المنتجات (بسعر الكلفة)" value={hide(sales.balanceQuote.items_total)} />
                <Row label="أجرة التوصيل" value={hide(sales.balanceQuote.delivery_fee)} />
                {(sales.balanceQuote.offers_applied ?? []).filter((a) => Number(a.discount) > 0).map((a, n) => <Row key={n}
                  label={a.scope === "product" ? `عرض ${a.product_name ?? "المنتج"}` : `عرض الإدارة${a.label ? " · " + a.label : ""}`} value={hide(-Number(a.discount))} tone="success" />)}
                <RewardVoucherReceipt value={sales.balanceQuote.reward_voucher} money={hide} />
                {!!sales.balanceQuote.delivery_discount && !sales.balanceQuote.reward_voucher && <Row label="توصيل مجاني (عرض الإدارة)" value={hide(-sales.balanceQuote.delivery_discount)} tone="success" />}
                <Row label="يُخصم من رصيدك" value={hide(sales.balanceQuote.total)} strong tone="brand" />
                <Row label="رصيدك المتاح" value={hide(sales.balanceQuote.available)} />
                <Row label="المتبقي بعد الطلب" value={hide(sales.balanceQuote.remaining)} />
                {sales.balanceQuote.remaining < 0 && <Banner tone="danger" message={balanceShort} />}
                {/* Basket gifts, just before she confirms (owner, 7 December 2026): what still reaches a gift, or the
                    suggestion once the basket reaches one. */}
                <QuoteBasket basket={sales.balanceQuote.basket} tiers={tiers} arrive hideAmounts={hideAmounts} balance testID="balance-basket" />
                <QuoteBasketGift basket={sales.balanceQuote.basket} busy={busy || !!change} testID="balance-basket-gift" onPick={pickGift} />
              </>
            )
          ) : sales.estimate && !q ? (
            <>
              <Txt kind="title">مراجعة الطلب دون اتصال</Txt>
              <Banner tone="warning" message={`لا يوجد اتصال بالنظام. الأسعار تقديرية من النسخة المحفوظة على ${Platform.OS === "web" ? "هذا الجهاز" : "الهاتف"}، ويتحقق منها النظام عند الإرسال؛ إن تغيّرت نطلب موافقتك قبل الإرسال.`} />
              <Txt selectable>{c.name} · {isolateLtr(formatPhone(c.phone))}</Txt>
              <Txt tone="soft">{[sales.estimate.place, shipping ? shippingLine(options) : c.address].filter(Boolean).join(" · ")}</Txt>
              {soldLines(sales.estimate.lines).map((i, n) => <Row key={n} label={`${i.name} × ${i.qty}`} value={hide(i.unit_price * i.qty)} />)}
              <QuoteFreeLines lines={sales.estimate.lines} testID="estimate-free-lines" />
              <Row label="قيمة المنتجات" value={hide(sales.estimate.items_total)} />
              <Row label={shipping ? "أجرة الشحن" : "أجرة التوصيل"} value={sales.estimate.delivery_fee == null ? "تُحسب عند الإرسال" : hide(sales.estimate.delivery_fee)} />
              {door && <Row label="منها توصيل لباب المنزل" value={options ? hide(options.door_fee) : "—"} tone="soft" />}
              {shipping && choice.payment === "cash" && <Row label="رسوم التحصيل" value="تُحسب عند الإرسال" tone="soft" />}
              {shipping && choice.payment === "shamcash_prepaid" && <CollectionRow method="shamcash_prepaid" fee={0} money={hide} />}
              {(choices || shipping) && <Row label="طريقة الدفع" value={methodLabel(choice.payment, shipping)} tone="soft" />}
              {wished && <Row label={(wished.payer === "profit" ? "فرق Express من ربحك" : "فرق Express على الزبون") + (wished.extra ? " (آخر ما راجعتِه)" : "")} value={wished.extra ? hide(wished.extra) : "يُحسب عند الاتصال"} />}
              <Row label="ربحك المتوقع" value={hide(sales.estimate.profit - wishedExtra("profit"))} tone="success" />
              <Row label={totalLabel(choice.payment, shipping) + " (تقديري)"} value={estimated == null ? "—" : hide(estimated)} strong tone="brand" />
              {!!reviewedTotal && reviewedTotal !== estimated && <Banner tone="warning" message={`آخر إجمالي راجعتِه من النظام ${hide(reviewedTotal)}، وهذا تقدير من أسعار جهازك. يتحقق النظام من السعر قبل أن يُسجَّل الطلب.`} />}
              {wished && <View testID="estimate-express"><Banner tone="info" message="اخترتِ Express، ولا يمكن التحقق من شروطه دون اتصال. لن يُرسل الطلب وحده: حين يعود الاتصال نعرض لك شروطه والإجمالي وربحك، ثم تؤكدين إرساله مع Express أو بالتوصيل العادي." /></View>}
              {readOrderTiers(catalog.order_offers).length > 0 && <Txt kind="caption" tone="soft">عرض السلة (الخصم أو التوصيل المجاني) يحسبه النظام عند الإرسال، فلا يظهر في هذا التقدير.</Txt>}
            </>
          ) : (
            q && (
              <>
                <Txt kind="title">مراجعة الطلب</Txt>
                <Txt selectable>{c.name} · {isolateLtr(formatPhone(c.phone))}</Txt>
                <Txt tone="soft">{shipped ? [catalog.areas.find((a) => a.id === sales.area)?.name, shippingLine(q)].filter(Boolean).join(" · ") : sales.orderCustomer().address}</Txt>
                {shipped && <Txt kind="small" tone="soft">{q.payment_method === "shamcash_prepaid"
                  ? "يحوّل الزبون المبلغ بشام كاش مسبقاً إلى رمز الإدارة، فتُشحن الطلبية بعد تأكيد الدفع ويستلمها من فرع الشركة دون أي مبلغ."
                  : "يستلم الزبون الطلب من فرع شركة الشحن ويدفع المبلغ نقداً للشركة، ومعه رسوم التحصيل."}</Txt>}
                {q.payment_method && <PaymentTags payment={{ delivery_mode: q.delivery_mode ?? "street", door_fee: q.door_fee ?? 0, method: q.payment_method,
                  status: q.payment_method === "shamcash_prepaid" ? "awaiting" : "due" }} />}
                {!!sales.offerNotice && <Banner tone="warning" message={sales.offerNotice} />}
                {soldLines(q.items).map((i, n) => <QuoteLine key={`${i.product_id ?? ""}:${n}`} line={i} />)}
                <QuoteFreeLines lines={q.items} arrive tiers={tiers} testID="quote-free-lines" />
                <Row label="قيمة المنتجات" value={formatMoney(q.items_total)} />
                {!q.reward_voucher && <OfferSavings amount={quoteSavings(q, catalog)} label="توفير الزبونة بالعروض" testID="quote-savings" />}
                {q.delivery_mode === "door" && q.area_fee != null ? <>
                  <Row label="أجرة المنطقة" value={formatMoney(q.area_fee)} />
                  <Row label="توصيل لباب المنزل" value={plusMoney(q.door_fee ?? 0)} />
                </> : <Row label={shipped ? "أجرة الشحن" : "أجرة التوصيل"} value={formatMoney(q.delivery_fee)} />}
                {shipped && <CollectionRow method={q.payment_method} fee={q.collection_fee} money={formatMoney} base={q.items_total + q.delivery_fee} />}
                {/* The basket tier (stage C2): what it took off the products and the delivery; the total below is net. */}
                <OrderOfferRows source={q} money={q.reward_voucher ? hide : formatMoney} testID="quote-order-offer-rows" />
                {q.payment_method && <Row label="طريقة الدفع" value={methodLabel(q.payment_method, shipped)} />}
                <Row label="ربحك المتوقع" value={hide(serviceReview && preview?.allowed ? preview.profit : margin)} tone="success" />
                {serviceReview ? <DeliveryReview settled={!unsure && !change && !policyDoubt} q={q} policy={policy} margin={margin} ad={!!ad} phone={c.phone} payer={payer} checked={checked} hide={hide} whatsapp={whatsapp} consent={()=>setConsentQuote(whatsapp ? undefined : {quote:q, phone:c.phone})}
                  pick={value=>{ setDelivery({quote:q,area:sales.area,payer:value,checked:false,version:policy?.updated});
                    if (value !== picked) sales.agreeExpress(serviceNow(policy,value,q,margin,!!ad)); }}
                  approve={()=>{ setDelivery({quote:q,area:sales.area,payer,checked:!checked,version:policy?.updated}); if (express) sales.agreeExpress(express); }}/>
                  : <Row label={totalLabel(q.payment_method, shipped)} value={formatMoney(q.total)} strong tone="brand" />}
                {!serviceReview && !shipped && !wallet && !recovering && <>
                  {noExpressHere && <Banner tone="info" message="لا يتوفر Express في هذه المنطقة، فيصل هذا الطلب بالتوصيل العادي." />}
                  <Txt tone="success">عادي · خلال ٤٨ ساعة وحتى ٧٢ ساعة للريف</Txt>
                  <Txt>بإرسال الطلب تؤكدين أنك أبلغتِ الزبون بالمجموع شامل التوصيل · {formatMoney(q.total)}</Txt>
                  {!hideAmounts && !unsure && !change && <PriceShare total={q.total} phone={c.phone}/>}
                </>}
                {!q.reward_voucher && <QuoteOrderOffer quote={q} arrive />}
                {/* Basket gifts, just before she confirms (owner, 7 December 2026): what still reaches a gift, or the
                    suggestion once the basket reaches one. */}
                <QuoteBasket basket={q.basket} tiers={tiers} arrive testID="quote-basket" />
                <QuoteBasketGift basket={q.basket} busy={busy || !!change} onPick={pickGift} />
              </>
            )
          )}
          {!!sales.giftNotice && !sales.pending && <Banner tone="warning" message={sales.giftNotice} />}
          {duplicate && <Card tone="gold">
            <Txt kind="heading">للزبون طلب سابق اليوم</Txt>
            <Txt>طلب {duplicate.order_no}</Txt>
            {openOrder && <Button title="عرض الطلب السابق" small variant="ghost" onPress={() => openOrder(duplicate.id)} />}
            <Button title="أريد إنشاء طلب ثانٍ" small variant="ghost" onPress={() => setDuplicateApproved(duplicate.id)} />
          </Card>}
          {/* The send button below already shows its waiting bag: this line only says what is happening. */}
          {phase === "sending" && <View accessibilityLiveRegion="polite" accessible accessibilityRole="text" testID="checkout-sending">
            <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>جارٍ إرسال الطلب… انتظري تأكيد النظام، ولن يُرسل مرتين.</Txt>
          </View>}
          {actionError}
          {unsure && !errors.action && <Banner tone="info" message="نتحقق من السعر الآن. الأرقام أعلاه هي آخر سعر راجعتِه، ولن يُرسل الطلب قبل التأكد منها." />}
          {policyDoubt && !busy && !errors.action && <Banner tone="warning" message="تعذّر التحقق من خيارات Express في المنطقة. لن يُرسل الطلب قبل التأكد منها." action={{ title: "إعادة المحاولة", onPress: review }} />}
          {reviewing && sales.checked && sales.askedAgain && !change && !policyDoubt && <Banner tone="info" message={express && sales.express && express.terms !== sales.express.terms
            ? "تغيّرت خيارات التوصيل في هذه المنطقة، ولم يتغيّر مبلغ طلبك ولا ربحك. راجعي المبلغ وأكّدي الإرسال."
            : "تحققنا من السعر من جديد ولم يتغيّر عليكِ شيء. أكّدي الإرسال."} />}
          {reviewing && sales.checked && change && <PriceChangeCard change={change} note={expressLost} busy={busy}
            accept={() => { sales.acceptPrice(express); if (express && q) setDelivery({ quote: q, area: sales.area, payer: express.payer, checked: false, version: policy?.updated }); }}
            total={wallet ? "يُخصم من رصيدك" : totalLabel(q?.payment_method, shipped)} money={wallet ? hide : formatMoney} profit={wallet ? undefined : hide} />}
          {sales.estimate && !q && !sales.pending && !wallet && keepOffline ? <>
            <Button send title={wished ? "حفظ الطلب لتأكيده عند الاتصال" : "حفظ الطلب وإرساله عند الاتصال"} loading={busy} disabled={!sales.ready || !!duplicate} onPress={() => void keepOffline(sendOptions)} />
            <Button variant="secondary" title="إعادة المحاولة بالاتصال الآن" disabled={busy} onPress={review} />
          </> : <Button send title={recovering ? "تأكيد الإرسال والتحقق" : wallet ? "تأكيد والدفع من رصيدي" : serviceReview && preview ? "تثبيت الطلب بمبلغ "+formatMoney(preview.total) : "تأكيد وإرسال الطلب"} loading={busy}
            loadingIcon={sendBag("sending")} glyph={sendBag(sendFailed ? "failed" : undefined)}
            disabled={reviewBlocked || !sales.ready || !!duplicate || !!adProblem || unsure || (reviewing && !!change) || (wallet ? !sales.pending && (!sales.balanceQuote || sales.balanceQuote.remaining < 0) : !q && !sales.pending)} onPress={() => void send()} />}
          {askAgain && openCart && <Button variant="secondary" title="مراجعة السلة" onPress={openCart} />}
          {askAgain && <Button variant="secondary" title={quoteRefused(errors.action) ? "مراجعة السعر الجديد" : "إعادة المحاولة"} onPress={review} />}
          {!recovering && <Button variant="ghost" title="تعديل البيانات" sound={null} disabled={phase === "sending"} onPress={() => { sales.setQuote(null); setStage(choices ? "payment" : "place"); }} />}
        </Card>
      )}
      </KeyboardFocus.Provider>
    </ScrollView>
    {availability.sheets}
  </>);
}
