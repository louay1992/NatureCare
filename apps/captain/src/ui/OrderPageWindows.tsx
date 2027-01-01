// The small windows over an order's page: the picture of a product, what happened to the order until now, and the amount the customer gave.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { ViewportImage } from "@naturecare/ui/src/ImageWindow";
import { Facts, L, LeafButton, LeafIcon, NumberPad, Note, SkeletonBlock, leaf, sizeWithin, useLeaf, useLetters, widthOf, useRoom } from "@naturecare/ui";
import { countAr, PIECES } from "../domain/arabic";
import { fulfillmentNote, statuses } from "../domain/model";
import { isFreeItem } from "../domain/offers";
import { historyWord } from "../domain/order-page";
import { sachetLine } from "../domain/packs";
import { HIDDEN, take, timeOf } from "../domain/stand";
import { cashAnswer } from "../domain/stop";
import type { OrderEvent } from "../domain/types";
import { Sheet } from "./Sheet";
import { useStop } from "./stop";
import { useTick } from "./tick";

type Way = { closeRef: React.MutableRefObject<(() => void) | null>; onClose: () => void };
const plain = (n: number) => n.toLocaleString("en-US");

/** A product of the order, large enough to tell two bottles apart. */
export function PictureSheet({ at, onAt, closeRef, onClose }: Way & { at: number; onAt: (at: number) => void }) {
  const { order: o, picture, stock, hide, money } = useStop(), c = useLeaf(), { height } = useRoom(), item = o.order_items[at], [failed, setFailed] = useState<string[]>([]), many = o.order_items.length > 1;
  if (!item) return null;
  const photo = picture(item), here = stock(item), sachet = sachetLine(item.products), image = photo && !photo.mismatch && !failed.includes(photo.uri) ? photo : null, step = (by: number) => onAt((at + by + o.order_items.length) % o.order_items.length);
  return (
    <Sheet testID="product-window" title={item.products.name} detail={`${o.customer_name}، الطلب ${o.order_no}`} closeRef={closeRef} onClose={onClose}
      footer={many ? <View style={{ flexDirection: "row-reverse", gap: 10 }}><LeafButton kind="second" size="medium" label="السابق" onPress={() => step(-1)} style={{ flex: 1 }} /><LeafButton kind="second" size="medium" label="التالي" onPress={() => step(1)} style={{ flex: 1 }} /></View> : undefined}>
      <View style={[{ height: Math.min(320, height * 0.38), alignItems: "center", justifyContent: "center", backgroundColor: c.tint, overflow: "hidden" }, leaf("hold")]}>
        {image ? <ViewportImage source={image} resizeMode="contain" accessibilityLabel={item.products.name} onError={() => setFailed((all) => [...all, image.uri])} style={{ width: "100%", height: "100%" }} />
          : <View style={{ alignItems: "center", gap: 8 }}><LeafIcon name="box" size={48} color={c.primary} /><L color={c.muted}>{photo?.mismatch ? "الصورة قيد المراجعة" : "لا صورة لهذا المنتج"}</L></View>}
      </View>
      <Facts items={[{ label: "الكمية في هذا الطلب", value: countAr(Number(item.qty), PIECES), words: true }, { label: "سعر القطعة", value: isFreeItem(item) ? "هدية" : hide ? HIDDEN : money(Number(item.unit_price)) }, here !== undefined && { label: "في مستودعك", value: here ? countAr(here, PIECES) : "لا شيء", words: true, color: here ? undefined : c.warn }, !!sachet && { label: "العبوة", value: sachet, words: true }]} />
    </Sheet>
  );
}

