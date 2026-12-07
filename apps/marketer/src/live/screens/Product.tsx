import {PointCampaign} from "../storefront/PointCampaign";
import React, { useRef, useState } from "react";
import { Heart } from "lucide-react-native";
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { KeyboardRoom } from "@naturecare/ui";
import { Banner, Button, Row, Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { formatMoney, formatAmount } from "../../design/format";
import type { Item, Product } from "../model";
import { Photo, Stepper, coverOf } from "../parts";
import { IconButton, Sheet, rtlRow } from "../storefront/controls";
import { ProductShare } from "./ProductShare";
import { Gallery } from "../storefront/Gallery";
import { ProfitInput } from "../storefront/ProfitInput";
import { customerPriceRange, purchasePreview, type PriceDisplay } from "../storefront/pricing";

export type CartOrigin = { x: number; y: number; size: number; uri?: string };
export type ProductViewMemory = { expanded: boolean; offset: number };

function usePurchase(product: Product, current: Item | undefined, remembered: number | undefined, save: (item: Item, origin?: CartOrigin) => void) {
  const [qty, setQty] = useState(current?.qty ?? 1);
  const [entered, setProfit] = useState<string>();
  const profit = entered ?? String(current?.profit ?? (remembered != null && remembered <= product.max_profit ? remembered : 0));
  const submitted = useRef(false);
  const source = useRef<React.ComponentRef<typeof View>>(null);
  const [submitError, setSubmitError] = useState("");
  const [saved, setSaved] = useState("");
  const preview = purchasePreview(product, qty, profit);
  function submit() {
    if (!preview.line || submitted.current) return;
    submitted.current = true;
    const item = preview.line;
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
    qty, profit, preview, submitError, submit, source, saved,
    setQty: (value: number) => { submitted.current = false; setQty(value); setSubmitError(""); setSaved(""); },
    setProfit: (value: string) => { submitted.current = false; setProfit(value); setSubmitError(""); setSaved(""); },
  };
}

type Purchase = Omit<ReturnType<typeof usePurchase>, "source">;
type SalesProps = {
  product: Product;
  current?: Item;
  save: (item: Item, origin?: CartOrigin) => void;
  hideAmounts: boolean;
  priceDisplay: PriceDisplay;
  remembered?: number;
  remember: (amount: number | null) => Promise<void>;
};

function ProfitPreference({ purchase, remembered, remember, max }: {
  purchase: Purchase;
  remembered?: number;
  remember: (amount: number | null) => Promise<void>;
  max: number;
}) {
  const styles = useStyles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amount = purchase.preview.line?.profit;
  const refreshRequired = remembered != null && remembered > max;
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
      <Txt kind="caption" tone={refreshRequired ? "warning" : remembered == null ? "soft" : "success"}>
        {refreshRequired ? "الربح المحفوظ يحتاج مراجعة بعد تغيير سقف المنتج." : remembered == null ? "الربح غير محدد للطلبات القادمة." : "ربح هذا المنتج محفوظ للطلبات القادمة."}
      </Txt>
      {amount != null && amount !== remembered && (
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
  const max = product.max_order_qty ?? 10000;
  const { line, unit, problem } = purchase.preview;
  const quantityInvalid = purchase.qty > max;
  return (
    <>
      <View style={styles.quantity}>
        <View style={styles.flex}>
          <Txt kind="heading">الكمية</Txt>
          {product.max_order_qty != null && <Txt kind="caption" tone="soft">حتى {max} لكل طلب</Txt>}
          {quantityInvalid && <Txt kind="caption" tone="danger">خفّضي الكمية إلى الحد الحالي للطلب.</Txt>}
        </View>
        <Stepper label="الكمية" value={purchase.qty} min={1} max={max} onChange={purchase.setQty} />
      </View>
      <ProfitInput product={product} value={purchase.profit} onChange={purchase.setProfit}
        amount={line?.profit} problem={quantityInvalid ? "" : problem} remembered={remembered} hideAmounts={hideAmounts} />
      <View style={styles.estimate}>
        <Row label="سعر الزبون للقطعة" value={unit == null ? "—" : formatMoney(unit)} />
        <Row label="ربحك الكلي (تقدير)" value={!line ? "—" : hideAmounts ? "••••" : formatMoney(line.profit * line.qty)}
          tone="success" strong />
      </View>
      <ProfitPreference purchase={purchase} remembered={remembered} remember={remember} max={product.max_profit} />
    </>
  );
}

export function QuickProduct({ product, current, save, hideAmounts, priceDisplay, remembered, remember, close, openCart, closeRef }: SalesProps & { close: () => void; openCart: () => void;
  /** Receives the sheet's animated close: the catalogue's entry closes it after a save, then flies the card to the cart. */
  closeRef?: React.MutableRefObject<(() => void) | null> }) {
  const styles = useStyles();
  const { source, ...purchase } = usePurchase(product, current, remembered, save);
  return (
    <Sheet title={current ? "تعديل المنتج في السلة" : "إضافة سريعة"} onClose={close} closeRef={closeRef} footer={<>
      <Row label="إجمالي الزبون" value={purchase.preview.total == null ? "—" : formatMoney(purchase.preview.total)} strong />
      <Button title={purchase.saved || (current ? "تحديث السلة" : "أضيفي إلى السلة")} completed={!!purchase.saved} disabled={!purchase.preview.line} onPress={purchase.submit} />
      {!!purchase.saved && <Button title="عرض السلة" variant="secondary" onPress={openCart} />}
    </>}>
      <View style={styles.quickTitle}>
        <View ref={source} collapsable={false} style={styles.quickImage}><Photo uri={coverOf(product)} label={product.name} height={64} /></View>
        <View style={styles.flex}>
          <Txt kind="heading" numberOfLines={2}>{product.name}</Txt>
          <Txt kind="small" tone="brand">{priceDisplay === "customer" && !hideAmounts
            ? `سعر الزبون ${customerPriceRange(product)}`
            : `سعر القطعة ${formatMoney(product.price)}`}</Txt>
        </View>
      </View>
      <Terms product={product} purchase={purchase} hideAmounts={hideAmounts} remembered={remembered} remember={remember} />
      {!!purchase.submitError && <Banner tone="danger" message={purchase.submitError} />}
    </Sheet>
  );
}

export function ProductScreen({ product, current, save, hideAmounts, priceDisplay, remembered, remember, category, favorite, toggleFavorite, related, sameCategory, open, memory, rememberView, openCart }: SalesProps & {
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
  const { source, ...purchase } = usePurchase(product, current, remembered, save);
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
  const stackedAction = width <= 360 || fontScale > 1.25;

  return (
    // The web: typing the profit, the action bar («أضيفي إلى السلة») rides on the on-screen keyboard (KeyboardRoom).
    <KeyboardRoom reveal style={styles.page}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
        scrollEventThrottle={100} onScroll={(event) => {
          if (!restored.current) return;
          lastView.current = { ...lastView.current, offset: event.nativeEvent.contentOffset.y };
          rememberView?.(lastView.current);
        }} onContentSizeChange={(_, height) => {
          if (!restored.current && height >= lastView.current.offset) {
            restored.current = true;
            scroll.current?.scrollTo({ y: lastView.current.offset, animated: false });
          }
        }}>
        <Gallery product={product} height={height} originRef={source} />
        <View style={styles.productTitle}>
          <View style={styles.flex}>
            {!!category && <Txt kind="small" tone="brand">{category}</Txt>}
            <Txt kind="title" accessibilityRole="header">{product.name}</Txt><PointCampaign product={product}/>
            {!!product.summary && <Txt kind="small" tone="soft">{product.summary}</Txt>}
            {!!product.tags?.length && <Txt kind="caption" tone="faint">{product.tags.join(" · ")}</Txt>}
          </View>
          <IconButton icon={Heart} label={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"} selected={favorite} filled={favorite} onPress={toggleFavorite}
            brand={{ name: "heart", size: 20, color: favorite ? color.brand : color.ink, on: favorite, item: product.id }} />
        </View>
        <View style={styles.priceBar}>
          <View style={styles.flex}>
            <Txt kind="caption" tone="soft">{showRange ? "سعر الزبون للقطعة" : "سعر القطعة قبل ربحك"}</Txt>
            <Txt kind="title" tone="brand">{showRange ? customerPriceRange(product)
              : <>{formatAmount(product.price)}<Txt kind="small" tone="brand"> ل.س</Txt></>}</Txt>
          </View>
          {!showRange && !hideAmounts && <View style={styles.profitChip}>
            <Txt kind="caption" tone="success">+ ربحك حتى</Txt>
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
              }} style={styles.more}>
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
              <Pressable key={item.id} accessibilityRole="button" onPress={() => open(item)} style={styles.quickTitle}>
                <View style={styles.quickImage}><Photo uri={coverOf(item)} label={item.name} height={64} /></View>
                <View style={styles.flex}>
                  <Txt kind="small" style={styles.bold} numberOfLines={2}>{item.name}</Txt>
                  <Txt kind="caption" tone="brand">{formatMoney(item.price)}</Txt>
                </View>
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
      {sharing && <ProductShare product={product} profit={purchase.profit} remembered={remembered} close={() => setSharing(false)} />}
      {!!purchase.submitError && <Txt accessibilityRole="alert" accessibilityLiveRegion="polite" tone="danger" kind="small" style={styles.error}>{purchase.submitError}</Txt>}
      <View style={[styles.action, stackedAction && styles.stackedAction]}>
        <View style={!stackedAction && styles.actionTotal}>
          <Txt kind="caption" tone="soft">إجمالي الزبون</Txt>
          <Txt kind="heading" tone="brand">{total == null ? "—" : formatMoney(total)}</Txt>
        </View>
        <View style={!stackedAction && styles.actionButton}>
          <Button title={purchase.saved || (current ? "تحديث السلة" : "أضيفي إلى السلة")} completed={!!purchase.saved} disabled={!purchase.preview.line} onPress={purchase.submit} />
          {!!purchase.saved && <Button title="عرض السلة" variant="secondary" onPress={openCart} />}
        </View>
      </View>
    </KeyboardRoom>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" },
  preference: { gap: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  productTitle: { ...rtlRow, gap: space.sm },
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
  quickImage: { width: 64 },
  error: { paddingHorizontal: space.lg, paddingVertical: space.xs, backgroundColor: color.dangerSoft },
  action: { ...rtlRow, padding: space.md, paddingHorizontal: space.lg, gap: space.md, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  stackedAction: { flexDirection: "column", alignItems: "stretch", gap: space.xs },
  actionTotal: { flex: 1 },
  actionButton: { flex: 1.15 },
}));
