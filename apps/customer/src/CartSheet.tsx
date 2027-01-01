import { ImageSlot, ViewportScrollView } from "@naturecare/ui/src/ImageWindow";
// The cart, as a page over the store on a phone and a panel beside it on a wide window. Each product keeps its picture, its
// option, the price of one, its count and its line's total; «تراجع» brings back what was taken out. It names what changed
// since the customer last looked, keeps sold-out lines aside, says what delivery to her area costs when the server says it,
// and gives an estimate (the server prices the order). The browser's back closes it (it is part of the address: ?cart).
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, useWindowDimensions } from "react-native";
import Glide, { LinearTransition, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MapPin, Trash2, Undo2, X } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui/src/Badge";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { EASE_OUT } from "@naturecare/ui/src/curves";
import { EmptyCartStage } from "@naturecare/ui/src/EmptyCartStage";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { useArrival } from "@naturecare/ui/src/useArrival";
import { cartCount, changeText, lineKey, maxQty, orderableTotal } from "./cart";
import { config } from "./config";
import type { AreaApi } from "./area";
import { catalogOf, nameParts } from "./catalog";
import { arDigits, money, piecesText } from "./format";
import { leaf, round, type ViewNode } from "./identity";
import { sectionEntries } from "./home";
import { ProductCard, type CardActions } from "./ProductCard";
import { Rail } from "./scroll";
import { useDialogFocus } from "./useDialogFocus";
import { offerProgress, productOffers, type OpenStore } from "./model";
import { OfferNudgeLine, OfferSavingsMeter } from "@naturecare/ui/src/OfferPitch";
import { NudgeMarks } from "./offerView";
import type { CartApi } from "./useCart";
import { Photo } from "./Photo";
import { QtyStepper } from "./QtyStepper";
import type { CartMoves, Undo } from "./useShelfActions";
import { IconButton, Press, PrimaryButton, T, rtlRow } from "./ui";
import { ThresholdBar } from "./ThresholdBar";
import { thresholdProgress } from "./threshold";

// A line taken out, or one that grew a sentence, never makes the rest jump: they glide to their new place.
const glide = LinearTransition.duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.System);

export type CartSheetProps = {
  open: boolean; close: () => void; store: OpenStore; cart: CartApi; moves?: CartMoves; /** What she has just taken out. */ undo?: Undo | null; area?: AreaApi; openArea?: () => void; openProduct: (id: string, option?: string) => void;
  openSaved?: () => void; openRecent?: () => void; browse?: () => void; recentIds?: readonly string[];
  signed?: boolean; addressLabel?: string; addressText?: string;
  door?: { enabled: boolean; fee: number; toggle: () => void };
  /** Present when this build takes orders (or test orders, in a preview). */
  checkout?: () => void;
  /** What a product's card can do, for the suggestions of an empty cart. */
  cards?: { actions: CardActions; isSaved: ReadonlySet<string>; options?: Record<string, string> };
};

