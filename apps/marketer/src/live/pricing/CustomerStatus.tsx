// What the row «أسعار زبائني» and a product's page say about her prices, from the server's own answer. Loaded apart from the
// gallery itself (CustomerPricing keeps its place), because the counting it needs is not part of the first screen.
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import { randomUUID } from "expo-crypto";
import { PricingEntry } from "../collection/SellingModes";
import { Tool } from "../storefront/PricingTool";
import { BookMarked, Sparkles, ChevronLeft, Pin, PinOff, RotateCcw } from "lucide-react-native";
import { Landing, useToast } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { ActionPressable } from "../../design/ActionPressable";
import { useNotify } from "../../design/Feedback";
import { Button, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import type { Catalog } from "../model";
import { rtlRow } from "../storefront/controls";
import type { OpenPricing, Profits } from "./CustomerPricing";
import { priceGroups } from "./priceGroups.ts";
import { openSeller, sellerOf, takeNotice, useProfits, useSeller, type Seller } from "./seller";
import { minutesLeft, ofProducts, productsText, restoredText } from "./words.ts";

/** Undoes the last batch, from the toast or from the row; prices she changed after it stay as she left them. */
export function useUndoPricing(seller: Seller) {
  const toast = useToast(), notify = useNotify();
  return () => {
    const undo = seller.store.get().data?.undo;
    if (!undo) return;
    const op = randomUUID();
    void seller.store.send("undo", () => seller.backend.undo(undo.ticket, op)).then(r => {
      if (!r) return;
      const done = r.status === "ok";
      const notice = takeNotice(seller);
      if (notice) toast.dismiss(notice);
      notify(done);
      toast.show(done ? { meaning: "done", title: "عادت الأسعار السابقة", message: restoredText(r.restored ?? 0, r.kept ?? 0) }
        : { meaning: "attention", title: "انتهت مهلة التراجع", message: "أسعاركِ بقيت كما هي الآن." });
    }).catch((e: unknown) => {
      notify(false);
      toast.show({ meaning: "problem", title: "لم يكتمل التراجع", message: e instanceof Error ? e.message : undefined,
        ...(seller.store.get().unsure && { durationMs: 8000, action: { label: "تحقّقي", onPress: () => { void seller.store.check().catch(() => {}); } } }) });
    });
  };
}

/** Seconds left of the undo: said again each minute, and gone at its end. */
function useUndoLeft(undo: { ticket: string; seconds: number } | null | undefined, at: number) {
  const [passed, setPassed] = useState({ at: 0, seconds: 0 });
  const seconds = undo?.seconds ?? 0, left = seconds - (passed.at === at ? passed.seconds : 0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setPassed({ at, seconds: Math.round((Date.now() - at) / 1000) }), (left % 60 || 60) * 1000);
    return () => clearTimeout(timer);
  }, [left, at]);
  return Math.max(0, left);
}

