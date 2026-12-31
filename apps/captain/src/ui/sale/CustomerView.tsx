// What the customer sees when he turns his phone to them: what they take and what they pay. Never his profit, never a note of his, and the
// amounts stand even where he hides his own.
import React, { useEffect, useState } from "react";
import { Animated, Easing, Modal, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Amount, DayFlower, L, LeafButton, LeafGround, marksOnPaper, useLeaf, usePhoneBars, type BasketChoice, Picture } from "@naturecare/ui";
import { native } from "@naturecare/ui/src/motion";
import { countAr, PIECES } from "../../domain/arabic";
import { money } from "../../domain/model";
import { saleLine } from "../../domain/offers";
import type { CartLine } from "../../domain/operations";
import { useMotion } from "../primitives";
import { pictureOf } from "./parts";
import { useAnimatedValue } from "../animation";
import { Wordmark } from "./Wordmark";

export function CustomerView({ lines, withProfit, currency, gift, discount, total, onClose }: { lines: CartLine[]; withProfit: boolean; currency: string; gift: BasketChoice | null; discount: number; total: number; onClose: () => void }) {
  const c = useLeaf(), insets = useSafeAreaInsets(), motion = useMotion(), { width } = useWindowDimensions(), few = lines.length < 5, picture = few ? 62 : 50;
  const [flip, setFlip] = useState(false), turn = useAnimatedValue(0);
  // Turned towards the customer, the amount on its leaf stands at the head of the phone.
  usePhoneBars(flip ? "light" : marksOnPaper(c.dark), marksOnPaper(c.dark));
  useEffect(() => {
    if (!motion) { turn.setValue(flip ? 1 : 0); return; }
    const run = Animated.timing(turn, { toValue: flip ? 1 : 0, duration: 420, easing: Easing.bezier(0.3, 0, 0.2, 1), useNativeDriver: native, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [flip, motion, turn]);
  const item = (key: string, image: string | null | undefined, name: string, small: string, free: string, end: React.ReactNode) => (
    <View key={key} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14, minHeight: picture + 18, paddingVertical: 9 }}>
      <Picture source={pictureOf(image, name)} accessible={false} accessibilityIgnoresInvertColors style={{ width: picture, height: picture, borderRadius: 18, borderBottomLeftRadius: 6, backgroundColor: c.tint }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <L size={16}>{name}</L>
        {!!small && <L size={14} color={c.muted}>{small}</L>}
        {!!free && <L size={14} weight={700} color={c.green}>{free}</L>}
      </View>
      {end}
    </View>
  );
  return (
    <Modal visible animationType={motion ? "fade" : "none"} statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="customer-quote" accessibilityViewIsModal style={{ flex: 1, backgroundColor: c.bg }}>
        <Animated.View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: 10, transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
          <View style={{ alignItems: "center", gap: 4 }}>
            <DayFlower lit={8} size={76} />
            <View style={{ marginTop: 6, marginBottom: 2 }}><Wordmark size={28} color={c.primary} /></View>
            <L accessibilityRole="header" center size={17} color={c.muted}>مشترياتك</L>
          </View>
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, paddingVertical: 12, width: "100%", maxWidth: 620, alignSelf: "center" }}>
            {lines.map((l) => {
              const sale = saleLine(l.product, l.qty, withProfit ? l.profit : 0), each = sale.unit + sale.profit;
              return item(l.product.id, l.product.image, l.product.name, l.qty === 1 ? "قطعة واحدة" : `${l.qty} × ${money(each, currency)}`,
                sale.offer && sale.pieces > 0 ? (sale.offer.kind === "bundle" ? `معها ${sale.pieces === 1 ? "قطعة" : countAr(sale.pieces, PIECES)} مجاناً` : `معها هدية: ${sale.offer.gift_name}`) : "", <L size={16} weight={700}>{money(each * l.qty, "")}</L>);
            })}
            {gift && item("gift", gift.image, gift.name, gift.get_qty > 1 ? countAr(gift.get_qty, PIECES) : "", "", <L size={16} weight={700} color={c.green}>هدية</L>)}
            {discount > 0 && <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", paddingVertical: 10 }}><L size={16}>الخصم</L><L size={16} weight={700} color={c.green}>{"−" + money(discount, "")}</L></View>}
          </ScrollView>
          <View style={{ marginHorizontal: 12, borderRadius: 36, borderBottomLeftRadius: 13, overflow: "hidden", paddingHorizontal: 24, paddingTop: 16, paddingBottom: 18, backgroundColor: c.leaf }}>
            <LeafGround />
            <L size={17} color="#FFFFFF">المطلوب نقداً</L>
            <Amount testID="customer-total" name="المطلوب نقداً" value={total} currency={currency} size={56} room={Math.min(width, 760) - 72} color="#FFFFFF" />
          </View>
        </Animated.View>
        <View style={{ flexDirection: "row-reverse", gap: 8, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 14 + insets.bottom }}>
          <LeafButton testID="customer-turn" kind="second" icon="refresh" label={flip ? "أعد الشاشة نحوك" : "اقلب الشاشة نحو الزبون"} onPress={() => setFlip(!flip)} style={{ flex: 1 }} />
          <LeafButton testID="customer-close" kind="second" label="إغلاق" name="عودة للسلة" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
