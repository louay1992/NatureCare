// Product availability in the marketer app (docs/product-availability-plan.ar.md §5.2, server 20261213100000): the
// badge on every product card, the cart line's status panel with the owner's words and its actions, her consent to wait
// for supply, the alternatives sheet that compares before replacing, «نبّهيني عند التوفّر», the category filter
// «المتوفر في محافظة…», the review's summary of the lines waiting for supply and her list «تنبيهات التوفّر».
// The server decides; the screens only explain (storefront/availability.ts holds every word).
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { ArrowLeftRight, Bell, BellRing, Check, CircleAlert, Hourglass, MapPin, Package, PackageCheck, PackageX, RotateCw, Trash2, Truck, X } from "lucide-react-native";
import { AvailabilityBadge, HeightReveal, MeaningBadge, Nudge, availabilityBadge, provinceScopeBadge } from "@naturecare/ui";
import { Banner, Button, Card, Chip, Row, Skeleton, Txt } from "../../design/kit";
import { radius, space, touch } from "../../design/tokens";
import { useCorners, usePalette } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { useKitHaptics } from "../../design/Feedback";
import { Photo, coverOf } from "../parts";
import type { Catalog, Item, Place, Product } from "../model";
import type { CheckoutOptions } from "./checkoutOptions";
import type { Sales } from "../sales";
import { familyOptions, productIndex } from "./options";
import { boundedProfit } from "./suggestedProfit";
import { purchasePreview } from "./pricing";
import { rtlRow, Sheet, useSheetClose } from "./controls";
import { stockService } from "./stockAvailability";
import {
  actionTitles, blockingLines, consentFor, consentMatches, emptyFilterText, failedView, familyLabel, inProvince, inquiryWords, lineView, mergeRefusal,
  orderable, replacementCart, waitingLines, watchWords, type AvailabilityWatch, type CheckLine, type CheckResult, type LineAction, type LineView,
  type ProvinceAvailability, type WatchResult,
} from "./availability";
import {
  availabilityService, setAvailabilityPlace, useAvailabilityCatalogue, useAvailabilityCheck, useAvailabilityPlace, useAvailabilityRecheck, type CartCheck,
} from "./availabilityService";

const enter = (i = 0) => FadeInDown.duration(240).delay(Math.min(i, 8) * 60).reduceMotion(ReduceMotion.System);
const toneColors = (color: ReturnType<typeof usePalette>, tone: LineView["tone"]) =>
  tone === "done" ? { ink: color.success, fill: color.successSoft } : tone === "attention" ? { ink: color.warning, fill: color.warningSoft }
  : tone === "problem" ? { ink: color.danger, fill: color.dangerSoft } : { ink: color.info, fill: color.infoSoft };

// ── The badge ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The category filter in force: cards inside it read «متاح في [المحافظة]» (or «في بعض المناطق») instead. */
export const ProvinceScope = createContext<ProvinceAvailability | null>(null);

/** A product's (or a family's) badge, from the labels cached with the catalogue. */
export function ProductAvailabilityBadge({ product, size = "small", showSoon = false }: { product: Product; size?: "small" | "regular"; showSoon?: boolean }) {
  const catalogue = useAvailabilityCatalogue();
  const scope = useContext(ProvinceScope);
  if (!catalogue) return null;
  const options = familyOptions(product).map((o) => o.id);
  const inScope = scope ? inProvince(scope, product.id, options) : undefined;
  const view = scope && inScope ? provinceScopeBadge(inScope, { id: scope.province_id, name: scope.province_name })
    : availabilityBadge(familyLabel(catalogue.products, product.id, options), { multi: catalogue.multi_provinces });
  return <AvailabilityBadge view={view} size={size} showSoon={showSoon} testID={`availability-${product.id}`} />;
}

// ── The cart line's status panel ──────────────────────────────────────────────────────────────────────────────────
function LineGlyph({ glyph, color }: { glyph: LineView["glyph"]; color: string }) {
  const Icon = glyph === "ok" ? PackageCheck : glyph === "wait" ? Hourglass : glyph === "transit" ? Truck : glyph === "area" ? MapPin
    : glyph === "error" ? CircleAlert : PackageX;
  return <Icon size={20} color={color} strokeWidth={1.9} />;
}

export type LinePanelProps = {
  view: LineView; productName: string; consented: boolean; staleConsent: boolean; refused?: CheckLine["reason"];
  act: (action: LineAction | "withdraw") => void; compact?: boolean; testID?: string;
};

