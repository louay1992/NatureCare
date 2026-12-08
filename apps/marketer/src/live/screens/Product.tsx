import {PointCampaign} from "../storefront/PointCampaign";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Gift, Heart, PackageCheck, PackageMinus, Tags, Timer, Truck } from "lucide-react-native";
import { ClearanceNote, DealPanel, DeliveryTag, DiscountTag, FreeOfferPanel, FreeOfferTag, KeyboardRoom, deliveryNote, OfferPanel, OfferPrice, OptionPicker, offerTagColors, useReduceMotion, useUITheme } from "@naturecare/ui";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Banner, Button, Row, Txt } from "../../design/kit";
import { productStackedAction } from "../../design/webLayout";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { formatMoney, formatAmount } from "../../design/format";
import type { Item, Product } from "../model";
import { Photo, Stepper, coverOf } from "../parts";
import { IconButton, Sheet, rtlRow, windowFrame } from "../storefront/controls";
import { KeyboardFocus, type FieldRef } from "../../design/KeyboardFocus";
import { restingScroll, revealTarget } from "../storefront/keyboardRoom";
import { restingOffset } from "../storefront/viewMemory";
import { measureList, useKeyboardRoom } from "../storefront/useKeyboardRoom";
import { RankingTags } from "../storefront/cards";
import { clearanceOf, productDelivery, productHalf } from "../storefront/dealOffers";
import { rankingTags } from "../storefront/catalogue";
import { ProductShare } from "./ProductShare";
import { Gallery } from "../storefront/Gallery";
import { ProfitInput } from "../storefront/ProfitInput";
import { customerPriceRange, type PriceDisplay } from "../storefront/pricing";
import { liveOffer, offerLimitNote, offerPrefill, offerQty } from "../storefront/offers";
import { keepOfferChoice, linePreview, productFree } from "../storefront/freeOffers";
import { FreeOfferBlock, freeNotes } from "../storefront/FreeOfferParts";
import { familyOptions, initialOption, optionAvailable, optionDoc, optionSwatch, outNotice, unavailableNote } from "../storefront/options";

export type CartOrigin = { x: number; y: number; size: number; uri?: string };
export type ProductViewMemory = { expanded: boolean; offset: number };

/** The input being typed in. React Native has currentlyFocusedInput; react-native-web only currentlyFocusedField. */
function focusedInput(): unknown {
  const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
  return state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.() ?? null;
}

function usePurchase(product: Product, current: Item | undefined, remembered: number | undefined, save: (item: Item, origin?: CartOrigin) => void, out = false) {
  const [qty, setQty] = useState(current?.qty ?? 1);
  const [entered, setProfit] = useState<string>();
  // On an offer, a saved profit above the offer's lower cap starts at the cap, and the field says why (offers.ts).
  const prefill = offerPrefill(product, remembered);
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
  const preview = linePreview(product, qty, profit, current?.offer === false);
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
    qty, profit, preview, submitError, submit, source, saved, clampNote, touched,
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
  remembered?: number;
  remember: (amount: number | null) => Promise<void>;
};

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
  return (
    <View style={styles.preference}>
      <Txt kind="caption" tone={keptForRegular ? "soft" : refreshRequired ? "warning" : remembered == null ? "soft" : "success"}>
        {keptForRegular ? "ربحك المحفوظ أعلى من سقف العرض، ويبقى محفوظاً لطلبات السعر العادي."
          : refreshRequired ? "الربح المحفوظ يحتاج مراجعة بعد تغيير سقف المنتج." : remembered == null ? "الربح غير محدد للطلبات القادمة." : "ربح هذا المنتج محفوظ للطلبات القادمة."}
      </Txt>
      {amount != null && amount !== remembered && !keptForRegular && (
        <Button small variant="secondary" title={remembered == null ? "حفظ الربح للمرات القادمة" : "تحديث الربح المحفوظ"}
          loading={busy} onPress={() => void save(amount)} />
      )}
      {remembered != null && <Button small variant="ghost" title="إلغاء حفظ الربح" disabled={busy} onPress={() => void save(null)} />}
      {!!error && <Banner tone="danger" message={error} />}
    </View>
  );
}

