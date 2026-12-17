import { productIndex } from "./options";
// What the marketer sees when the captain serving the chosen area cannot cover a product yet: a note under the cart
// line (why, and when it is expected) with two choices — wait (the order goes out normally and carries
// «بانتظار توفر المخزون») or replace it from a gallery of alternatives with their availability. The same choices
// appear once more in the review before sending, and the tag follows the order on its card and in its details.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence } from "react-native-reanimated";
import { CalendarClock, Hourglass, Package, PackageCheck, PackageMinus, PackageX, Repeat2, Truck } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui";
import { Banner, Button, Card, Skeleton, Txt } from "../../design/kit";
import { radius, space, touch } from "../../design/tokens";
import { useCorners, usePalette } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { timing } from "../../design/motion";
import { Photo, coverOf } from "../parts";
import { boundedProfit } from "./suggestedProfit";
import { purchasePreview } from "./pricing";
import { rtlRow, Sheet, useSheetClose } from "./controls";
import { replacementIds, type Catalog, type Item, type Product } from "../model";
import type { Sales } from "../sales";
import {
  availabilityLabel, etaWords, isShort, stockMessage, stockService, useStockCheck, useWaitChoices, waitChoices, waitingTag,
  type AlternativeItem, type Alternatives, type HoldLine, type OrderHold, type StockItem,
} from "./stockAvailability";

const enter = (i = 0) => FadeInDown.duration(240).delay(Math.min(i, 8) * 45).reduceMotion(ReduceMotion.System);