/** Opens by its height under the line; the owner's words, then the actions of that state. */
export function LinePanel({ view, productName, consented, staleConsent, refused, act, compact, testID }: LinePanelProps) {
  const color = usePalette();
  const corners = useCorners();
  const c = toneColors(color, consented ? "info" : view.tone);
  if (compact && view.tone === "done") {
    return <HeightReveal testID={testID}><View style={[rtlRow, { gap: space.xs, paddingTop: 2 }]} accessibilityLiveRegion="polite">
      <PackageCheck size={16} color={color.success} strokeWidth={1.9} /><Txt kind="caption" tone="success">{view.title}</Txt>
    </View></HeightReveal>;
  }
  return (
    <HeightReveal testID={testID}>
      <View style={{ backgroundColor: c.fill, borderRadius: corners.md, padding: space.sm, gap: space.sm, marginTop: 2 }} accessibilityLiveRegion="polite">
        <View style={[rtlRow, { gap: space.sm, alignItems: "flex-start" }]}>
          <LineGlyph glyph={consented ? "wait" : view.glyph} color={c.ink} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {consented ? <>
              <Txt kind="small" style={{ fontFamily: "ArabicBold", color: c.ink }}>أكّدتِ الطلب بانتظار التوريد</Txt>
              <Txt kind="caption">{view.body ?? view.title}</Txt>
            </> : <>
              <Txt kind="small" style={{ fontFamily: "ArabicBold", color: c.ink }}>{view.title}</Txt>
              {!!view.body && <Txt kind="caption">{view.body}</Txt>}
            </>}
            {!!view.partial && <Txt kind="caption" style={{ fontFamily: "ArabicBold" }}>{view.partial}</Txt>}
            {!consented && staleConsent && view.waits && <Txt kind="caption" tone="warning">تغيّرت الوجهة أو الكمية أو مدة التوريد، فأكّدي الانتظار من جديد.</Txt>}
            {!consented && refused && <Txt kind="caption" tone="danger">{refused === "consent_changed" ? "تغيّر التوفّر منذ موافقتك. راجعي هذا المنتج قبل الإرسال." : "يحتاج هذا المنتج موافقتك على الانتظار قبل الإرسال."}</Txt>}
          </View>
        </View>
        {consented ? (
          <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
            <Button title="تغيير" small variant="ghost" onPress={() => act("withdraw")} />
            <Button title={actionTitles.alternatives} small variant="ghost" icon={ArrowLeftRight} onPress={() => act("alternatives")} />
          </View>
        ) : view.actions.length > 0 && (
          <View style={{ gap: space.xs }}>
            {view.actions.map((action, i) => <ActionButton key={action} action={action} first={i === 0} productName={productName} onPress={() => act(action)} />)}
          </View>
        )}
      </View>
    </HeightReveal>
  );
}

function ActionButton({ action, first, productName, onPress }: { action: LineAction; first: boolean; productName: string; onPress: () => void }) {
  const icon = action === "confirm_wait" ? Hourglass : action === "alternatives" ? ArrowLeftRight : action === "remove" ? Trash2 : action === "notify" ? Bell
    : action === "pick_area" ? MapPin : RotateCw;
  return <Button title={actionTitles[action]} small icon={icon} variant={first ? "primary" : action === "remove" ? "ghost" : "secondary"}
    hint={`${actionTitles[action]}: ${productName}`} testID={`line-${action}`} onPress={onPress} />;
}

// ── The cart's availability: one check for every line, the refusal laid over it, the sheets it opens ─────────────
export type CartAvailability = CartCheck & {
  merged: CheckResult | null;
  province: string; area: string; provinceName: string;
  viewOf: (item: Item) => { view: LineView; consented: boolean; stale: boolean; refused?: CheckLine["reason"] } | null;
  act: (item: Item, action: LineAction | "withdraw") => void;
  blocking: ReturnType<typeof blockingLines>;
  waiting: CheckLine[];
  sheets: React.ReactNode;
};

