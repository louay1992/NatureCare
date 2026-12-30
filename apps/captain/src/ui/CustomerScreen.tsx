// The phone turned to the customer: what they ordered and what they pay, in large letters on white paper, and nothing of the captain's own. The
// amount stands only while it is the last word. The moment the order changes, it is veiled and the captain is told why.
import React, { useEffect, useMemo, useState } from "react";
import { Animated, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import makeQr from "qrcode-generator";
import { DayFlower, L, LeafButton, LeafCard, LeafIcon, WordMark, sizeWithin, useLeaf, useLetters, widthOf } from "@naturecare/ui";
import { QrCode } from "@naturecare/ui/src/QrCode";
import { adminPayment, awaitingPayment, cashDue, walletPaid } from "../domain/model";
import { isFreeItem } from "../domain/offers";
import { billOf } from "../domain/order-page";
import { mayShow, whyHidden } from "../domain/stop";
import type { Item } from "../domain/types";
import { ItemPicture } from "./ItemPicture";
import { useStop } from "./stop";
import { useMotion } from "./primitives";
import { useShamAccount } from "./useShamAccount";

const plain = (n: number) => n.toLocaleString("en-US");
function matrixOf(value: string) {
  const qr = makeQr(0, "M");
  qr.addData(value, "Byte"); qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)));
}

export function CustomerScreen({ onClose, closeRef }: { onClose: () => void; closeRef: React.MutableRefObject<(() => void) | null> }) {
  const { order: o, gate, hand, picture } = useStop(), c = useLeaf(), insets = useSafeAreaInsets(), { width } = useWindowDimensions(), letters = useLetters(), [turned, setTurned] = useState(false), motion = useMotion(), [seen] = useState(() => new Animated.Value(motion ? 0 : 1));
  const bill = billOf(o), shown = mayShow(gate, o, hand), done = o.status === "delivered", side = width <= 345 ? 16 : 20;
  useEffect(() => { closeRef.current = onClose; return () => { closeRef.current = null; }; });
  useEffect(() => { if (!motion) return; const run = Animated.timing(seen, { toValue: 1, duration: 200, useNativeDriver: true }); run.start(); return () => run.stop(); }, [motion, seen]);
  const line = (label: string, value: string, tone?: string) => <View key={label} accessible accessibilityLabel={`${label}: ${value}`} style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: 14, paddingVertical: 3 }}><L size={16} color={c.muted}>{label}</L><L size={16} weight={600} color={tone}>{value}</L></View>;
  const item = (i: Item) => {
    const photo = picture(i), free = isFreeItem(i), n = Number(i.qty), each = Number(i.unit_price);
    return (
      <View key={i.id} accessible accessibilityLabel={`${i.products.name}، ${n === 1 ? "قطعة واحدة" : `${n} قطع`}، ${free ? "هدية" : plain(n * each)}`} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14, minHeight: 74, paddingVertical: 6 }}>
        <ItemPicture photo={photo && !photo.mismatch ? photo : null} size={62} />
        <View style={{ flex: 1, minWidth: 0 }}><L size={17} weight={600}>{i.products.name}</L><L color={c.muted}>{n === 1 ? "قطعة واحدة" : `${n} × ${plain(each)}`}</L></View>
        <L size={17} weight={700} color={free ? c.green : c.text}>{free ? "هدية" : plain(n * each)}</L>
      </View>
    );
  };
  return (
    <Animated.View testID="customer-display" accessibilityViewIsModal onAccessibilityEscape={onClose} style={[StyleSheet.absoluteFill, { zIndex: 60, backgroundColor: c.bg, opacity: seen, transform: [{ rotate: turned ? "180deg" : "0deg" }], paddingTop: turned ? insets.bottom + 14 : insets.top + 12, paddingBottom: turned ? insets.top : insets.bottom }]}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: side }}>
        <DayFlower lit={24} size={42} /><WordMark size={27} /><View style={{ flex: 1 }} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: side, paddingTop: 16, paddingBottom: 20 }}>
        {shown ? <>
          <L accessibilityRole="header" size={24} weight={800}>{`طلبك رقم ${o.order_no}`}</L>
          <View style={{ marginTop: 10, gap: 2 }}>{o.order_items.map(item)}</View>
          <View style={{ marginTop: 14, paddingTop: 10, borderTopWidth: 1.5, borderTopColor: c.rule }}>
            {o.order_items.length > 1 && line("المنتجات", plain(bill.goods))}
            {(bill.fee > 0 || bill.door > 0) && line(o.delivery_mode === "door" ? "التوصيل إلى المنزل" : "التوصيل", plain(bill.fee))}
            {bill.off !== 0 && line(bill.off > 0 ? "حسم" : "فرق السعر", `${bill.off > 0 ? "−" : "+"}${plain(Math.abs(bill.off))}`, bill.off > 0 ? c.green : undefined)}
          </View>
        </> : <View testID="customer-veil" accessibilityLiveRegion="assertive" style={{ alignItems: "center", justifyContent: "center", paddingTop: 72, gap: 10 }}>
          <LeafIcon name="hourglass" size={46} color={c.muted} /><L size={26} weight={800} center>لحظة من فضلك</L><L size={18} center>{`نراجع طلبك رقم ${o.order_no} الآن.`}</L>
        </View>}
      </ScrollView>
      <View style={{ paddingHorizontal: side, paddingBottom: 10 }}>
        {shown ? <>
          <Pays letters={letters} room={width - side * 2 - 44} />
          <View style={{ flexDirection: "row-reverse", gap: 10, marginTop: 10 }}>
            <LeafButton kind="second" size="medium" icon="refresh" label={turned ? "أعد الشاشة إليك" : "اقلب الشاشة نحو الزبون"} onPress={() => setTurned((was) => !was)} style={{ flex: 1.7 }} testID="customer-turn" />
            <LeafButton kind="quiet" size="medium" label="إغلاق" onPress={onClose} style={{ flex: 1 }} testID="customer-close" />
          </View>
        </> : <View style={{ transform: [{ rotate: turned ? "180deg" : "0deg" }], gap: 10 }}>
          <L center weight={600}>{done ? "" : whyHidden(gate)}</L><LeafButton label="راجع الطلب" onPress={onClose} testID="customer-review" />
        </View>}
      </View>
    </Animated.View>
  );
}