export function CartSheet({ open, close, store, cart, moves, undo, area, openArea, openProduct, checkout, cards }: CartSheetProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [shown] = useState(() => new Animated.Value(open ? 1 : 0));
  const [mounted, setMounted] = useState(open);
  // Opening mounts the sheet at once; closing keeps it until its exit has played.
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    const run = Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduced ? 120 : open ? duration.screen : duration.exit, easing: open ? ease.drawer : ease.out, useNativeDriver: native });
    if (open) return landRun(run, () => shown.setValue(1), duration.screen);
    // Unseen and still mounted, it would keep every touch of the page: it goes even if its exit never reports.
    return landRun(run, () => setMounted(false), duration.exit);
  }, [open, shown, reduced]);
  const panel = useRef<ViewNode>(null);
  useDialogFocus(open, close, panel);
  if (!mounted) return null;
  const byId = new Map(store.products.map((p) => [p.id, p]));
  const marks = NudgeMarks({ color: theme.goldInk, done: theme.success });
  // The pieces of a product she can still order, every option together.
  const pieceCount = (id: string) => cart.cart.lines.filter((l) => l.product_id === id && !cart.soldOut.includes(lineKey(l))).reduce((n, l) => n + l.qty, 0);
  // What her offers save on the cart, an estimate the quote confirms: every product once.
  const saved = [...new Set(cart.cart.lines.map((l) => l.product_id))].reduce((sum, id) => {
    const p = byId.get(id);
    return p ? sum + offerProgress(store, p, pieceCount(id)).saving : sum;
  }, 0);
  const count = cartCount(cart.cart);
  const total = orderableTotal(cart.cart, cart.soldOut);
  // NatureCare's free delivery with a product she can order: the footer must not tell her she pays delivery.
  const freeDelivery = cart.cart.lines.some((l) => {
    const product = byId.get(l.product_id);
    return !!product && !cart.soldOut.includes(lineKey(l)) && productOffers(store, product).some((o) => o.source === "delivery");
  });
  // The delivery to her area, as the server lists it now; said to be unknown when it is, never taken for free.
  const fee = area?.now ?? null;
  const delivery = freeDelivery && (!area?.chosen || fee?.served) ? "مجاني مع منتجات العرض" : !area?.chosen ? null : !fee ? (area.gone ? "اختر منطقتك من جديد" : "يُحسب عند تأكيد الطلب") : !fee.served ? "لا يصل إليها الآن" : fee.fee == null ? "يُحدَّد عند تأكيد الطلب" : fee.fee === 0 ? "مجاني" : `تقديري · ${money(fee.fee)}`;
  const withDelivery = !freeDelivery && fee?.served && fee.fee ? total + fee.fee : null;
  const { byId: entries } = catalogOf(store.products);
  const side = width >= 840;
  const rise = shown.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : side ? 0 : 40, 0] });
  const slide = shown.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : side ? -40 : 0, 0] });
  return (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} testID="cart-sheet">
      <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.scrim, opacity: shown }}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="إغلاق السلة" accessibilityRole="button" />
      </Animated.View>
      <Animated.View ref={panel} tabIndex={-1} accessibilityViewIsModal accessibilityRole={"dialog" as never} accessibilityLabel="السلة"
        style={[{ position: "absolute", backgroundColor: theme.surface, outlineStyle: "none" as never, opacity: shown, transform: [{ translateY: rise }, { translateX: slide }] },
          side ? { top: 0, bottom: 0, left: 0, width: 440, borderTopRightRadius: theme.radius.lg, borderBottomRightRadius: theme.radius.lg }
            : { top: 0, left: 0, right: 0, bottom: 0, minHeight: Math.min(height, 200), paddingTop: insets.top }]}>
        <View style={[rtlRow, { justifyContent: "space-between", paddingHorizontal: 16, height: 60, gap: 8 }]}>
          <View style={[rtlRow, { gap: 8 }]}>
            <T size={22} bold accessibilityRole="header">السلة</T>
            {count > 0 && <T size={14} color={theme.inkSoft}>{piecesText(count)}</T>}
          </View>
          <IconButton label="إغلاق السلة" onPress={close} testID="cart-close"><X size={22} color={theme.ink} /></IconButton>
        </View>
        <ViewportScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 14 }} style={{ flex: 1 }} testID="cart-lines">
          {cart.changes.length > 0 && <View testID="cart-changes" style={{ backgroundColor: theme.infoSoft, ...leaf(round.button), padding: 12, gap: 6 }}>
            <T size={14} bold color={theme.info}>تغيّر في السلة منذ آخر زيارة</T>
            {cart.changes.map((c) => <T key={c.key + c.kind} size={13} color={theme.ink}>{changeText({ ...c, name: nameParts(c.name).short }, money)}</T>)}
            {/* The wrapper keeps the touch area the size of the word: the panel's column would stretch a bare Press. */}
            <View style={{ alignSelf: "flex-start" }}>
              <Press onPress={cart.dismissChanges} label="فهمت" style={{ minHeight: 36 }}>
                <T size={13} bold color={theme.info}>فهمت</T>
              </Press>
            </View>
          </View>}
          {cart.cart.lines.length === 0 ? (
            <View style={{ gap: 20, paddingBottom: insets.bottom + 8 }} testID="cart-empty">
              <EmptyCartStage label="حرّك السلة" testID="cart-empty-scene" />
              <View style={{ alignItems: "center", gap: 10 }}>
                <T size={20} bold center>السلة فارغة</T>
                <T size={15} center color={theme.inkSoft} style={{ maxWidth: 320 }}>أضف ما يعجبك من المعرض، وتبقى السلة محفوظة على هذا الجهاز.</T>
                <View style={{ alignSelf: "stretch", maxWidth: 360, width: "100%", marginHorizontal: "auto", paddingTop: 4 }}><PrimaryButton label="تصفّح المعرض" onPress={close} testID="cart-browse" /></View>
              </View>
              {!!cards && open && <Suggestions store={store} {...cards} />}
            </View>
          ) : cart.cart.lines.map((line, _i, lines) => {
            const key = lineKey(line);
            const product = byId.get(line.product_id);
            const soldOut = cart.soldOut.includes(key);
            // The offer counts every option of the product together, as the server's quote does.
            // The offer is the product's, whatever the options: its line is drawn once, under the product's last line she
            // can order, so one tap changes one sentence (and one live announcement).
            const last = [...lines].reverse().find((l) => l.product_id === line.product_id && !cart.soldOut.includes(lineKey(l)));
            const speaks = !!product && !soldOut && !!last && lineKey(last) === key;
            const nudge = speaks ? offerProgress(store, product, pieceCount(line.product_id)).nudge : null;
            // An offer that asks nothing more of her (a discount, free delivery) says it is already hers.
            // Every one of them is said, not only the first (a discount and free delivery together).
            const kept = speaks ? productOffers(store, product).filter((o) => !o.nudge) : [];
            // A discount says it holds on every piece («خصم ١٠٪ على كل قطعة»): a per-piece figure beside the line's total
            // would read as the line's saving; the money saved is in the meter under the total.
            const keptText = kept.map((o) => (o.perPiece ? `${o.label} على كل قطعة`
              : o.terms && !o.terms.startsWith(o.label) ? `${o.label} · ${o.terms}` : o.terms || o.label)).join(" · ");
            // A reached offer is the cart's estimate, as its total is: the quote at checkout confirms it.
            const nudgeText = nudge ? (nudge.reached ? `${nudge.text} · يُثبَّت عند تأكيد الطلب` : nudge.text) : "";
            const said = nudgeText || keptText
              ? { text: [nudgeText, keptText].filter(Boolean).join(" · "), reached: nudge ? nudge.reached : true } : null;
            const entry = entries.get(line.product_id), parts = entry?.parts ?? nameParts(line.name), short = arDigits(parts.short);
            const set = (qty: number) => (moves ? moves.set(key, qty, line.product_id) : cart.dispatch({ type: "set", key, qty, max: product ? maxQty(product) : 20 }));
            return (
              <Glide.View key={key} layout={reduced ? undefined : glide} testID={`cart-line-${key}`} style={{ gap: 10, padding: 10, borderWidth: 1, borderColor: theme.line, ...leaf(round.panel) }}>
                <View style={[rtlRow, { gap: 12, alignItems: "flex-start", opacity: soldOut ? 0.7 : 1 }]}>
                  <Pressable onPress={() => openProduct(line.product_id)} accessibilityRole="link" accessibilityLabel={`فتح ${short}`} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                    <ImageSlot uri={line.image} style={{ width: 76, height: 76 }}>
                      <Photo uri={line.image} style={{ width: 76, height: 76, ...leaf(round.button) }} />
                    </ImageSlot>
                  </Pressable>
                  <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                    <T size={15} bold numberOfLines={3} style={{ lineHeight: 22 }}>{short}</T>
                    {!!(line.option || parts.size) && <T size={13} color={theme.inkSoft} numberOfLines={1}>{[line.option, parts.size && arDigits(parts.size)].filter(Boolean).join(" · ")}</T>}
                    {!soldOut && <T size={13} color={theme.inkSoft} testID={`cart-unit-${key}`}>{money(line.price)} للقطعة</T>}
                    {!!parts.place && <T size={12} color={theme.inkSoft} numberOfLines={1}>يوزَّع في {parts.place}</T>}
                  </View>
                  <IconButton label={`إزالة ${short}`} onPress={() => (moves ? moves.remove(key) : cart.dispatch({ type: "remove", key }))} testID={`cart-remove-${key}`}>
                    <Trash2 size={19} color={theme.inkSoft} />
                  </IconButton>
                </View>
                {!!said && <OfferNudgeLine text={said.text} reached={said.reached} icon={marks.icon} doneIcon={marks.doneIcon} testID={`cart-offer-${key}`} />}
                {soldOut ? <MeaningBadge label="نفد حالياً · لا يدخل في الطلب" meaning="attention" style={{ alignSelf: "flex-end" }} />
                  : <View style={[rtlRow, { justifyContent: "space-between", flexWrap: "wrap", columnGap: 12, rowGap: 8 }]}>
                    <QtyStepper qty={line.qty} max={product ? maxQty(product) : 20} name={short} testID={`cart-qty-${key}`} set={set} style={{ width: 148 }} />
                    <T size={17} bold color={theme.brand} testID={`cart-sum-${key}`}>{money(line.price * line.qty)}</T>
                  </View>}
                {!soldOut && !!product && line.qty >= maxQty(product) && <T size={12} color={theme.inkSoft}>هذا أقصى عدد في الطلب الواحد.</T>}
              </Glide.View>
            );
          })}
          {/* Under her products and scrolled with them: what stays at the bottom is the total and the way on, so on a short
              phone the lines keep most of the screen (e2e/look.e2e.cjs). */}
          {cart.cart.lines.length > 0 && <Glide.View layout={reduced ? undefined : glide} style={{ gap: 10, paddingTop: 2 }}>
          <ThresholdBar progress={thresholdProgress(cart.cart, cart.soldOut, store)} />
          <OfferSavingsMeter amount={saved} numerals="arabic" label="توفيرك التقديري مع العروض" testID="cart-offer-saving" />
          {!!(openArea || delivery) && <Pressable onPress={openArea} disabled={!openArea} accessibilityRole="button" testID="cart-area" accessibilityLabel={delivery && area?.chosen ? `التوصيل إلى ${area.chosen.name}: ${delivery}. تغيير المنطقة` : "حدّد منطقتك لتعرف رسوم التوصيل"}
            style={({ pressed }) => [rtlRow, { minHeight: 44, gap: 8, opacity: pressed ? 0.6 : 1 }]}>
            <MapPin size={18} color={theme.brand} />
            <T size={14} bold={!area?.chosen} color={area?.chosen ? theme.ink : theme.brand} style={{ flex: 1, lineHeight: 21 }}>{area?.chosen ? `التوصيل إلى ${area.chosen.name}` : "حدّد منطقتك لتعرف رسوم التوصيل"}</T>
            {!!delivery && <T size={14} bold testID="cart-delivery-fee">{delivery}</T>}
          </Pressable>}
          {withDelivery != null && <View style={[rtlRow, { justifyContent: "space-between", gap: 8 }]}>
            <T size={14}>مجموع المنتجات</T><T size={14} bold testID="cart-total">{money(total)}</T>
          </View>}
          <T size={12} color={theme.inkSoft} testID="cart-delivery-note">{freeDelivery
            ? "التوصيل مجاني مع منتجات العرض في سلتك، والسعر النهائي يُحسب عند تأكيد الطلب."
            : withDelivery ? "السعر النهائي يُحسب عند تأكيد الطلب." : "السعر النهائي ورسوم التوصيل يُحسبان عند تأكيد الطلب حسب العنوان."}</T>
          </Glide.View>}
        </ViewportScrollView>
        {undo && <TakenOut undo={undo} foot={cart.cart.lines.length ? 0 : insets.bottom} />}
        {cart.cart.lines.length > 0 && <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 + insets.bottom, gap: 8, borderTopWidth: 1, borderTopColor: theme.line }}>
          <View style={[rtlRow, { justifyContent: "space-between", flexWrap: "wrap", columnGap: 8 }]}>
            <T size={15} bold>{withDelivery != null ? "المجموع مع التوصيل" : "المجموع التقديري"}</T>
            <T size={20} bold color={theme.brand} testID={withDelivery != null ? "cart-total-delivery" : "cart-total"}>{money(withDelivery ?? total)}</T>
          </View>
          {checkout ? <PrimaryButton label={config.ordersOpen ? "متابعة الطلب" : "متابعة الطلب التجريبي"} onPress={checkout} testID="cart-checkout"
              disabled={orderableTotal(cart.cart, cart.soldOut) <= 0} />
            : <View testID="cart-orders-closed" style={{ backgroundColor: theme.goldSoft, borderRadius: theme.radius.md, padding: 12 }}>
              <T size={14} bold color={theme.goldInk} center>استقبال الطلبات غير مفتوح بعد</T>
              <T size={12} color={theme.goldInk} center>هذه معاينة للتجربة. السلة محفوظة على هذا الجهاز.</T>
            </View>}
        </View>}
      </Animated.View>
    </View>
  );
}