export function CustomerStatus({ owner, catalog, offline, onOpen, onProfits, supervisor }: { supervisor?: boolean; owner: string; catalog: Catalog; offline: boolean; onOpen: OpenPricing; onProfits: Profits }) {
  const c = usePalette(), seller = sellerOf(owner);
  const view = useSeller(seller), { data, busy } = view;
  useProfits(seller, onProfits);
  useEffect(() => { if (!offline) openSeller(seller); }, [seller, offline]);
  const groups = useMemo(() => data && priceGroups(data, catalog), [data, catalog]);
  const left = useUndoLeft(data?.undo, view.at), undo = useUndoPricing(seller);
  const waiting = groups?.waiting.length ?? 0, high = groups?.high.length ?? 0, pinned = groups?.pinned.length ?? 0;
  const line = !groups ? "" : waiting ? `${productsText(waiting)} بحاجة لتسعير` : high ? `${productsText(high)} بسعر مرتفع` : `${productsText(groups.priced.length)} بسعر محفوظ`;
  return <PricingEntry waiting={waiting}>{afterClose => {
  const open: OpenPricing = (start, origin) => afterClose(() => onOpen(start, origin));
  const show = (e: GestureResponderEvent) => open(waiting || !high ? waiting || !pinned ? "waiting" : "pinned" : "high", { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
  return <View testID="customer-tools" style={{gap:space.sm}}>
    <Tool testID="customer-help" icon={Sparkles} title="ساعدني بالتسعير" label="ساعدني بتسعير منتجات زبائني" tone="solid" onPress={at => open("desk", at)} />
    <Tool testID="customer-templates" icon={BookMarked} title="قوالبي" label="قوالبي، قوالب أسعار زبائني" onPress={at => open("library", at)} />
    {data?.undo && left > 0 ? <Landing key={data.undo.ticket} from="fade" ms={duration.feedback}>
    <View style={styles.line} testID="customer-undo">
      <Txt kind="small" style={styles.grow} numeric>تغيّر سعر {ofProducts(data.undo.count)}. باقي للتراجع {minutesLeft(left)}.</Txt>
      <ActionPressable testID="customer-undo-prices" accessibilityRole="button" accessibilityLabel="عرض أسعاري" onPress={show} style={({ pressed }) => [styles.show, pressed && { opacity: 0.7 }]}>
        <Txt kind="small" tone="brand" style={styles.bold}>أسعاري</Txt>
      </ActionPressable>
      <Button small variant="ghost" title="تراجع" icon={RotateCcw} testID="customer-undo-now" loading={busy === "undo"} disabled={!!busy} onPress={undo} />
    </View>
    </Landing> : groups ? <ActionPressable testID="customer-prices" accessibilityRole="button" accessibilityLabel={`${line}${pinned ? `، ${pinned} مثبّتة` : ""}. عرض أسعاري`}
    onPress={show}
    style={({ pressed }) => [styles.line, pressed && { opacity: 0.7 }]}>
    <Txt kind="small" tone={waiting ? "gold" : high ? "warning" : "soft"} numeric style={styles.grow}>
      {line}{!!pinned && <Txt kind="small" tone="soft">{`  ·  ${pinned} مثبّتة`}</Txt>}
    </Txt>
    <Txt kind="small" tone="brand" style={styles.bold}>أسعاري</Txt>
    <ChevronLeft size={16} color={c.brand} aria-hidden />
    </ActionPressable> : view.error ? <View style={styles.line}>
    <Txt kind="small" tone="soft" style={styles.grow}>تعذّر تحميل حالة أسعاركِ.</Txt>
    <Button small variant="ghost" title="إعادة المحاولة" onPress={() => { void seller.store.read(); }} />
    </View> : <View style={styles.line} />}
    {supervisor && <Txt kind="caption" tone="soft">لزبائنكِ الشخصيين فقط. أسعار المسوّقات من «فريقي».</Txt>}
    <Txt kind="caption" tone="soft">الذهبي حصّتك من السعر، والأخضر سعر الشركة.</Txt>
  </View>;
  }}</PricingEntry>;
}

/** Her saved profit for this piece, read-only: the amount, its pin, and the way to change it. */
export function SavedLine({ owner, sku, max, deal, onOpen, onProfits }: { owner: string; sku: string; max: number; deal: boolean; onOpen: OpenPricing; onProfits: Profits }) {
  const seller = sellerOf(owner), notify = useNotify(), toast = useToast();
  const { data, busy, busyId } = useSeller(seller);
  useProfits(seller, onProfits);
  useEffect(() => { openSeller(seller); }, [seller]);
  if (!data) return <View style={styles.line} />;
  const [amount = null, pinned = false] = data.prefs[sku] ?? [];
  const over = amount !== null && amount > max;
  const status = amount === null ? "لا سعر محفوظ لزبائنكِ بعد." : over ? deal ? "ربحكِ المحفوظ أعلى من سقف العرض، ويبقى محفوظاً للسعر العادي." : "ربحكِ المحفوظ أعلى من الحد الحالي للمنتج."
    : pinned ? "السعر المحفوظ مثبّت، لا تغيّره أي نسب." : "السعر محفوظ لزبائنكِ.";
  const pin = () => {
    void seller.store.send("pin", () => seller.backend.pin([sku], !pinned), sku).then(r => { if (r) notify(true); })
      .catch((e: unknown) => { notify(false); toast.show({ meaning: "problem", title: "لم يتغيّر التثبيت", message: e instanceof Error ? e.message : undefined }); });
  };
  return (
    <View style={styles.line} testID="product-saved-price">
      <Txt kind="caption" tone={over && !deal ? "warning" : amount === null ? "soft" : "success"} style={styles.grow}>{status}</Txt>
      {amount === null || (over && !deal)
        ? <Button small variant="ghost" title="ساعدني بالتسعير" testID="product-pricing" onPress={() => onOpen("desk")} />
        : <Button small variant="ghost" title={pinned ? "فكّ التثبيت" : "تثبيت السعر"} icon={pinned ? PinOff : Pin} testID="product-pin" loading={busyId === sku} disabled={!!busy} onPress={pin} />}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { ...rtlRow, minHeight: touch, gap: space.xs },
  grow: { flex: 1 },
  show: { minHeight: touch, minWidth: touch, paddingHorizontal: space.xs, alignItems: "center", justifyContent: "center" },
  bold: { fontFamily: font.bold },
});