/** The hourglass turns over once when she chooses to wait (and back when she changes her mind). */
function TurningHourglass({ on, color }: { on: boolean; color: string }) {
  const turn = useSharedValue(on ? 1 : 0);
  useEffect(() => { turn.set(timing(on ? 1 : 0, 420)); }, [on, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  return <Animated.View style={style}><Hourglass size={18} color={color} strokeWidth={1.9} /></Animated.View>;
}

/** The product icon nudges once when the note appears: attention without a loop. */
function Nudge({ children, k }: { children: React.ReactNode; k: string }) {
  const x = useSharedValue(0);
  useEffect(() => { x.set(withSequence(timing(-3, 90), timing(3, 110), timing(-2, 100), timing(0, 120))); }, [k, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function StockLineNote({ item, onReplace, compact, named }: { item: StockItem; onReplace: () => void; compact?: boolean;
  /** Outside the product's own card (the review), the note names the product. */
  named?: boolean }) {
  const color = usePalette();
  const corners = useCorners();
  const choices = useWaitChoices();
  const waiting = choices.has(item.product_id);
  const out = item.state === "out";
  const tint = out ? color.dangerSoft : color.warningSoft;
  const ink = out ? color.danger : color.warning;
  const Icon = out ? PackageX : PackageMinus;
  if (!isShort(item)) {
    if (item.state !== "tight" || compact) return null;
    return <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} style={[rtlRow, { gap: space.xs }]}>
      <PackageCheck size={15} color={color.inkSoft} />
      <Txt kind="caption" tone="soft">{stockMessage(item)}</Txt>
    </Animated.View>;
  }
  return (
    <Animated.View testID={"stock-note-" + item.product_id} entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} layout={LinearTransition.duration(220).reduceMotion(ReduceMotion.System)}
      style={{ backgroundColor: waiting ? color.surfaceAlt : tint, borderRadius: corners.md, padding: space.sm, gap: space.sm }}>
      {waiting ? (
        <View style={[rtlRow, { gap: space.sm }]} accessibilityLiveRegion="polite">
          <TurningHourglass on color={color.brand} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>سينتظر الطلب توفر {item.name || "المنتج"}</Txt>
            <Txt kind="caption" tone="soft">يصل للكابتن بوسم «{waitingTag}»، متوقع {etaWords(item.eta)}.</Txt>
          </View>
          <Button title="تغيير" variant="ghost" small onPress={() => choices.set(item.product_id, false)} />
        </View>
      ) : (
        <>
          <View style={[rtlRow, { gap: space.sm, alignItems: "flex-start" }]}>
            <Nudge k={item.product_id + item.state}><Icon size={20} color={ink} strokeWidth={1.9} /></Nudge>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              {named && !!item.name && <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>{item.name}</Txt>}
              <Txt kind="small" style={{ fontFamily: "ArabicBold", color: ink }}>{out ? "غير متوفر الآن" : "الكمية غير كافية الآن"}</Txt>
              <Txt kind="caption">{stockMessage(item)}</Txt>
            </View>
          </View>
          <View style={[rtlRow, { gap: space.sm }]}>
            <Pressable testID={"stock-wait-" + item.product_id} accessibilityRole="button" accessibilityLabel={`انتظار توفر ${item.name || "المنتج"}`}
              onPress={() => choices.set(item.product_id, true)}
              style={({ pressed }) => [rtlRow, styles.choice, { borderRadius: radius.pill, borderColor: color.lineStrong, backgroundColor: pressed ? color.surfaceAlt : color.surface }]}>
              <TurningHourglass on={false} color={color.brand} />
              <Txt kind="small" tone="brand" style={{ fontFamily: "ArabicBold" }}>أنتظر التوفر</Txt>
            </Pressable>
            <Pressable testID={"stock-replace-" + item.product_id} accessibilityRole="button" accessibilityLabel={`استبدال ${item.name || "المنتج"} ببديل`}
              onPress={onReplace}
              style={({ pressed }) => [rtlRow, styles.choice, { borderRadius: radius.pill, borderColor: color.brand, backgroundColor: pressed ? color.brandSoft : color.brand }]}>
              <Repeat2 size={18} color={color.onBrand} strokeWidth={1.9} />
              <Txt kind="small" tone="onBrand" style={{ fontFamily: "ArabicBold" }}>استبدال ببديل</Txt>
            </Pressable>
          </View>
        </>
      )}
    </Animated.View>
  );
}

function AvailabilityChip({ item }: { item: StockItem }) {
  const meaning = item.state === "out" ? "problem" : item.state === "low" ? "attention" : item.state === "tight" ? "info" : "done";
  return <MeaningBadge label={availabilityLabel(item)} meaning={meaning} icon />;
}

function GalleryCard({ product, item, index, requested, onReplace, hideAmounts }: {
  product?: Product; item: AlternativeItem; index: number; requested?: boolean; onReplace?: () => void; hideAmounts: boolean;
}) {
  const color = usePalette();
  const corners = useCorners();
  const cover = product ? coverOf(product) : undefined;
  return (
    <Animated.View testID={(requested ? "gallery-requested-" : "gallery-alt-") + item.product_id} entering={enter(index)}
      style={{ borderRadius: corners.lg, borderWidth: 1, borderColor: requested ? color.lineStrong : color.line, backgroundColor: requested ? color.surfaceAlt : color.surface, padding: space.sm, gap: space.sm }}>
      <View style={[rtlRow, { gap: space.md }]}>
        <View style={{ width: 64, opacity: requested && isShort(item) ? 0.7 : 1 }}>
          {cover ? <Photo uri={cover} label={item.name} height={64} /> : <View style={{ height: 64, borderRadius: corners.md, backgroundColor: color.surfaceAlt, alignItems: "center", justifyContent: "center" }}><Package size={26} color={color.brand} /></View>}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          {requested && <Txt kind="caption" tone="soft">المنتج المطلوب</Txt>}
          <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{item.name}</Txt>
          {product && <Txt kind="caption" tone="soft">سعر القطعة {hideAmounts ? "••••" : formatMoney(product.price)}</Txt>}
          <AvailabilityChip item={item} />
        </View>
      </View>
      {requested ? (isShort(item) && <Txt kind="caption">{stockMessage(item)}</Txt>) : (
        <Button title={isShort(item) ? "استبدال (سينتظر التوفر أيضاً)" : "استبدال به"} icon={Repeat2} small variant={isShort(item) ? "secondary" : "primary"}
          disabled={!product} onPress={() => onReplace?.()} />
      )}
    </Animated.View>
  );
}

/** The requested product on top, its alternatives below with their availability; a choice replaces the cart line. */
export function AlternativesGallery(props: {
  area: string; line: Item; catalog: Catalog; profits?: Record<string, number>; hideAmounts: boolean; close: () => void;
  replaced: (next: Item, name: string) => void;
}) {
  return (
    <Sheet title="بدائل المنتج" onClose={props.close} expanded>
      <GalleryBody key={JSON.stringify([props.line.product_id, props.line.qty, props.area])} {...props} />
    </Sheet>
  );
}

function GalleryBody({ area, line, catalog, profits, hideAmounts, replaced }: {
  area: string; line: Item; catalog: Catalog; profits?: Record<string, number>; hideAmounts: boolean; replaced: (next: Item, name: string) => void;
}) {
  const closeNow = useSheetClose();
  const [data, setData] = useState<Alternatives | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    stockService.alternatives(area, line.product_id, line.qty)
      .then((d) => { if (live) { setData(d ?? { covered: false, items: [] }); setFailed(false); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [area, line.product_id, line.qty, attempt]);
  const index = productIndex(catalog);
  const product = (id: string) => index.get(id);
  const requested = data?.items.find((i) => i.role === "requested");
  // Alternatives the cart's catalogue knows, available ones first.
  const rows = new Map((data?.items ?? []).filter(i => i.role === "alternative").map(i => [i.product_id, i]));
  const alternatives = replacementIds(product(line.product_id), index, [...rows.keys()]).map(id => rows.get(id)!)
    .sort((a, b) => Number(isShort(a)) - Number(isShort(b)));
  function pick(alt: AlternativeItem) {
    const p = product(alt.product_id);
    if (!p) return;
    const profit = boundedProfit(p, profits?.[p.id] ?? line.profit);
    const qty = Math.min(line.qty, p.max_order_qty ?? 10000);
    const next = purchasePreview(p, qty, String(profit)).line ?? purchasePreview(p, qty, "0").line;
    if (!next) { setProblem("تعذّر استبدال المنتج بهذا البديل. راجعي حدود الكمية في الكتالوج."); return; }
    replaced(next, p.name);
    closeNow();
  }
  if (failed) return <Banner tone="warning" message="تعذّر تحميل البدائل الآن." action={{ title: "إعادة المحاولة", onPress: () => setAttempt((n) => n + 1) }} />;
  if (!data) return <View style={{ gap: space.sm }} testID="gallery-loading"><Skeleton height={96} /><Skeleton height={120} /><Skeleton height={120} /></View>;
  return (
    <View style={{ gap: space.md }} testID="alternatives-gallery">
      {requested && <GalleryCard requested item={requested} product={product(requested.product_id)} index={0} hideAmounts={hideAmounts} />}
      {!!problem && <Banner tone="warning" message={problem} />}
      <Txt kind="heading">{alternatives.length ? "بدائل بالاستعمال نفسه" : "لا بدائل مسجّلة"}</Txt>
      {!alternatives.length && <Txt kind="small" tone="soft">لم تسجّل الإدارة بدائل لهذا المنتج. يمكنك انتظار توفره، ويصل الطلب للكابتن بوسم «{waitingTag}».</Txt>}
      {alternatives.map((alt, i) => <GalleryCard key={alt.product_id} item={alt} product={product(alt.product_id)} index={i + 1} hideAmounts={hideAmounts} onReplace={() => pick(alt)} />)}
      <Button title="أنتظر توفر المنتج المطلوب" icon={Hourglass} variant="ghost" onPress={() => { waitChoices.set(line.product_id, true); closeNow(); }} />
    </View>
  );
}

/** The cart: one availability read for all lines; each short line shows its note and opens the gallery. */
export function useCartStock(sales: Sales) {
  const check = useStockCheck(sales.area, sales.cart.map((i) => ({ product_id: i.product_id, qty: i.qty })));
  const [replacing, setReplacing] = useState<Item | null>(null);
  const [swapped, setSwapped] = useState("");
  // A sent (or emptied) cart forgets her "wait" choices.
  const empty = sales.cart.length === 0;
  useEffect(() => { if (empty) waitChoices.clear(); }, [empty]);
  function replace(next: Item, name: string) {
    const old = replacing;
    if (!old) return;
    sales.changeCart(sales.cart.some((i) => i.product_id === next.product_id)
      ? sales.cart.filter((i) => i.product_id !== old.product_id).map((i) => (i.product_id === next.product_id ? { ...i, qty: i.qty + next.qty } : i))
      : sales.cart.map((i) => (i.product_id === old.product_id ? next : i)));
    setSwapped(name);
  }
  return { ...check, replacing, setReplacing, replace, swapped, clearSwapped: () => setSwapped("") };
}

/** Before sending: the short lines once more, so the choice is deliberate. Replacing re-prices the order. */
export function StockReviewCard({ sales, catalog, hideAmounts, requote }: { sales: Sales; catalog: Catalog; hideAmounts: boolean; requote: () => void }) {
  const color = usePalette();
  const stock = useCartStock(sales);
  const choices = useWaitChoices();
  // Re-price once the replaced cart is rendered (review() reads the cart of the current render).
  const pending = useRef(false);
  const cartKey = sales.cart.map((i) => i.product_id + ":" + i.qty).join(",");
  useEffect(() => { if (pending.current) { pending.current = false; requote(); } }, [cartKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const short = sales.cart.map((i) => stock.byProduct.get(i.product_id)).filter((x): x is StockItem => isShort(x));
  if (!short.length && !stock.swapped) return null;
  const allChosen = short.every((s) => choices.has(s.product_id));
  return (
    <Animated.View entering={FadeInDown.duration(260).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)}>
      <Card tone="gold" style={{ gap: space.sm }}>
        <View style={[rtlRow, { gap: space.sm }]} testID="stock-review">
          <CalendarClock size={20} color={color.goldInk} />
          <Txt kind="heading" style={{ flex: 1 }}>{short.length ? (short.length === 1 ? "منتج غير متوفر الآن" : `${short.length} منتجات غير متوفرة الآن`) : "تم الاستبدال"}</Txt>
          {short.length > 0 && <MeaningBadge label={allChosen ? waitingTag : "اختاري لكل منتج"} meaning="attention" />}
        </View>
        {!!stock.swapped && <Banner tone="success" message={`استبدلتِ المنتج بـ${stock.swapped}. حُدّث السعر.`} action={{ title: "حسناً", onPress: stock.clearSwapped }} />}
        {short.map((item) => <StockLineNote key={item.product_id} named item={{ ...item, name: item.name || productIndex(catalog).get(item.product_id)?.name }}
          onReplace={() => stock.setReplacing(sales.cart.find((i) => i.product_id === item.product_id) ?? null)} />)}
        {short.length > 0 && <Txt kind="caption" tone="soft">إن أرسلتِ الطلب كما هو يصل للكابتن بوسم «{waitingTag}»، ويُكمل التوصيل حين يتوفر المخزون، ونخبرك بذلك.</Txt>}
      </Card>
      {stock.replacing && <AlternativesGallery area={sales.area} line={stock.replacing} catalog={catalog} hideAmounts={hideAmounts}
        close={() => stock.setReplacing(null)} replaced={(next, name) => { pending.current = true; stock.replace(next, name); }} />}
    </Animated.View>
  );
}

/** The tag on her order card. */
export function OrderHoldTag({ hold }: { hold: OrderHold }) {
  return (
    <Animated.View entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} style={[rtlRow, { gap: space.xs, flexWrap: "wrap" }]}>
      <MeaningBadge label={waitingTag} meaning="attention" icon testID={"order-hold-" + hold.order_id} />
      <Txt kind="caption" tone="soft">متوقع {etaWords(hold.eta)}</Txt>
    </Animated.View>
  );
}

/** The order details: which lines wait, why and until when. */
export function OrderHoldCard({ hold }: { hold: OrderHold }) {
  const color = usePalette();
  return (
    <Animated.View entering={FadeInDown.duration(260).reduceMotion(ReduceMotion.System)}>
      <Card tone="gold" style={{ gap: space.sm }}>
        <View style={[rtlRow, { gap: space.sm }]} testID="order-hold-card">
          <Hourglass size={20} color={color.goldInk} />
          <Txt kind="heading" style={{ flex: 1 }}>{waitingTag}</Txt>
          <MeaningBadge label={`متوقع ${etaWords(hold.eta)}`} meaning="info" />
        </View>
        <Txt kind="small" tone="soft">يتابع كابتن المنطقة توفير ما ينقص طلبك، ويُكمل التوصيل حين يتوفر. سنخبرك فور اكتماله.</Txt>
        {hold.lines.map((l: HoldLine, i) => (
          <Animated.View key={l.product_id} entering={enter(i)} style={[rtlRow, { gap: space.sm, minHeight: touch - 8 }]}>
            {l.eta_basis === "transit" ? <Truck size={16} color={color.info} /> : <Package size={16} color={l.state === "out" ? color.danger : color.warning} />}
            <Txt kind="small" style={{ flex: 1 }}>{l.name} · {l.state === "out" ? `ينقص ${l.short}` : `ينقص ${l.short} من ${l.needed}`}</Txt>
            <Txt kind="caption" tone="soft">{l.eta_basis === "transit" ? "في الطريق · " : ""}{etaWords(l.eta)}</Txt>
          </Animated.View>
        ))}
      </Card>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  choice: { flex: 1, minHeight: touch, justifyContent: "center", gap: space.xs, borderWidth: 1, paddingHorizontal: space.sm },
});