function Terms({ product, hideAmounts, purchase, remembered, remember }: { product: Product; hideAmounts: boolean; purchase: Purchase; remembered?: number; remember: SalesProps["remember"] }) {
  const styles = useStyles();
  // The most one order may take: the product's limit, the offer's per-order limit and the pieces left of the offer.
  const limit = offerQty(product);
  const max = limit.max;
  const deal = liveOffer(product);
  const { line, unit, problem, free } = purchase.preview;
  const bundle = !!free?.bundle;
  const quantityInvalid = purchase.qty > max;
  return (
    <>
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
      <ProfitInput product={product} value={purchase.profit} onChange={purchase.setProfit}
        amount={line?.profit} problem={quantityInvalid ? "" : problem} remembered={remembered} hideAmounts={hideAmounts} note={purchase.clampNote} />
      <View style={styles.estimate}>
        <Row label={bundle ? "سعر الزبون للقطعة المدفوعة" : "سعر الزبون للقطعة"} value={unit == null ? "—" : formatMoney(unit)} />
        <Row label="ربحك الكلي (تقدير)" value={!line ? "—" : hideAmounts ? "••••" : formatMoney((purchase.preview.profit ?? line.profit) * line.qty)}
          tone="success" strong />
        {bundle && <Txt kind="caption" tone="soft" testID="free-normal-sale">القطع المدفوعة بيع عادي بربحك ونقاطها، والقطع المجانية بلا ربح.</Txt>}
      </View>
      {!!deal && !bundle && <Txt kind="caption" tone="soft" testID="offer-no-points">لا نقاط على منتجات العروض.</Txt>}
      <ProfitPreference purchase={purchase} remembered={remembered} remember={remember} max={product.max_profit} deal={!!deal} />
    </>
  );
}

export function QuickProduct({ product: card, current: cardLine, cart, save, hideAmounts, priceDisplay, remembered, remember, close, openCart, closeRef }: SalesProps & { close: () => void; openCart: () => void;
  /** Receives the sheet's animated close: the catalogue's entry closes it after a save, then flies the card to the cart. */
  closeRef?: React.MutableRefObject<(() => void) | null> }) {
  const styles = useStyles();
  const color = usePalette();
  const reduced = useReduceMotion();
  const pick = useOption(card, cart, cardLine);
  const product = pick.active, current = pick.line;
  const { source, ...purchase } = usePurchase(product, current, remembered, save, pick.out);
  const deal = liveOffer(product);
  const free = productFree(product);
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
          <Animated.View key={product.id} entering={pick.changed.current && !reduced ? FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1)) : undefined}>
            <Photo uri={coverOf(product)} label={product.name} height={64} />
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
            <Txt kind="small" tone="brand">{priceDisplay === "customer" && !hideAmounts
              ? `سعر الزبون ${customerPriceRange(product)}`
              : `سعر القطعة ${formatMoney(product.price)}`}</Txt>
            {!!free && <FreeOfferTag offer={free} size="small" icon={<Gift size={11} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />} />}
          </View>}
        </View>
      </View>
      <OptionChoice card={card} pick={pick} />
      <Terms product={product} purchase={purchase} hideAmounts={hideAmounts} remembered={remembered} remember={remember} />
      {!!purchase.submitError && <Banner tone="danger" message={purchase.submitError} />}
    </Sheet>
  );
}