/** «أزلنا …» and its way back: one line above the total, in the thumb's reach, over nothing. More taken out changes its
 *  words, never its place. */
function TakenOut({ undo, foot }: { undo: Undo; foot: number }) {
  const theme = useUITheme();
  const arrival = useArrival(0, 8);
  return (
    <Animated.View testID="cart-undo" style={[rtlRow, { marginHorizontal: 12, marginBottom: 10 + foot, minHeight: 52, paddingRight: 14, paddingLeft: 4, gap: 8, justifyContent: "space-between",
      backgroundColor: theme.surfaceAlt, ...leaf(round.button) }, arrival]}>
      <T size={14} numberOfLines={2} accessibilityLiveRegion="polite" style={{ flex: 1, lineHeight: 21 }}>{undo.text}</T>
      <Press label="تراجع عن الإزالة" onPress={undo.back} testID="cart-undo-back" style={{ minHeight: 44, paddingHorizontal: 12 }}>
        <View style={[rtlRow, { gap: 6 }]}><Undo2 size={17} color={theme.brand} /><T size={14} bold color={theme.brand}>تراجع</T></View>
      </Press>
    </Animated.View>
  );
}

/** An empty cart is a good place to start one: the seller's picks, or what sells most here, addable where they stand. */
function Suggestions({ store, actions, isSaved }: { store: OpenStore; actions: CardActions; isSaved: ReadonlySet<string> }) {
  const catalog = catalogOf(store.products);
  const shelf = ["picks", "popular", "all"].map((sec) => sectionEntries(store, catalog, sec)).find((s) => s?.entries.some((e) => e.product.available));
  const entries = (shelf?.entries ?? []).filter((e) => e.product.available).slice(0, 6);
  if (!shelf || !entries.length) return null;
  return (
    <View style={{ gap: 10, marginHorizontal: -16 }} testID="cart-suggestions">
      <T size={17} bold accessibilityRole="header" style={{ paddingHorizontal: 16 }}>ابدأ من هنا</T>
      <Rail gap={12} label="منتجات تبدأ بها">{entries.map((entry) => <ProductCard key={entry.product.id} store={store} entry={entry} width={156} qty={0} saved={isSaved.has(entry.product.id)} actions={actions} />)}</Rail>
    </View>
  );
}