/** What is asked of the customer, and how it is paid. */
function Pays({ letters, room }: { letters: number; room: number }) {
  const { order: o, gate } = useStop(), c = useLeaf(), { account } = useShamAccount(), done = o.status === "delivered", own = !adminPayment(o) && !walletPaid(o) && (o.payment_method === "shamcash_cod" || awaitingPayment(o)) && !done, code = own ? account?.code : undefined, matrix = useMemo(() => (code ? matrixOf(code) : null), [code]);
  const due = done ? 0 : gate === "pay" ? Number(o.total) : cashDue(o), words = done ? "وصلك طلبك، شكراً لك" : gate === "pay" ? "المطلوب تحويله بشام كاش" : due ? (own ? "المطلوب بشام كاش" : "المطلوب نقداً") : "لا مبلغ مطلوب منك";
  const under = !due && !done ? (adminPayment(o) ? `وصلت قيمة الطلب ${plain(Number(o.total))} إلى NatureCare.` : walletPaid(o) ? "دُفع من رصيدك." : "وصل دفعك بشام كاش.") : "";
  return <>
    {matrix && <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14, marginBottom: 12 }}>
      <QrCode matrix={matrix} size={116} label="رمز حساب الكابتن في شام كاش" testID="customer-qr" />
      <View style={{ flex: 1, minWidth: 0 }}><L weight={700}>امسح حساب الكابتن من شام كاش</L><L size={16} selectable>{account?.code}</L>{!!account?.account_name && <L color={c.muted}>{`باسم ${account.account_name}`}</L>}</View>
    </View>}
    <LeafCard testID="customer-sum" size="foot" style={{ paddingHorizontal: 22, paddingVertical: 16 }}>
      <View accessible accessibilityLabel={`${words}${due ? ` ${plain(due)} ليرة سورية` : ""}`}>
      <L size={17} color="#FFFFFF">{words}</L>
      {due > 0 && <L weight={800} color="#FFFFFF" numberOfLines={1} size={sizeWithin(widthOf(plain(due)) + 1.4, room, 56, letters)} style={{ lineHeight: undefined }}>{plain(due)}<L size={17} color="#FFFFFF"> ل.س</L></L>}
      {!!under && <L color="#FFFFFF" style={{ marginTop: 4 }}>{under}</L>}
      </View>
    </LeafCard>
  </>;
}