export function ProductScreen({ product: card, current: cardLine, cart, save, hideAmounts, priceDisplay, remembered, remember, category, favorite, toggleFavorite, related, sameCategory, open, memory, rememberView, openCart }: SalesProps & {
  memory?: ProductViewMemory;
  rememberView?: (value: ProductViewMemory) => void;
  openCart: () => void;
  category?: string;
  favorite: boolean;
  toggleFavorite: () => void;
  related: { complements: Product[]; alternatives: Product[] };
  sameCategory: Product[];
  open: (product: Product) => void;
}) {
  const styles = useStyles();
  const color = usePalette();
  const reduced = useReduceMotion();
  // A family: the chosen option is the product shown and sold; the card keeps the title, the favourite and the links.
  const pick = useOption(card, cart, cardLine);
  const product = pick.active, current = pick.line;
  const { source, ...purchase } = usePurchase(product, current, remembered, save, pick.out);
  const [expanded, setExpanded] = useState(memory?.expanded ?? false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastView = useRef<ProductViewMemory>(memory ?? { expanded: false, offset: 0 });
  const restored = useRef(false);
  const [longDescription, setLongDescription] = useState(false);
  // Web: react-native-web never reports text lines (onTextLayout), so the clamped description is compared with an
  // invisible full copy of itself: taller in full means it was cut, and «عرض المزيد» appears (a narrow 320 px screen, the
  // larger text size or line breaks, however short the text).
  const measured = useRef({ clamped: 0, full: 0 });
  const compare = (part: "clamped" | "full", height: number) => {
    measured.current[part] = height;
    const { clamped, full } = measured.current;
    if (clamped > 0 && full > clamped + 2 && !longDescription) setLongDescription(true);
  };
  const [sharing, setSharing] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const height = Math.min(340, Math.max(216, Math.round(width * 0.62)));
  const base = product.description?.trim();
  const total = purchase.preview.total;
  const showRange = priceDisplay === "customer" && !hideAmounts;
  const stackedAction = productStackedAction(width, fontScale, Platform.OS);
  // A time-limited discount: its block under the name, the regular price struck in the price bar, the lower cap.
  const deal = liveOffer(product);
  // A free-piece offer: its block (terms, her profit, the points) before the discount's.
  const free = productFree(product);
  // The owner's new offers (8 December 2026): the half-price piece (its block, with what this quantity takes), free
  // delivery (a tag and a line under the price) and a clearance's pieces left with its governorates.
  const half = productHalf(product);
  const theme = useUITheme();
  const delivery = productDelivery(product);
  const clearance = clearanceOf(product);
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
  // Every place the list reports where it stands: a throttled scroll event, and the end of a drag and of a fling, which
  // Android reports only there (it drops scroll events within the throttle and sends no trailing one), so both the
  // fallback offset and the place remembered for Back are where the list really stopped.
  const tracked = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
    if (!restored.current) return;
    // Shell keeps this in a ref (viewMemory.ts), so reporting each event redraws nothing; the offset kept is never above
    // the top, so a bounce she leaves on is not restored as a page pulled down.
    lastView.current = { ...lastView.current, offset: restingOffset(event.nativeEvent.contentOffset.y) };
    rememberView?.(lastView.current);
  };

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
        <Animated.View key={product.id} entering={pick.changed.current && !reduced ? FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1)) : undefined}>
          <Gallery product={product} height={height} originRef={source} />
        </Animated.View>
        <View style={styles.productTitle}>
          <View style={styles.flex}>
            {!!category && <Txt kind="small" tone="brand">{category}</Txt>}
            {/* Both rankings, when both apply: the page has room for what a compact row keeps to one. */}
            <RankingTags tags={rankingTags(product)} size="regular" delivery={!!delivery} style={styles.tags} />
            <Txt kind="title" accessibilityRole="header">{card.name}</Txt>{!deal && !free && <PointCampaign product={product} />}
            {!!product.summary && <Txt kind="small" tone="soft">{product.summary}</Txt>}
            {!!product.tags?.length && <Txt kind="caption" tone="faint">{product.tags.join(" · ")}</Txt>}
          </View>
          <IconButton icon={Heart} label={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"} selected={favorite} filled={favorite} onPress={toggleFavorite}
            brand={{ name: "heart", size: 20, color: favorite ? color.brand : color.ink, on: favorite, item: card.id }} />
        </View>
        <OptionChoice card={card} pick={pick} />
        {pick.out && <Banner tone="warning" message={outNotice(pick.options)} />}
        {!!free && <FreeOfferPanel offer={free} notes={freeNotes(free, !!deal)} icons={offerIcons}
          onEnd={() => setEnded(`انتهى عرض «${free.title}»؛ لا قطع مجانية عند مراجعة الطلب.`)} />}
        {!!half && <DealPanel offer={half} qty={purchase.qty} voice="her" icons={{ tag: <Tags size={13} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />, clock: offerIcons.clock }}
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
        <View style={styles.priceBar}>
          <View style={styles.flex}>
            <Txt kind="caption" tone="soft">{showRange ? "سعر الزبون للقطعة" : deal ? "سعر القطعة بالعرض قبل ربحك" : "سعر القطعة قبل ربحك"}</Txt>
            {deal && !showRange
              ? <OfferPrice size="large" color={color.brand} amount={formatMoney(product.price)} drawKey={`${product.id}:${deal.offer.id}`}
                  regular={deal.regular == null ? undefined : formatAmount(deal.regular)} testID="product-offer-price" />
              : <Txt kind="title" tone="brand">{showRange ? customerPriceRange(product)
                : <>{formatAmount(product.price)}<Txt kind="small" tone="brand"> ل.س</Txt></>}</Txt>}
          </View>
          {!showRange && !hideAmounts && <View style={styles.profitChip}>
            <Txt kind="caption" tone="success">{deal ? "سقف ربحك بالعرض" : "+ ربحك حتى"}</Txt>
            <Txt kind="body" tone="success" style={styles.bold}>{formatMoney(product.max_profit)}</Txt>
          </View>}
        </View>
        <View style={styles.purchase}>
          <Terms product={product} purchase={purchase} hideAmounts={hideAmounts} remembered={remembered} remember={remember} />
          <Txt kind="caption" tone="soft">تُحسب أجرة التوصيل عند مراجعة الطلب.</Txt>
        </View>
        <Button title="مشاركة المنتج" variant="ghost" onPress={() => setSharing(true)} />
        {!!base && (
          <View style={styles.description}>
            <Txt kind="heading" accessibilityRole="header">عن المنتج</Txt>
            <View>
              <Txt tone="soft" numberOfLines={expanded ? undefined : 3} onTextLayout={(event) => {
                if (event.nativeEvent.lines.length >= 3 && !longDescription) setLongDescription(true);
              }} onLayout={Platform.OS === "web" && !expanded ? (event) => compare("clamped", event.nativeEvent.layout.height) : undefined}
                testID="product-description">{base}</Txt>
              {Platform.OS === "web" && !longDescription && (
                <View pointerEvents="none" accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" style={styles.measure}>
                  <Txt tone="soft" onLayout={(event) => compare("full", event.nativeEvent.layout.height)}>{base}</Txt>
                </View>
              )}
            </View>
            {(longDescription || base.length > 110) && (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} onPress={() => {
                setExpanded(!expanded);
                lastView.current = { ...lastView.current, expanded: !expanded };
                rememberView?.(lastView.current);
              }} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
                <Txt tone="brand" kind="small" style={styles.bold}>{expanded ? "عرض أقل" : "عرض المزيد"}</Txt>
              </Pressable>
            )}
          </View>
        )}
        {[[ "طريقة الاستخدام", product.usage ], [ "المكوّنات", product.ingredients ]].map(([label, content]) => !!content &&
          <View key={label} style={styles.description}>
            <Txt kind="heading">{label}</Txt>
            <Txt tone="soft">{content}</Txt>
          </View>
        )}
        {!!product.warnings && <Banner tone="warning" message={product.warnings} />}
        {[
          { title: "منتجات مكملة", items: related.complements },
          { title: "بدائل", items: related.alternatives },
          { title: "من نفس الصنف", items: sameCategory.filter((item) =>
            ![...related.complements, ...related.alternatives].some((existing) => existing.id === item.id)) },
        ].map(({ title, items }) => items.length > 0 && (
          <View key={title} style={styles.related}>
            <Txt kind="heading" accessibilityRole="header">{title}</Txt>
            {items.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" onPress={() => open(item)} style={({ pressed }) => [styles.quickTitle, pressed && styles.pressed]}>
                <View style={styles.quickImage}><Photo uri={coverOf(item)} label={item.name} height={64} /></View>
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
      {sharing && <ProductShare product={card} profit={purchase.profit} remembered={remembered} close={() => setSharing(false)} />}
      {!!purchase.submitError && <Txt accessibilityRole="alert" accessibilityLiveRegion="polite" tone="danger" kind="small" style={styles.error}>{purchase.submitError}</Txt>}
      <View style={[styles.action, stackedAction && styles.stackedAction]}>
        <View style={!stackedAction && styles.actionTotal}>
          <Txt kind="caption" tone="soft">إجمالي الزبون</Txt>
          <Txt kind="heading" tone="brand">{total == null ? "—" : formatMoney(total)}</Txt>
        </View>
        <View style={!stackedAction && styles.actionButton}>
          <Button title={pick.out ? "نفد حالياً" : purchase.saved || (current ? "تحديث السلة" : "أضيفي إلى السلة")} completed={!!purchase.saved}
            disabled={!purchase.preview.line || pick.out} onPress={purchase.submit} />
          {!!purchase.saved && <Button title="عرض السلة" variant="secondary" onPress={openCart} />}
        </View>
      </View>
  </>);
}

/** A related product's price: struck regular price and the offer's price when it has one. */
function RelatedPrice({ item }: { item: Product }) {
  const color = usePalette();
  const deal = liveOffer(item);
  if (!deal) return <Txt kind="caption" tone="brand">{formatMoney(item.price)}</Txt>;
  return <OfferPrice size="compact" color={color.brand} amount={formatMoney(item.price)} regular={deal.regular == null ? undefined : formatAmount(deal.regular)} />;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  quickDeal: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  page: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" },
  preference: { gap: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  productTitle: { ...rtlRow, gap: space.sm },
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
  measure: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0 },
  related: { gap: space.sm },
  quickTitle: { ...rtlRow, gap: space.md, padding: space.sm, backgroundColor: color.ivory, borderRadius: radius.md },
  // «عرض المزيد» and a related product answer the touch at once: the text grows, or the next product opens, a beat later.
  pressed: { opacity: 0.74 },
  quickImage: { width: 64 },
  error: { paddingHorizontal: space.lg, paddingVertical: space.xs, backgroundColor: color.dangerSoft },
  action: { ...rtlRow, padding: space.md, paddingHorizontal: space.lg, gap: space.md, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  stackedAction: { flexDirection: "column", alignItems: "stretch", gap: space.xs },
  actionTotal: { flex: 1 },
  actionButton: { flex: 1.15 },
}));
