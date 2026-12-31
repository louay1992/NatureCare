// «من الكيس»: he holds a bag and asks whose it is. The numbers of what he carries stand ready under his thumb; with many of them, or when he
// looks for another day's, he types how it begins. The order he meant comes up on a green leaf, one press from «أنا عند الزبون».
import React, { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import * as Haptics from "expo-haptics";
import { BagLeaf, L, LeafButton, LeafCard, LeafIcon, Name, NumberPad, OrderRow, PaleFlower, airUnder, useDew, useLeaf, useLetters, type GroundTone } from "@naturecare/ui";
import type { Order } from "../domain/types";
import { statuses } from "../domain/model";
import { bagWord, found, inHand, meant, nameParts, placeOf, takes, type Signals } from "../domain/pocket";
import { Sheet } from "./Sheet";

export function Pocket({ orders, current, signals, area, money, haptics, sale, onCustomer, onOrder, onReceipt, onSale, onSections, onClose }: {
  orders: Order[]; /** The order he is on his way to. */ current?: string; signals: (order: Order) => Signals; area: (order: Order) => string | null | undefined; money: (n: number) => string;
  haptics?: boolean; /** The private sale is a step from here when he wants it. */ sale?: { count: number } | null;
  onCustomer: (order: Order) => void; onOrder: (order: Order) => void; onReceipt: (order: Order) => void; onSale: () => void; onSections: () => void; onClose: () => void;
}) {
  const c = useLeaf(), { width, height } = useWindowDimensions(), low = height <= 700;
  const mine = useMemo(() => inHand(orders), [orders]);
  const forced = !mine.length || mine.length > 12;
  const [typing, setTyping] = useState(false), [typed, setTyped] = useState(""), pad = forced || typing;
  const hits = useMemo(() => (pad ? found(orders, typed) : []), [pad, orders, typed]), one = pad ? meant(hits, typed) : undefined;
  const names = useMemo(() => orders.map((order) => order.customer_name), [orders]);
  const rest = hits.filter((order) => order !== one && !mine.includes(order)).slice(0, 3);
  const words = mine.map((order) => bagWord(order, signals(order))), anyWord = words.some((it) => it.word);
  const said = one ? `الكيس ${one.order_no}، ${one.customer_name}` : typed && !hits.length ? `لا طلب معك يبدأ بالرقم ${typed}` : "";
  useEffect(() => { if (said) AccessibilityInfo.announceForAccessibility(said); }, [said]);
  const tap = () => { if (haptics && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {}); };
  const key = (digit: string) => { tap(); setTyped((was) => (was + digit).replace(/^0+/, "").slice(0, 6)); };
  const columns = width <= 345 ? 3 : Math.max(3, Math.floor((Math.min(width, 560) - 36 + 10) / 128));
  const bag = (order: Order, i: number, wide?: number) => {
    const { word, tone } = words[i];
    return <BagLeaf key={order.id} testID={"bag-" + order.order_no} no={order.order_no} word={word} room={anyWord && !wide} tone={order.id === current && !tone ? "now" : tone} wide={wide} low={low} faded={!!typed && !String(order.order_no).startsWith(typed)}
      label={`الكيس ${order.order_no}، ${order.customer_name}، ${tone === "stop" ? "متوقف، لا تسلّمه" : (word ? word + "، " : "") + placeOf(order, area(order))}`} onPress={() => { tap(); onCustomer(order); }} />;
  };
  const rows: Order[][] = [];
  if (!pad) for (let i = 0; i < mine.length; i += columns) rows.push(mine.slice(i, i + columns));
  return (
    <Sheet testID="pocket" title="أي كيس في يدك؟" detail={mine.length ? "المس رقمه، ويظهر لك الزبون والمبلغ" : "اكتب الرقم المكتوب على الكيس"} onClose={onClose}>
      <View style={{ gap: 14 }}>
        {!pad && <View style={{ gap: 10 }}>{rows.map((row, r) => (
          <View key={row[0].id} style={{ flexDirection: "row-reverse", gap: 10 }}>
            {row.map((order, i) => bag(order, r * columns + i))}
            {Array.from({ length: columns - row.length }, (_, i) => <View key={"empty" + i} style={{ flex: 1 }} />)}
          </View>
        ))}</View>}
        {pad && !one && mine.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -18, flexGrow: 0 }} contentContainerStyle={{ flexDirection: "row-reverse", gap: 10, paddingHorizontal: 18 }}>
            {mine.map((order, i) => bag(order, i, 84))}
          </ScrollView>
        )}
        {one && <Found order={one} parts={nameParts(one.customer_name, names)} place={placeOf(one, area(one))} money={money} known={signals(one)} onCustomer={() => onCustomer(one)} onOrder={() => onOrder(one)} onReceipt={() => onReceipt(one)} />}
        {!one && rest.map((order) => {
          const label = statuses[order.status].label;
          return <OrderRow key={order.id} no={order.order_no} name={nameParts(order.customer_name, names)} place={[label, area(order)].filter(Boolean).join("، ")} done={order.status === "delivered"} tone={order.status === "delivered" ? "done" : ""}
            amount={order.status === "delivered" || takes(order, money).startsWith("تحصّل") ? money(Number(order.total)).replace(/\s*ل\.س$/, "") : undefined} label={`الطلب ${order.order_no}، ${order.customer_name}، ${label}`} onPress={() => onOrder(order)} />;
        })}
        {pad && !!typed && !hits.length && (
          <View style={{ alignItems: "center", gap: 2 }}><PaleFlower icon="bag" size={96} /><L center color={c.muted}>{`لا طلب معك يبدأ بالرقم ${typed}`}</L></View>
        )}
        {pad && (
          <View style={{ gap: 10 }}>
            {!one && <L testID="bag-typed" accessibilityLiveRegion="polite" accessibilityLabel={typed ? "الرقم " + typed : "اكتب الرقم"} center weight={typed ? 800 : 400} size={typed ? 34 : 16} color={typed ? c.text : c.muted} style={{ minHeight: 44, lineHeight: 44, writingDirection: typed ? "ltr" : "rtl" }}>{typed || "اكتب الرقم"}</L>}
            <NumberPad low={low} onKey={key} onDelete={() => { tap(); setTyped((was) => was.slice(0, -1)); }} onClear={() => { tap(); setTyped(""); }} />
          </View>
        )}
        <View style={{ flexDirection: "row-reverse", gap: 4, paddingTop: 2 }}>
          {!forced && <Foot icon="grid" label={typing ? "الأرقام" : "اكتب الرقم"} testID="bag-type" onPress={() => { setTyping(!typing); setTyped(""); }} />}
          {!!sale && <Foot icon="cart" label={sale.count ? `بيع خاص، ${sale.count}` : "بيع خاص"} testID="bag-sale" onPress={onSale} />}
          <Foot icon="more" label="كل الأقسام" testID="bag-sections" onPress={onSections} />
        </View>
      </View>
    </Sheet>
  );
}