export function useCartAvailability(sales: Sales, catalog: Catalog, { profits = {}, hideAmounts = false, onPickArea, requote, checkout }: {
  profits?: Record<string, number>; hideAmounts?: boolean; onPickArea?: () => void;
  /** After a replacement in the review: price the order again. */
  checkout?: CheckoutOptions | null;
  requote?: () => void;
} = {}): CartAvailability {
  const items = useMemo(() => sales.cart.map((i) => ({ product_id: i.product_id, qty: i.qty })), [sales.cart]);
  const check = useAvailabilityCheck(sales.province, sales.area, items);
  const haptic = useKitHaptics();
  const [replacing, setReplacing] = useState<Item | null>(null);
  const [notifying, setNotifying] = useState<Item | null>(null);
  const provinceName = catalog.provinces.find((p) => p.id === sales.province)?.name ?? check.check?.province_name ?? "";
  // The refusal is newer than the check until the next check lands.
  const refusal = sales.refusal;
  const checkedAt = check.checkedAt;
  const merged = refusal && refusal.at > checkedAt ? mergeRefusal(check.check, refusal.lines, sales.province) : check.check;
  // The governorate checked is the one the product page and a notice re-check by default.
  useEffect(() => {
    if (sales.province && provinceName) setAvailabilityPlace({ province_id: sales.province, province_name: provinceName,
      area_id: sales.area || null, area_name: catalog.areas.find((a) => a.id === sales.area)?.name ?? null });
  }, [sales.province, sales.area, provinceName, catalog.areas]);
  const index = productIndex(catalog);
  const byId = new Map((merged?.items ?? []).map((l) => [l.product_id, l]));
  const refusedIds = new Map((refusal && refusal.at > checkedAt ? refusal.lines : []).map((l) => [l.product_id, l.reason]));
  const viewOf = (item: Item) => {
    if (!sales.province || check.supported === false) return null;
    const line = byId.get(item.product_id);
    if (!line) return check.failed ? { view: failedView, consented: false, stale: false } : null;
    const view = lineView(line, { province: provinceName || merged?.province_name, product: index.get(item.product_id)?.name, lead_days: merged?.lead_days, transit_hours: merged?.transit_hours });
    if (!view) return null;
    const consented = view.waits && consentMatches(item.wait, sales.province, sales.area, item.qty, line) && !refusedIds.has(item.product_id);
    return { view, consented, stale: !!item.wait && !consented, refused: refusedIds.get(item.product_id) };
  };
  function act(item: Item, action: LineAction | "withdraw") {
    if (action === "confirm_wait") { haptic("success"); sales.setLineWait(item.product_id, consentFor(sales.province, sales.area, item.qty, byId.get(item.product_id))); if (refusedIds.has(item.product_id)) sales.clearRefusal(); }
    else if (action === "withdraw") sales.setLineWait(item.product_id, null);
    else if (action === "alternatives") setReplacing(item);
    else if (action === "notify") setNotifying(item);
    else if (action === "remove") { haptic("light"); sales.remove(item.product_id); }
    else if (action === "pick_area") onPickArea?.();
    else if (action === "retry") check.retry();
  }
  const pendingQuote = useRef(false);
  const cartKey = sales.cart.map((i) => i.product_id + ":" + i.qty).join(",");
  useEffect(() => { if (pendingQuote.current) { pendingQuote.current = false; requote?.(); } }, [cartKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheets = <>
    {replacing && <AlternativesSheet line={replacing} catalog={catalog} province={sales.province} area={sales.area} provinceName={provinceName}
      profits={profits} hideAmounts={hideAmounts} close={() => setReplacing(null)}
      sales={sales} checkout={checkout}
      replaced={(draft) => { pendingQuote.current = true; sales.changeCart(draft); }} />}
    {notifying && <NotifySheet product={index.get(notifying.product_id)} catalog={catalog} province={sales.province} area={sales.area} qty={notifying.qty} close={() => setNotifying(null)} />}
  </>;
  return { ...check, merged, province: sales.province, area: sales.area, provinceName, viewOf, act,
    blocking: blockingLines(sales.cart, merged, sales.province, sales.area), waiting: waitingLines(sales.cart, merged, sales.province, sales.area), sheets };
}

/** The panel under one cart line (nothing while the governorate is unknown or the line needs nothing). */
export function CartLineAvailability({ availability, item, productName, compactDone }: { availability: CartAvailability; item: Item; productName: string; compactDone?: boolean }) {
  const shown = availability.viewOf(item);
  if (!shown) return availability.loading && availability.province && availability.supported !== false && !availability.merged
    ? <View testID={`availability-loading-${item.product_id}`}><Skeleton height={22} width="60%" /></View> : null;
  return <LinePanel view={shown.view} productName={productName} consented={shown.consented} staleConsent={shown.stale} refused={shown.refused}
    compact={compactDone} act={(a) => availability.act(item, a)} testID={`availability-line-${item.product_id}`} />;
}

/** The place step: the lines that need her before the price review, under the governorate she just picked. */
export function PlaceAvailabilityCard({ availability, sales, catalog }: { availability: CartAvailability; sales: Sales; catalog: Catalog }) {
  const color = usePalette();
  if (!sales.province || availability.supported === false) return null;
  const index = productIndex(catalog);
  const lines = sales.cart.map((item) => ({ item, shown: availability.viewOf(item), name: index.get(item.product_id)?.name ?? "منتج" }));
  const attention = lines.filter((l) => l.shown && l.shown.view.tone !== "done");
  const allReady = !!availability.merged && !availability.failed && !availability.loading && lines.every((l) => l.shown?.view.tone === "done");
  return (
    <Animated.View entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} layout={LinearTransition.duration(220).reduceMotion(ReduceMotion.System)} testID="place-availability">
      <View style={{ gap: space.sm, borderTopWidth: 1, borderColor: color.line, paddingTop: space.md }}>
        <View style={[rtlRow, { gap: space.sm }]}>
          <PackageCheck size={20} color={allReady ? color.success : color.brand} strokeWidth={1.9} />
          <Txt kind="heading" style={{ flex: 1 }}>التوفّر في {availability.provinceName || "المحافظة المختارة"}</Txt>
          {availability.loading && <MeaningBadge label="جارٍ التحقق…" meaning="info" />}
        </View>
        {availability.merged?.items.some((l) => l.state === "no_coverage") && <Banner tone="info" message={sales.fromBalance ? "لا يمكن حجز الرصيد قبل تعيين كابتن. اختاري منطقة مغطّاة." : "التوفّر المحلي غير مؤكّد. طلب التوصيل سيبقى بانتظار تعيين كابتن."} />}
        {availability.failed && !availability.merged && <Banner tone="warning" message={failedView.title} action={{ title: actionTitles.retry, onPress: availability.retry }} />}
        {allReady && <Txt kind="small" tone="success" accessibilityLiveRegion="polite">كل منتجات السلة متاحة للطلب في {availability.provinceName}.</Txt>}
        {attention.map(({ item, name }, i) => (
          <Animated.View key={item.product_id} entering={enter(i)} style={{ gap: 4 }}>
            <Txt kind="small" style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{name} × {item.qty}</Txt>
            <CartLineAvailability availability={availability} item={item} productName={name} />
          </Animated.View>
        ))}
      </View>
    </Animated.View>
  );
}

/** The review: the lines that will wait for supply, before she confirms. */
export function WaitingSummary({ availability, catalog }: { availability: CartAvailability; catalog: Catalog }) {
  const color = usePalette();
  if (!availability.waiting.length) return null;
  const index = productIndex(catalog);
  return (
    <Animated.View entering={FadeInDown.duration(260).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)}>
      <Card tone="gold" style={{ gap: space.sm }}>
        <View style={[rtlRow, { gap: space.sm }]} testID="waiting-summary">
          <Hourglass size={20} color={color.goldInk} />
          <Txt kind="heading" style={{ flex: 1 }}>بنود بانتظار التوريد</Txt>
          <MeaningBadge label={String(availability.waiting.length)} meaning="attention" />
        </View>
        {availability.waiting.map((line) => {
          const view = lineView(line, { province: availability.provinceName, product: index.get(line.product_id)?.name, lead_days: availability.merged?.lead_days, transit_hours: availability.merged?.transit_hours });
          return <View key={line.product_id} style={[rtlRow, { gap: space.sm, minHeight: touch - 8 }]}>
            {line.in_transit ? <Truck size={16} color={color.info} /> : <Package size={16} color={color.warning} />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>{index.get(line.product_id)?.name ?? line.name} × {line.qty}</Txt>
              <Txt kind="caption" tone="soft">{view?.partial ?? view?.body ?? view?.title}</Txt>
            </View>
          </View>;
        })}
        <Txt kind="caption" tone="soft">يصل الطلب للكابتن بانتظار التوريد، ونخبرك حين تتوفر المنتجات.</Txt>
      </Card>
    </Animated.View>
  );
}

// ── Alternatives: only what can be ordered at the same destination, compared before replacing ───────────────────
type Candidate = { product: Product; line: CheckLine; draft: Item[]; qty: number };
type Comparison = Awaited<ReturnType<Sales["previewCart"]>>;
type AlternativeProps = {
  line: Item; catalog: Catalog; province: string; area: string; provinceName: string; profits: Record<string, number>; hideAmounts: boolean;
  sales: Sales; checkout?: CheckoutOptions | null; replaced: (draft: Item[]) => void;
};
export function AlternativesSheet({ close, ...props }: AlternativeProps & { close: () => void }) {
  return <Sheet title="بدائل المنتج" onClose={close} expanded>
    <AlternativesBody {...props} />
  </Sheet>;
}

function AlternativesBody({ line, catalog, province, area, provinceName, profits, hideAmounts, sales, checkout, replaced }: AlternativeProps) {
  const closeNow = useSheetClose();
  const color = usePalette();
  const index = productIndex(catalog);
  const current = index.get(line.product_id);
  const [state, setState] = useState<{ list: Candidate[] | null; failed: boolean }>({ list: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<Candidate | null>(null);
  const [comparison, setComparison] = useState<{ before: Comparison; after: Comparison } | null>(null);
  const [pricing, setPricing] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { ++request.current; }, []);
  async function compare(candidate: Candidate, previous?: Comparison) {
    const id = ++request.current;
    setPicked(candidate); setPricing(true); setError(""); setComparison(null);
    try {
      const [before, after] = await Promise.all([sales.previewCart(sales.cart, checkout), sales.previewCart(candidate.draft, checkout)]);
      const check = await availabilityService.check(province, area, after.units);
      if (id !== request.current) return;
      if (!check || check.items.some((l) => {
        const paid = candidate.draft.find((i) => i.product_id === l.product_id)?.qty ?? 0;
        return (l.product_id === candidate.product.id && !orderable(l)) || (l.qty > paid && l.state !== "immediate");
      })) throw Error("تغيّر توفّر البديل أو الهدية. راجعي الكمية والعرض.");
      const latest = check.items.find((i) => i.product_id === candidate.product.id);
      if (!latest) throw Error("لم نجد البديل في التسعير النهائي.");
      if (previous && after.revision === previous.revision && before.revision === comparison?.before.revision
          && latest.state === candidate.line.state && latest.short === candidate.line.short) {
        replaced(candidate.draft); closeNow(); return;
      }
      setPicked({ ...candidate, line: latest });
      setComparison({ before, after });
      if (previous) setError("تغيّر التسعير أو التوفّر. راجعي المقارنة الجديدة.");
    } catch (e) {
      if (id === request.current) setError(hideAmounts ? "تعذّرت المقارنة. راجعي المنطقة والعروض والقسيمة." : (e as Error).message);
    } finally { if (id === request.current) setPricing(false); }
  }
  const money = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const signed = (n: number) => (hideAmounts ? "••••" : n === 0 ? "بلا فرق" : `${n > 0 ? "زيادة" : "نقص"} ${formatMoney(Math.abs(n))}`);
  useEffect(() => {
    let live = true;
    (async () => {
      // The administration's alternatives when the server has them, else the same category's published products.
      let ids: string[] = [];
      if (area) {
        const listed = await stockService.alternatives(area, line.product_id, line.qty).catch(() => null);
        ids = (listed?.items ?? []).filter((i) => i.role === "alternative").map((i) => i.product_id);
      }
      if (!ids.length && current) ids = catalog.products.filter((p) => p.category_id === current.category_id && p.id !== current.id && !familyOptions(p).length).map((p) => p.id);
      ids = ids.filter((id) => id !== line.product_id && index.has(id)).slice(0, 12);
      if (!ids.length) { if (live) setState({ list: [], failed: false }); return; }
      const drafts = ids.flatMap((id) => {
        const product = index.get(id)!;
        const existing = sales.cart.find((i) => i.product_id === id);
        const profit = boundedProfit(product, profits[id] ?? line.profit);
        const next = existing ?? purchasePreview(product, line.qty, String(profit)).line ?? purchasePreview(product, line.qty, "0").line;
        const draft = next && replacementCart<Item>(sales.cart, line, next, product.max_order_qty ?? 10000);
        return draft ? [{ product, draft, qty: line.qty + (existing?.qty ?? 0) }] : [];
      });
      if (!drafts.length) { if (live) setState({ list: [], failed: false }); return; }
      const check = await availabilityService.check(province, area || null, drafts.map(({ product, qty }) => ({ product_id: product.id, qty })));
      if (!check) throw Error("تعذّر فحص البدائل");
      const byId = new Map(check.items.map((l) => [l.product_id, l]));
      const list = drafts.flatMap((draft): Candidate[] => {
        const l = byId.get(draft.product.id);
        return l && orderable(l) ? [{ ...draft, line: l }] : [];
      }).sort((a, b) => Number(a.line.state !== "immediate") - Number(b.line.state !== "immediate"));
      if (live) setState({ list, failed: false });
    })().catch(() => { if (live) setState({ list: null, failed: true }); });
    return () => { live = false; };
  }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (state.failed) return <Banner tone="warning" message="تعذّر تحميل البدائل الآن." action={{ title: "إعادة المحاولة", onPress: () => setAttempt((n) => n + 1) }} />;
  if (!state.list) return <View style={{ gap: space.sm }} testID="alternatives-loading"><Skeleton height={96} /><Skeleton height={96} /><Skeleton height={96} /></View>;
  if (picked && current) {
    const before = comparison?.before, after = comparison?.after;
    const change = (a: number, b: number) => hideAmounts ? "••••" : money(b) + " (" + signed(b - a) + ")";
    return (
      <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} style={{ gap: space.md }} testID="alternative-compare">
        <Txt kind="heading">قبل الاستبدال</Txt>
        <View style={[rtlRow, { gap: space.sm }]}>
          <Txt kind="small" style={{ flex: 1, textAlign: "center" }} numberOfLines={2}>{current.name}</Txt>
          <ArrowLeftRight size={18} color={color.brand} />
          <Txt kind="small" style={{ flex: 1, textAlign: "center", fontFamily: "ArabicBold" }} numberOfLines={2}>{picked.product.name}</Txt>
        </View>
        {pricing && <Skeleton height={160} />}
        {!!error && <Banner tone="warning" message={error} />}
        {before && after && <>
          <Card style={{ gap: 4 }}>
            <Row label="كمية البديل بعد الدمج" value={String(picked.qty)} />
            <Row stacked label="التوصيل" value={change(before.delivery, after.delivery)} />
            {!!(before.fees || after.fees) && <Row stacked label="عمولة التحصيل" value={change(before.fees, after.fees)} />}
            {!!(before.discount || after.discount) && <Row stacked label="الحسم" value={change(before.discount, after.discount)} />}
            {!!(before.free || after.free) && <Row label="القطع المجانية" value={after.free + " (سابقاً " + before.free + ")"} />}
            <Row label="الإجمالي السابق" value={money(before.total)} />
            <Row stacked label={sales.fromBalance ? "الخصم من الرصيد" : "إجمالي الزبون"} value={change(before.total, after.total)} strong />
            {!sales.fromBalance && <Row stacked label="ربحك" value={change(before.profit, after.profit)} tone={hideAmounts ? undefined : after.profit < before.profit ? "danger" : "success"} />}
          </Card>
          {before.gift !== after.gift && <Banner tone="warning" message="تغيّرت هدية السلة مع البديل." />}
          {!!(before.voucher || after.voucher) && <Txt kind="caption">القسيمة بعد الاستبدال {after.voucher ? (hideAmounts ? "مطبّقة" : after.voucher) : "لن تُطبّق"}</Txt>}
          {picked.line.state === "on_request" && <Banner tone="info" message="هذا البديل بانتظار التوريد، فنطلب موافقتك عليه بعد الاستبدال." />}
          <Button title="استبدال المنتج" icon={Check} testID="alternative-confirm" onPress={() => void compare(picked, after)} />
        </>}
        {!pricing && !comparison && <Button title="إعادة المقارنة" onPress={() => void compare(picked)} />}
        <Button title="رجوع إلى البدائل" variant="ghost" onPress={() => { ++request.current; setPicked(null); setAttempt((n) => n + 1); }} />
      </Animated.View>
    );
  }
  return (
    <View style={{ gap: space.md }} testID="alternatives-sheet">
      <Txt kind="small" tone="soft">بدائل متاحة للطلب في {provinceName || "المحافظة المختارة"}، بالكمية نفسها.</Txt>
      {!state.list.length && <Banner tone="info" message="لا بدائل متاحة للطلب في هذه الوجهة الآن." />}
      {state.list.map((cand, i) => {
        const cover = coverOf(cand.product);
        return (
          <Animated.View key={cand.product.id} entering={enter(i)}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${cand.product.name}، ${cand.line.state === "immediate" ? "متاح الآن" : "بانتظار التوريد"}، يقارن قبل الاستبدال`}
              onPress={() => void compare(cand)} testID={`alternative-${cand.product.id}`}
              style={({ pressed }) => [rtlRow, { gap: space.md, padding: space.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.surfaceAlt : color.surface }]}>
              <View style={{ width: 60 }}>{cover ? <Photo product={cand.product} uri={cover} label={cand.product.name} height={60} /> : <View style={{ height: 60, borderRadius: radius.md, backgroundColor: color.surfaceAlt, alignItems: "center", justifyContent: "center" }}><Package size={24} color={color.brand} /></View>}</View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{cand.product.name}</Txt>
                <MeaningBadge label={cand.line.state === "immediate" ? `متاح للطلب في ${provinceName}` : "بانتظار التوريد"} meaning={cand.line.state === "immediate" ? "done" : "attention"} icon />
                <Txt kind="caption" tone="soft">الكمية بعد الاستبدال {cand.qty} · قارني الإجمالي</Txt>
              </View>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

// ── «نبّهيني عند التوفّر» ───────────────────────────────────────────────────────────────────────────────────────
export function NotifySheet({ product, catalog, province: startProvince = "", area: startArea = "", qty = 1, close, replaceWatch, onSaved }: {
  product?: Product; catalog: Catalog; province?: string; area?: string; qty?: number; close: () => void;
  /** Editing her list: the old wish is cancelled once the new one is saved. */
  replaceWatch?: string; onSaved?: () => void;
}) {
  return <Sheet title="نبّهيني عند التوفّر" onClose={close}>
    <NotifyBody product={product} catalog={catalog} startProvince={startProvince} startArea={startArea} qty={qty} replaceWatch={replaceWatch} onSaved={onSaved} />
  </Sheet>;
}

function PlaceChips({ places, value, onChange, testID }: { places: Place[]; value: string; onChange: (id: string) => void; testID?: string }) {
  return <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm }]} testID={testID}>
    {places.map((p) => <Chip key={p.id} title={p.name} active={value === p.id} radio onPress={() => onChange(value === p.id ? "" : p.id)} />)}
  </View>;
}

function NotifyBody({ product, catalog, startProvince, startArea, qty, replaceWatch, onSaved }: {
  product?: Product; catalog: Catalog; startProvince: string; startArea: string; qty: number; replaceWatch?: string; onSaved?: () => void;
}) {
  const color = usePalette();
  const closeNow = useSheetClose();
  const remembered = useAvailabilityPlace();
  const [province, setProvince] = useState(startProvince || remembered?.province_id || "");
  const [area, setArea] = useState(startArea);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<WatchResult | null>(null);
  const [rung, setRung] = useState(0);
  const haptic = useKitHaptics();
  const areas = catalog.areas.filter((a) => a.province_id === province);
  const provinceName = catalog.provinces.find((p) => p.id === province)?.name ?? "";
  async function save() {
    if (!product || !province) return;
    setBusy(true); setError("");
    try {
      const result = await availabilityService.watch(product.id, province, area || null, qty);
      if (replaceWatch && result.state !== "immediate") await availabilityService.unwatch(replaceWatch).catch(() => false);
      setDone(result); setRung((n) => n + 1); haptic("success");
      setAvailabilityPlace({ province_id: province, province_name: provinceName, area_id: area || null, area_name: areas.find((a) => a.id === area)?.name ?? null });
      onSaved?.();
    } catch (e) { setError((e as Error).message || "تعذّر حفظ التنبيه. أعيدي المحاولة."); haptic("error"); }
    finally { setBusy(false); }
  }
  if (!product) return <Banner tone="warning" message="المنتج غير موجود في الكتالوج الحالي." />;
  if (done) {
    const words = watchWords(done, provinceName);
    return (
      <Animated.View entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} style={{ gap: space.md, alignItems: "center", paddingVertical: space.md }} testID="notify-done">
        <Nudge play={rung}>{done.state === "immediate" ? <PackageCheck size={44} color={color.success} strokeWidth={1.7} /> : <BellRing size={44} color={color.brand} strokeWidth={1.7} />}</Nudge>
        <Txt kind="heading" style={{ textAlign: "center" }} accessibilityRole="header">{words.title}</Txt>
        <Txt tone="soft" style={{ textAlign: "center" }}>{words.body}</Txt>
        {words.inquiry && <Banner tone="info" message="أرسلنا استعلام توفّر للإدارة" />}
        <Button title="تم" style={{ alignSelf: "stretch" }} onPress={closeNow} />
      </Animated.View>
    );
  }
  return (
    <View style={{ gap: space.md }} testID="notify-sheet">
      <View style={[rtlRow, { gap: space.md }]}>
        <View style={{ width: 52 }}>{coverOf(product) ? <Photo product={product} uri={coverOf(product)} label={product.name} height={52} /> : <Package size={28} color={color.brand} />}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{product.name}</Txt>
          <Txt kind="caption" tone="soft">نخبرك بإشعار حين يصبح متاحًا للطلب في المحافظة التي تختارينها.</Txt>
        </View>
      </View>
      <Txt kind="heading">المحافظة</Txt>
      <PlaceChips places={catalog.provinces} value={province} onChange={(id) => { setProvince(id); setArea(""); }} testID="notify-provinces" />
      {areas.length > 1 && <>
        <Txt kind="heading">المنطقة <Txt kind="small" tone="soft">(اختياري)</Txt></Txt>
        <PlaceChips places={areas} value={area} onChange={setArea} testID="notify-areas" />
      </>}
      {!!error && <Banner tone="danger" message={error} />}
      <Button title="نبّهيني عند التوفّر" icon={Bell} loading={busy} disabled={!province} testID="notify-save" onPress={() => void save()} />
    </View>
  );
}

// ── The category filter «المتوفر في محافظة…» ─────────────────────────────────────────────────────────────────────
export function ProvinceFilterSheet({ catalog, current, close, apply }: {
  catalog: Catalog; current?: string; close: () => void; apply: (filter: ProvinceAvailability) => void;
}) {
  return <Sheet title="المتوفر في محافظة…" onClose={close}><ProvinceFilterBody catalog={catalog} current={current} apply={apply} /></Sheet>;
}

function ProvinceFilterBody({ catalog, current, apply }: { catalog: Catalog; current?: string; apply: (filter: ProvinceAvailability) => void }) {
  const closeNow = useSheetClose();
  const remembered = useAvailabilityPlace();
  const [chosen, setChosen] = useState(current || remembered?.province_id || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function show() {
    if (!chosen) return;
    setBusy(true); setError("");
    try {
      const result = await availabilityService.province(chosen);
      if (!result) { setError("هذا الفلتر غير متاح بعد على النظام."); return; }
      const name = result.province_name || catalog.provinces.find((p) => p.id === chosen)?.name || "";
      setAvailabilityPlace({ province_id: chosen, province_name: name });
      apply({ ...result, province_name: name });
      closeNow();
    } catch (e) { setError((e as Error).message || "تعذّر قراءة التوفّر الآن."); }
    finally { setBusy(false); }
  }
  return (
    <View style={{ gap: space.md }} testID="province-filter-sheet">
      <Txt kind="small" tone="soft">نعرض المنتجات المتاحة فورًا في المحافظة التي تختارينها، بلا أرقام.</Txt>
      <PlaceChips places={catalog.provinces} value={chosen} onChange={setChosen} testID="filter-provinces" />
      {!!error && <Banner tone="danger" message={error} action={{ title: "إعادة المحاولة", onPress: () => void show() }} />}
      <Button title="عرض المتوفر" icon={MapPin} loading={busy} disabled={!chosen} testID="filter-apply" onPress={() => void show()} />
    </View>
  );
}

/** The chip in the catalogue's results bar: «المتوفر في محافظة…», then «المتوفر في دمشق ✕». */
export function ProvinceFilterChip({ filter, open, clear }: { filter: ProvinceAvailability | null; open: () => void; clear: () => void }) {
  const color = usePalette();
  const active = !!filter;
  return (
    <Animated.View entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} layout={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
      style={[rtlRow, { borderRadius: radius.pill, borderWidth: 1, borderColor: active ? color.brand : color.line, backgroundColor: active ? color.brandSoft : color.surface, minHeight: touch - 8, flexShrink: 1 }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={open} testID="province-filter-chip"
        accessibilityLabel={active ? `المتوفر في ${filter.province_name}، تغيير المحافظة` : "المتوفر في محافظة، اختيار المحافظة"}
        style={({ pressed }) => [rtlRow, { gap: 4, paddingHorizontal: space.sm, minHeight: touch, opacity: pressed ? 0.75 : 1, flexShrink: 1 }]}>
        <MapPin size={15} color={active ? color.brand : color.inkSoft} />
        <Txt kind="caption" tone={active ? "brand" : "ink"} numberOfLines={1} style={{ fontFamily: "ArabicBold", flexShrink: 1 }}>{active ? `المتوفر في ${filter.province_name}` : "المتوفر في محافظة…"}</Txt>
      </Pressable>
      {active && <Pressable accessibilityRole="button" accessibilityLabel="إلغاء فلتر المحافظة" onPress={clear} hitSlop={6} testID="province-filter-clear"
        style={({ pressed }) => ({ width: touch - 8, height: touch, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
        <X size={16} color={color.brand} />
      </Pressable>}
    </Animated.View>
  );
}

export { emptyFilterText };

// ── The product page ──────────────────────────────────────────────────────────────────────────────────────────────
/** The badge, then the check at the governorate she last chose (a notice's own, else her last), with «تغيير» and
 *  «نبّهيني عند التوفّر» when it cannot be ordered there. Re-reads when a notice asks. */
export function ProductAvailability({ product, catalog, qty = 1 }: { product: Product; catalog: Catalog; qty?: number }) {
  const color = usePalette();
  const catalogue = useAvailabilityCatalogue();
  const place = useAvailabilityPlace();
  const recheck = useAvailabilityRecheck();
  const [choosing, setChoosing] = useState(false);
  const [notifying, setNotifying] = useState(false);
  const [state, setState] = useState<{ key: string; line: CheckLine | null; failed: boolean }>({ key: "", line: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const options = familyOptions(product);
  const target = options.length ? null : product.id;
  const key = place && target ? `${place.province_id}|${place.area_id ?? ""}|${target}|${qty}|${recheck}|${attempt}` : "";
  useEffect(() => {
    if (!key || !place || !target) return;
    let live = true;
    availabilityService.check(place.province_id, place.area_id ?? null, [{ product_id: target, qty }])
      .then((check) => { if (live) setState({ key, line: check?.items.find((l) => l.product_id === target) ?? null, failed: false }); })
      .catch(() => { if (live) setState({ key, line: null, failed: true }); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (catalogue === null) return null;
  const label = catalogue ? familyLabel(catalogue.products, product.id, options.map((o) => o.id)) : undefined;
  const badge = catalogue ? availabilityBadge(label, { multi: catalogue.multi_provinces }) : null;
  const view = state.key === key && state.line ? lineView(state.line, { province: place?.province_name, product: product.name }) : null;
  const canNotify = badge?.notify || (view && (state.line?.state === "unavailable" || state.line?.state === "blocked"));
  return (
    <View style={{ gap: space.sm }} testID="product-availability">
      <AvailabilityBadge view={badge} size="regular" showSoon testID={`availability-${product.id}`} />
      {target && (place ? (
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          <MapPin size={16} color={color.inkSoft} />
          <View style={{ flex: 1, minWidth: 0 }}>
            {state.key !== key ? <Skeleton height={18} width="70%" />
              : state.failed ? <Txt kind="small" tone="warning">{failedView.title}</Txt>
              : state.line?.state === "no_coverage" ? <Txt kind="small" tone="warning">لا توجد تغطية توصيل محلية في هذه المنطقة.</Txt>
              : view ? <Animated.View key={view.title} entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)}>
                <Txt kind="small" tone={view.tone === "done" ? "success" : view.tone === "problem" ? "danger" : view.tone === "attention" ? "warning" : "info"} style={{ fontFamily: "ArabicBold" }}>{view.title}</Txt>
                {!!view.body && <Txt kind="caption" tone="soft">{view.body}</Txt>}
              </Animated.View>
              : <Txt kind="small" tone="soft">في {place.province_name}{place.area_name ? ` · ${place.area_name}` : ""}</Txt>}
          </View>
          {state.failed ? <Button title="إعادة المحاولة" small variant="ghost" onPress={() => setAttempt((n) => n + 1)} />
            : <Button title="تغيير" small variant="ghost" onPress={() => setChoosing(true)} />}
        </View>
      ) : <Button title="تحقّقي من التوفّر في محافظة…" small variant="secondary" icon={MapPin} onPress={() => setChoosing(true)} />)}
      {canNotify && <Button title="نبّهيني عند التوفّر" small variant="secondary" icon={Bell} testID="product-notify" onPress={() => setNotifying(true)} />}
      {choosing && <Sheet title="التوفّر في محافظة…" onClose={() => setChoosing(false)}><PlacePick catalog={catalog} /></Sheet>}
      {notifying && <NotifySheet product={product} catalog={catalog} province={place?.province_id} area={place?.area_id ?? ""} qty={qty} close={() => setNotifying(false)} />}
    </View>
  );
}

function PlacePick({ catalog }: { catalog: Catalog }) {
  const closeNow = useSheetClose();
  const place = useAvailabilityPlace();
  const [province, setProvince] = useState(place?.province_id ?? "");
  const [area, setArea] = useState(place?.area_id ?? "");
  const areas = catalog.areas.filter((a) => a.province_id === province);
  return <View style={{ gap: space.md }}>
    <Txt kind="heading">المحافظة</Txt>
    <PlaceChips places={catalog.provinces} value={province} onChange={(id) => { setProvince(id); setArea(""); }} />
    {areas.length > 1 && <><Txt kind="heading">المنطقة <Txt kind="small" tone="soft">(اختياري)</Txt></Txt><PlaceChips places={areas} value={area} onChange={setArea} /></>}
    <Button title="التحقق من التوفّر" disabled={!province} onPress={() => {
      setAvailabilityPlace({ province_id: province, province_name: catalog.provinces.find((p) => p.id === province)?.name ?? "", area_id: area || null, area_name: areas.find((a) => a.id === area)?.name ?? null });
      closeNow();
    }} />
  </View>;
}

// ── «تنبيهات التوفّر» in her account ─────────────────────────────────────────────────────────────────────────────
export function WatchesSheet({ catalog, close, openProduct }: { catalog: Catalog; close: () => void; openProduct?: (product: Product) => void }) {
  return <Sheet title="تنبيهات التوفّر" onClose={close} expanded><WatchesBody catalog={catalog} openProduct={openProduct} /></Sheet>;
}

function WatchesBody({ catalog, openProduct }: { catalog: Catalog; openProduct?: (product: Product) => void }) {
  const color = usePalette();
  const closeNow = useSheetClose();
  const [list, setList] = useState<AvailabilityWatch[] | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<AvailabilityWatch | null>(null);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    let live = true;
    availabilityService.watches().then((rows) => { if (live) { setList(rows); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);
  const index = productIndex(catalog);
  async function cancel(w: AvailabilityWatch) {
    setBusy(w.id);
    try { await availabilityService.unwatch(w.id); setList((rows) => rows?.filter((r) => r.id !== w.id)); }
    catch { setFailed(true); }
    finally { setBusy(""); }
  }
  if (failed && list === undefined) return <Banner tone="warning" message="تعذّر تحميل تنبيهاتك الآن." action={{ title: "إعادة المحاولة", onPress: () => setAttempt((n) => n + 1) }} />;
  if (list === undefined) return <View style={{ gap: space.sm }}><Skeleton height={88} /><Skeleton height={88} /></View>;
  if (list === null) return <Banner tone="info" message="تنبيهات التوفّر غير متاحة بعد على النظام." />;
  if (!list.length) return (
    <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.lg }} testID="watches-empty">
      <Bell size={40} color={color.brand} strokeWidth={1.6} />
      <Txt kind="heading">لا تنبيهات بعد</Txt>
      <Txt tone="soft" style={{ textAlign: "center" }}>اضغطي «نبّهيني عند التوفّر» على أي منتج غير متاح، ونخبرك فور توفّره.</Txt>
    </View>
  );
  return (
    <View style={{ gap: space.sm }} testID="watches-list">
      {failed && <Banner tone="warning" message="تعذّر إكمال العملية. أعيدي المحاولة." />}
      {list.map((w, i) => {
        const product = index.get(w.product_id);
        const answer = inquiryWords(w.inquiry);
        return (
          <Animated.View key={w.id} entering={enter(i)} exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)} layout={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}>
            <Card style={{ gap: space.sm }}>
              <View style={[rtlRow, { gap: space.sm }]}>
                {w.notified_at ? <PackageCheck size={20} color={color.success} /> : <Bell size={20} color={color.brand} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{w.product_name}</Txt>
                  <Txt kind="caption" tone="soft">{w.province_name}{w.area_name ? ` · ${w.area_name}` : ""} · {w.qty} قطعة</Txt>
                </View>
                {w.notified_at && <MeaningBadge label="توفّر المنتج" meaning="done" />}
              </View>
              {answer && <MeaningBadge label={answer.text} meaning={answer.tone} icon />}
              <View style={[rtlRow, { gap: space.xs, flexWrap: "wrap" }]}>
                {product && openProduct && <Button title="فتح المنتج" small variant="secondary" onPress={() => { openProduct(product); closeNow(); }} />}
                {!w.notified_at && <Button title="تعديل الوجهة" small variant="ghost" icon={MapPin} onPress={() => setEditing(w)} />}
                {!w.notified_at && <Button title="إلغاء التنبيه" small variant="ghost" icon={X} loading={busy === w.id} onPress={() => void cancel(w)} />}
              </View>
            </Card>
          </Animated.View>
        );
      })}
      {editing && <NotifySheet product={index.get(editing.product_id)} catalog={catalog}
        province={editing.province_id} area={editing.area_id ?? ""} qty={editing.qty} replaceWatch={editing.id}
        close={() => setEditing(null)} onSaved={() => setAttempt((n) => n + 1)} />}
    </View>
  );
}
