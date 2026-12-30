// «تعديل الإجمالي»: he asks the administration for another total, or, where he is allowed to, changes the prices of the pieces himself.
import React, { useContext, useState } from "react";
import { View } from "react-native";
import { Bill, BillTotal, Field, L, Note, Segments, useLeaf } from "@naturecare/ui";
import { amount, money } from "../domain/model";
import { isFreeItem } from "../domain/offers";
import { askedPrice, priceNeeds } from "../domain/order-windows";
import { HIDDEN } from "../domain/stand";
import type { Order } from "../domain/types";
import { UiContext } from "./primitives";
import { Sheet } from "./Sheet";
import { Foot, ReadOnly, SaveButton, useSave, useSpots, who } from "./WindowParts";

type Mode = "request" | "direct";
export function PriceSheet({ order, mode: first, canDirect, onSave, readonly, currency, onClose }: {
  order: Order; mode: Mode; /** He may change prices himself: both ways stand in one window. */ canDirect?: boolean; readonly: boolean; currency: string; onClose: () => void;
  onSave: (mode: Mode, payload: { total: string; reason: string; prices: { item_id: string; unit_price: number }[] }) => Promise<void>;
}) {
  const c = useLeaf(), save = useSave(), spots = useSpots(), { prefs } = useContext(UiContext), hidden = prefs.hideBalance, [mode, setMode] = useState<Mode>(first), marketer = order.order_source === "marketer_app", direct = mode === "direct";
  const [total, setTotal] = useState(""), [reason, setReason] = useState(""), [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(order.order_items.map((i) => [i.id, String(i.unit_price)]))), [missed, setMissed] = useState("");
  const say = (n: unknown) => (hidden ? HIDDEN : money(n, "")), full = (n: number) => money(n, currency);
  const changed = order.order_items.filter((i) => String(i.unit_price) !== prices[i.id]).map((i) => ({ item_id: i.id, unit_price: amount(prices[i.id]) ?? NaN }));
  const sum = order.order_items.reduce((n, i) => n + (amount(prices[i.id]) || 0) * i.qty, 0), waived = Number(order.delivery_discount ?? 0);
  const need = priceNeeds({ mode, total, now: Number(order.total), marketer, reason, changed: changed.length, bad: changed.some((i) => Number.isNaN(i.unit_price)) });
  const edit = (work: () => void) => { save.clear(); setMissed(""); work(); };
  return (
    <Sheet title={marketer ? "تخفيض الإجمالي" : "تعديل الإجمالي"} detail={who(order)} onClose={onClose} closeDisabled={!!save.run} scrollRef={spots.scroll} footer={
      <Foot error={save.error}>
        <SaveButton save={save} id="send" testID="price-send" icon="tag" label={direct ? "احفظ السعر الجديد" : "أرسل الطلب إلى الإدارة"} soft={!!need} disabled={readonly} doneLabel={direct ? "حُفظ السعر" : "أُرسل إلى الإدارة"}
          onMissing={() => { if (need) { setMissed(need.at); spots.lead(need.at, need.say); } }} act={() => onSave(mode, { total, reason, prices: changed })} />
      </Foot>
    }>
      {readonly && <ReadOnly>بلا اتصال: تعديل السعر ينتظر عودته.</ReadOnly>}
      {canDirect && !marketer && <Segments role="radio" label="كيف تعدّله؟" value={mode} onChange={(key) => edit(() => setMode(key))} items={[{ key: "request" as Mode, label: "اطلب من الإدارة", testID: "price-mode-request" }, { key: "direct" as Mode, label: "عدّل مباشرة", testID: "price-mode-direct" }]} />}
      {marketer && <Note icon="lock" tone="info" title="السعر ثابت من المسوّقة">يمكن طلب تخفيض الإجمالي فقط، بعد أن اعترض الزبون على المبلغ.</Note>}
      <Bill facts={[{ label: "منتجات", value: say(order.items_total) }, { label: "توصيل", value: say(Number(order.delivery_fee) - waived) }]} foot={<BillTotal label="الإجمالي الآن" value={hidden ? HIDDEN : full(Number(order.total))} size={19} />} />
      <View onLayout={spots.spot(direct ? "prices" : "total")} style={{ gap: 12 }}>
        {direct ? <>
          {order.order_items.map((i) => isFreeItem(i)
            // A free piece stays at zero: its price is not the captain's to change.
            ? <View key={i.id} testID={"price-free-" + i.id}><L weight={700}>{`${i.products.name} ×${i.qty}`}</L><L size={14} color={c.muted}>هدية من عرض المنتج، لا يُعدَّل سعرها.</L></View>
            : <Field key={i.id} label={`${i.products.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`} name={"سعر " + i.products.name} figures value={prices[i.id]} keyboardType="decimal-pad" unit="للقطعة" error={amount(prices[i.id]) === null ? "اكتب السعر بالأرقام" : undefined}
              onChangeText={(v) => edit(() => setPrices({ ...prices, [i.id]: v }))} />)}
          <L weight={700} accessibilityLiveRegion="polite">{`إجمالي المنتجات بعد التعديل: ${full(sum)}`}</L>
          {missed === "prices" && !!need && <L color={c.red}>{need.say}</L>}
        </> : <Field testID="requested-total" label="الإجمالي المطلوب، شامل التوصيل" name="الإجمالي المطلوب" figures value={total} keyboardType="decimal-pad" onChangeText={(v) => edit(() => setTotal(v))}
          help={hidden ? undefined : askedPrice(amount(total), Number(order.total), full) || undefined} error={missed === "total" && need?.at === "total" ? need.say : undefined} />}
      </View>
      <View onLayout={spots.spot("reason")}><Field testID="price-reason" label="السبب، مطلوب" accessibilityLabel="سبب تعديل السعر" placeholder="مثلاً: عبوة ناقصة" value={reason} onChangeText={(v) => edit(() => setReason(v))} error={missed === "reason" && need?.at === "reason" ? need.say : undefined} /></View>
      {!direct && <Note icon="info">يبقى المطلوب كما هو حتى توافق الإدارة.</Note>}
    </Sheet>
  );
}