function Foot({ icon, label, onPress, testID }: { icon: string; label: string; onPress: () => void; testID: string }) {
  const c = useLeaf();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, minHeight: 58, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 20, borderBottomLeftRadius: 7, backgroundColor: pressed ? c.tint : "transparent" })}>
      <LeafIcon name={icon} size={24} /><L selectable={false} size={14} color={c.muted} center>{label}</L>
    </Pressable>
  );
}

/** The order he meant, on the leaf. */
function Found({ order, parts, place, money, known, onCustomer, onOrder, onReceipt }: { order: Order; parts: ReturnType<typeof nameParts>; place: string; money: (n: number) => string; known: Signals; onCustomer: () => void; onOrder: () => void; onReceipt: () => void }) {
  const { tone, word } = bagWord(order, known), out = order.status === "in_delivery", done = order.status === "delivered", { width } = useWindowDimensions(), letters = useLetters();
  const ground: GroundTone = tone === "stop" ? "stop" : tone === "wait" ? "wait" : done ? "done" : tone === "free" ? "free" : "";
  const no = String(order.order_no), size = (no.length > 4 ? 38 : no.length > 3 ? 46 : 66) * Math.min(1, width / 360);
  return (
    <LeafCard testID="bag-found" tone={ground}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14 }}>
        <L weight={800} size={size / Math.max(1, letters / 1.2)} color="#FFFFFF" maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ writingDirection: "ltr", lineHeight: undefined, flexShrink: 0, fontVariant: ["tabular-nums"] }}>{no}</L>
        <Words parts={parts} place={place} line={!out ? statuses[order.status].label : known.stopped ? "متوقف، لا تسلّمه" : known.held ? "الكيس ناقص، أكمله أولاً" : word === "غير مؤكد" ? "نتيجة التسليم غير مؤكدة" : takes(order, money)} />
      </View>
      <LeafButton kind="ivory" label={out ? "أنا عند الزبون" : done ? "افتح الإيصال" : "افتح الطلب"} onPress={out ? onCustomer : done ? onReceipt : onOrder} testID="bag-open" />
    </LeafCard>
  );
}
function Words({ parts, place, line }: { parts: ReturnType<typeof nameParts>; place: string; line: string }) {
  const { soft } = useDew();
  return <View style={{ flex: 1, minWidth: 0 }}><Name parts={parts} size={20} weight={800} color="#FFFFFF" /><View style={{ marginTop: airUnder(parts, 20) }}>{!!place && <L color="#FFFFFF">{place}</L>}<L color={soft}>{line}</L></View></View>;
}