/** «سجل الطلب»: every step of it, the newest first. */
export function HistorySheet({ closeRef, onClose }: Way) {
  const { order: o, now, readonly, history } = useStop(), c = useLeaf(), [events, setEvents] = useState<OrderEvent[] | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [shown, setShown] = useState(40), note = fulfillmentNote(o)?.trim();
  useEffect(() => {
    if (readonly) return;
    let live = true;
    history(o.id).then((list) => { if (live) { setEvents([...(list ?? [])].reverse()); setError(""); } }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [o.id, o.status, readonly, turn, history]);
  const line = (e: OrderEvent, i: number, last: boolean) => (
    <View key={e.id ?? `${e.created_at}-${i}`} accessible accessibilityLabel={[historyWord(e.status), e.note, timeOf(e.created_at, now)].filter(Boolean).join("، ")} style={{ flexDirection: "row-reverse", gap: 14 }}>
      <View style={{ alignItems: "center", width: 40 }}>
        <View style={[{ width: 40, height: 38, alignItems: "center", justifyContent: "center", backgroundColor: i ? c.wash : c.tint }, leaf("tile")]}><LeafIcon name={statuses[e.status]?.icon ?? "refresh"} size={20} color={i ? c.muted : c.primary} /></View>
        {!last && <View style={{ width: 3, flex: 1, minHeight: 10, marginVertical: 4, borderRadius: 2, backgroundColor: c.wash }} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 4 : 18, paddingTop: 3 }}>
        <L weight={i ? 600 : 700}>{historyWord(e.status)}</L>
        {!!e.note && <L>{e.note}</L>}
        <L size={13} color={c.muted}>{timeOf(e.created_at, now)}</L>
      </View>
    </View>
  );
  return (
    <Sheet testID="history-window" title="سجل الطلب" detail={`${o.customer_name}، الطلب ${o.order_no}`} closeRef={closeRef} onClose={onClose}>
      {!!note && <Note icon="note" title="ملاحظة على الطلب">{note}</Note>}
      {readonly ? <Note icon="unavailable" tone="warn" title="سجل الطلب غير متاح دون اتصال" /> : error ? <Note icon="info" tone="bad" alert title="تعذّر فتح السجل" action={<LeafButton kind="second" size="small" icon="refresh" label="أعد المحاولة" onPress={() => { setError(""); setTurn((n) => n + 1); }} />}>{error}</Note>
        : !events ? <View accessibilityLabel="يُفتح السجل" style={{ gap: 18 }}>{[0, 1, 2].map((i) => <View key={i} style={{ flexDirection: "row-reverse", gap: 14 }}><SkeletonBlock width={40} height={38} /><View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}><SkeletonBlock width="46%" height={16} /><SkeletonBlock width="30%" height={12} /></View></View>)}</View>
          : !events.length ? <L color={c.muted}>لا حركة مسجّلة على هذا الطلب بعد.</L> : <View>{events.slice(0, shown).map((e, i, list) => line(e, i, i === list.length - 1))}</View>}
      {!!events && events.length > shown && <LeafButton kind="second" size="medium" label="اعرض الأقدم" onPress={() => setShown((n) => n + 40)} />}
    </Sheet>
  );
}

/** «كم أعطاك الزبون؟» in his own figures; what is missing or goes back is said as he types. */
export function CashPad({ closeRef, onClose }: Way) {
  const { order: o, known, hand, onHand, money } = useStop(), c = useLeaf(), tick = useTick(), { width, height } = useRoom(), letters = useLetters(), due = take(o, known.reply).due, [typed, setTyped] = useState(hand.took ? String(hand.took) : "");
  const cash = cashAnswer(due, { took: Number(typed), odd: Number(typed) }), add = (digits: string) => { tick(); setTyped((was) => (was + digits).replace(/^0+/, "").slice(0, 9)); };
  const keep = () => { tick("success"); onHand({ took: cash.typed ? cash.got : undefined, odd: undefined }); onClose(); };
  return (
    <Sheet testID="cash-window" title="كم أعطاك الزبون؟" detail={`المطلوب ${money(due)}`} closeRef={closeRef} onClose={onClose} footer={<LeafButton icon="check" label={cash.typed ? "احفظ المبلغ" : "امسح المبلغ"} disabled={!cash.typed && !hand.took} onPress={keep} testID="cash-save" />}>
      {/* On a phone that lies on its side the figure and what it means stand on one line, so the keys stay whole. */}
      <View accessibilityLiveRegion="polite" style={{ alignItems: "center", justifyContent: "center", ...(height < 480 ? { flexDirection: "row-reverse", gap: 14, minHeight: 44 } : { minHeight: 88 }) }}>
        <L testID="cash-typed" center weight={typed ? 800 : 400} color={typed ? c.text : c.muted} size={typed ? sizeWithin(widthOf(plain(Number(typed))), width - 60, height < 480 ? 30 : 40, letters) : 17} style={{ lineHeight: undefined }}>{typed ? plain(Number(typed)) : "اكتب المبلغ"}</L>
        <L center weight={600} color={cash.miss ? c.red : cash.typed ? c.green : c.muted} testID="cash-says">{!cash.typed ? " " : cash.miss ? `ناقص ${money(cash.miss)}` : cash.back ? `أعد للزبون ${money(cash.back)}` : "المبلغ مطابق"}</L>
      </View>
      <NumberPad low={height < 700} onKey={add} onDelete={() => { tick(); setTyped((was) => was.slice(0, -1)); }} onClear={() => setTyped("")} extra={{ text: "000", label: "ثلاثة أصفار", onPress: () => add("000") }} />
    </Sheet>
  );
}
