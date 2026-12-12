// Orders the marketer confirmed «بانتظار التوفّر» (captain_wait_supply). Journey: the card strip names what is missing
// and where it comes from → a tap opens the panel (per product: collect from the main warehouse / take from captain X
// with a call and «إسناد الطلب له» / reaches you by a shipping transfer) → «قائمة الاستلام» gathers every product to
// fetch, with the linked orders, shared as WhatsApp text → once an invoice or a received transfer brings the pieces,
// the existing hold clears and the card shows «تم تأكيد توفّر المنتجات». Core Animated only (as in StockHold.tsx);
// every movement is skipped under reduced motion.
import React, { useEffect } from "react";
import { AccessibilityInfo, Animated, Easing, Linking, Platform, Pressable, Share, View } from "react-native";
import * as Haptics from "expo-haptics";
import { MeaningBadge, StateGlyph } from "@naturecare/ui";
import { Button, Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import {
  MAIN_WAREHOUSE, firstName, moreText, routeShort, pickupCount, pickupEmpty, pickupText, readyTitle, routeText, waitTitle,
  type OrderWaitLine, type PickupList, type PickupProduct, type WaitCaptain,
} from "../domain/wait-supply";
import { countAr, ORDERS, PRODUCTS } from "../domain/arabic";

const native = Platform.OS !== "web";
const routeIcon = (l: Pick<OrderWaitLine, "route">) => (l.route === "shipping" ? "truck" : l.route === "direct_peer" ? "swap" : "store");

/** Fades and rises in once (index staggers a list by 50ms); still under reduced motion. */
function Rise({ index = 0, children, style, testID }: { index?: number; children: React.ReactNode; style?: any; testID?: string }) {
  const motion = useMotion();
  const a = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) { a.setValue(1); return; }
    Animated.timing(a, { toValue: 1, duration: 240, delay: 40 + Math.min(index, 8) * 50, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [a, index, motion]);
  return (
    <Animated.View testID={testID} style={[style, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

const call = (phone: string | null) => { if (phone) void Linking.openURL("tel:" + phone.replace(/[^\d+]/g, "")).catch(() => {}); };

/** The card strip: «بانتظار توفّر · موافقة المسوّقة» and the products' routes. The icon slides in from the source side
 *  once (a nudge, never a loop). */
export function WaitStrip({ lines, onPress, dense, testID }: { lines: OrderWaitLine[]; onPress: () => void; dense?: boolean; testID?: string }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const nudge = useAnimatedValue(motion ? 1 : 0);
  const key = lines.map((l) => l.product_id + l.route).join();
  useEffect(() => {
    if (!motion) { nudge.setValue(0); return; }
    nudge.setValue(1);
    Animated.spring(nudge, { toValue: 0, delay: 200, speed: 14, bounciness: 6, useNativeDriver: native }).start();
  }, [key, motion, nudge]);
  const shown = dense ? 1 : 2;
  const icon = lines.every((l) => l.route === "shipping") ? "truck" : "store";
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${waitTitle}: ${lines.map(routeText).join("، ")}`}
      accessibilityHint="يفتح طرق توفير المنتجات"
      onPress={onPress}
      style={({ pressed }) => [s.row, {
        gap: 10, minHeight: 48, paddingHorizontal: 10, paddingVertical: dense ? 4 : 8, borderRadius: 14, alignItems: "center",
        backgroundColor: colors.infoFill, borderWidth: 1, borderColor: colors.info + "40", opacity: pressed ? 0.78 : 1,
      }]}
    >
      {/* RTL: the source is on the reading side, so the icon arrives from the right (positive x in this layout). */}
      <Animated.View style={{ transform: [{ translateX: nudge.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }) }], opacity: nudge.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] }) }}>
        <Icon name={icon} size={18} color={colors.info} />
      </Animated.View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 13, lineHeight: 22, fontWeight: "700", color: colors.info }}>{waitTitle}</Text>
        {/* Up to two products, source first; a third and more are counted. Dense cards keep one line. */}
        {(lines.length <= shown ? lines : lines.slice(0, shown - 1 || 1)).map((l) => (
          <Text key={l.product_id} numberOfLines={1} style={{ fontSize: 12, lineHeight: 20, color: colors.text }}>
            {routeShort(l)}{dense && lines.length > 1 ? " " + moreText(lines.length - 1) : ""}
          </Text>
        ))}
        {!dense && lines.length > shown && <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 20, color: colors.muted }}>{moreText(lines.length - 1)}</Text>}
      </View>
      <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={14} color={colors.info} /></View>
    </Pressable>
  );
}

/** The products reached his warehouse: a check draws itself and the strip settles with a short spring. A tap hides it. */
export function ReadyStrip({ onDismiss, testID }: { onDismiss: () => void; testID?: string }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const pop = useAnimatedValue(motion ? 0.92 : 1);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility?.(readyTitle);
    if (!motion) return;
    Animated.spring(pop, { toValue: 1, speed: 16, bounciness: 8, useNativeDriver: native }).start();
  }, [motion, pop]);
  return (
    <Animated.View style={{ transform: [{ scale: pop }] }}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${readyTitle}، الطلب جاهز للتوصيل. إخفاء`} onPress={onDismiss}
        style={({ pressed }) => [s.row, { gap: 10, minHeight: 48, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, alignItems: "center",
          backgroundColor: colors.successFill, borderWidth: 1, borderColor: colors.green + "40", opacity: pressed ? 0.78 : 1 }]}>
        <StateGlyph meaning="done" size={24} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 13, lineHeight: 22, fontWeight: "700", color: colors.green }}>{readyTitle}</Text>
          <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 20, color: colors.text }}>وصلت المنتجات إلى مستودعك، الطلب جاهز للتوصيل</Text>
        </View>
        <Icon name="x" size={14} color={colors.green} />
      </Pressable>
    </Animated.View>
  );
}

/** A small 48dp action under a line. */
function LineAction({ label, icon, onPress, testID, tone }: { label: string; icon: string; onPress: () => void; testID?: string; tone: "info" | "primary" }) {
  const { colors, s } = useTheme();
  const ink = tone === "info" ? colors.info : colors.primary;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [s.row, { gap: 6, minHeight: 48, paddingHorizontal: 12, borderRadius: 14, justifyContent: "center", flexGrow: 1, flexBasis: 140,
        borderWidth: 1, borderColor: ink + "55", backgroundColor: pressed ? colors.soft : colors.card }]}>
      <Icon name={icon} size={16} color={ink} />
      <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "700", color: ink, flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

/** One product of the order: its route, the quantity, what makes the order ready, and the peer's call and hand-over. */
function WaitLineRow({ line, index, readonly, onAssign }: { line: OrderWaitLine; index: number; readonly: boolean; onAssign?: (c: WaitCaptain) => void }) {
  const { colors, s } = useTheme();
  const peer = line.route === "direct_peer" ? line.source_captain : null;
  const how = line.route === "shipping" ? "يصبح جاهزًا عند استلام المناقلة في «المناقلات الواردة»"
    : line.route === "direct_peer" ? "يصبح جاهزًا عند استلام مناقلته إليك، أو أسند الطلب له"
    : "يصبح جاهزًا حين تُنزَّل عليك فاتورة المنتجات";
  return (
    <Rise index={index} testID={"wait-line-" + line.product_id} style={{ borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12, gap: 8 }}>
      <View style={[s.row, { gap: 10, alignItems: "flex-start" }]}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: line.route === "shipping" ? colors.infoFill : colors.soft, alignItems: "center", justifyContent: "center" }}>
          <Icon name={routeIcon(line)} size={18} color={line.route === "shipping" ? colors.info : colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ fontWeight: "700", fontSize: 15 }}>{routeText(line)}</Text>
          <Text style={{ fontSize: 12.5, color: colors.muted }}>{how}</Text>
        </View>
        <Text style={{ fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }}>×{line.qty}</Text>
      </View>
      {peer && (
        <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
          {peer.phone && <LineAction testID={"wait-call-" + line.product_id} label={`اتصال ب${firstName(peer.name)}`} icon="phone" tone="primary" onPress={() => call(peer.phone)} />}
          {onAssign && !readonly && <LineAction testID={"wait-assign-" + line.product_id} label="إسناد الطلب له" icon="swap" tone="info" onPress={() => onAssign(peer)} />}
        </View>
      )}
    </Rise>
  );
}

/** The panel in the order's sheet and details: every waiting product with its route, then the pickup list. */
export function WaitPanel({ orderNo, lines, readonly, onAssign, onPickup, onCheck, inline }: {
  orderNo: number;
  lines: OrderWaitLine[];
  readonly: boolean;
  onAssign?: (c: WaitCaptain) => void;
  onPickup?: () => void;
  /** Re-checks the stock hold now (the existing «تأكيد التوفر»), when the order also carries one. */
  onCheck?: () => void;
  /** In the order details: no badge row, the strip's heading instead. */
  inline?: boolean;
}) {
  const { colors, s } = useTheme();
  return (
    <View style={{ gap: 10 }} testID="wait-panel">
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <MeaningBadge label={waitTitle} meaning="info" icon testID="wait-tag" />
        {!inline && <Text style={{ color: colors.muted, fontSize: 13 }}>الطلب #{orderNo}</Text>}
      </View>
      {lines.map((l, i) => <WaitLineRow key={l.product_id} line={l} index={i} readonly={readonly} onAssign={onAssign} />)}
      {(onPickup || onCheck) && (
        <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
          {onPickup && <Button testID="wait-open-pickup" label="قائمة الاستلام" icon="boxes" outline onPress={onPickup} style={{ flexGrow: 1 }} />}
          {onCheck && !readonly && <Button testID="wait-check" label="تأكيد التوفّر الآن" icon="checkc" onPress={onCheck} style={{ flexGrow: 1 }} />}
        </View>
      )}
    </View>
  );
}

function OrderChips({ orders, onOrder }: { orders: number[]; onOrder?: (no: number) => void }) {
  const { colors, s } = useTheme();
  return (
    <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
      {orders.map((n) => (
        <Pressable key={n} accessibilityRole="button" accessibilityLabel={`فتح الطلب رقم ${n}`} disabled={!onOrder} onPress={() => onOrder?.(n)}
          hitSlop={6} style={({ pressed }) => ({ minHeight: 36, minWidth: 48, paddingHorizontal: 10, borderRadius: 18, justifyContent: "center", alignItems: "center",
            backgroundColor: pressed ? colors.border : colors.soft })}>
          <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }}>#{n}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function ProductRow({ p, index, onOrder }: { p: PickupProduct; index: number; onOrder?: (no: number) => void }) {
  const { colors, s } = useTheme();
  return (
    <Rise index={index} testID={"pickup-" + p.product_id} style={{ gap: 6, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: colors.border }}>
      <View style={[s.row, { gap: 8 }]}>
        <Text style={{ flex: 1, fontWeight: "700", fontSize: 15 }}>{p.name}</Text>
        <Text style={{ fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }}>×{p.qty}</Text>
      </View>
      {p.barcode && <Text style={{ fontSize: 12, color: colors.muted, writingDirection: "ltr", textAlign: "right", fontVariant: ["tabular-nums"] }}>{p.barcode}</Text>}
      <OrderChips orders={p.orders} onOrder={onOrder} />
    </Rise>
  );
}

function Section({ title, icon, note, children, index, testID, action }: { title: string; icon: string; note?: string; children: React.ReactNode; index: number; testID?: string; action?: React.ReactNode }) {
  const { colors, s } = useTheme();
  return (
    <Rise index={index} testID={testID} style={[s.card, { gap: 4 }]}>
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
          <Icon name={icon} size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 16 }}>{title}</Text>
          {note && <Text style={{ fontSize: 12.5, color: colors.muted }}>{note}</Text>}
        </View>
      </View>
      {action}
      {children}
    </Rise>
  );
}

/** «قائمة الاستلام»: one card for the main warehouse, one per captain (with his call), and the shipped part for reference. */
export function PickupListView({ list, captainName, onOrder, onError }: { list: PickupList; captainName: string; onOrder?: (no: number) => void; onError?: (m: string) => void }) {
  const { colors } = useTheme();
  if (pickupEmpty(list)) {
    return (
      <View testID="pickup-empty" style={{ alignItems: "center", gap: 10, paddingVertical: 16 }}>
        <StateGlyph meaning="done" size={52} />
        <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17, textAlign: "center" }}>لا منتجات تنتظر الاستلام</Text>
        <Text style={{ color: colors.muted, textAlign: "center" }}>كل طلباتك بانتظار التوفّر مغطاة. تظهر هنا المنتجات حين تؤكد مسوّقة طلبًا بانتظار التوفّر.</Text>
      </View>
    );
  }
  async function share() {
    const text = pickupText(list, captainName);
    const url = "whatsapp://send?text=" + encodeURIComponent(text);
    try {
      if (native) void Haptics.selectionAsync().catch(() => {});
      if (native && (await Linking.canOpenURL(url))) await Linking.openURL(url);
      else await Share.share({ message: text });
    } catch { onError?.("تعذّرت المشاركة. حاول مجددًا."); }
  }
  let i = 0;
  const toFetch = pickupCount(list);
  return (
    <View style={{ gap: 12 }} testID="pickup-list">
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        {toFetch ? `${countAr(toFetch, PRODUCTS)} للاستلام` : "لا شيء لتستلمه بنفسك"} · {countAr(list.orders, ORDERS)} بانتظار التوفّر
      </Text>
      {list.main.length > 0 && (
        <Section index={i++} testID="pickup-main" title={`من ${MAIN_WAREHOUSE}`} icon="store" note="تُنزَّل عليك فاتورة منتجات عند الاستلام، فتصبح الطلبات جاهزة">
          {list.main.map((p, k) => <ProductRow key={p.product_id} p={p} index={k} onOrder={onOrder} />)}
        </Section>
      )}
      {list.peers.map((peer) => (
        <Section key={peer.captain.id} index={i++} testID={"pickup-peer-" + peer.captain.id} title={`من الكابتن ${peer.captain.name}`} icon="swap"
          note="يرسلها لك بمناقلة بين الكباتن، فتستلمها في «عمليات بانتظارك»"
          action={peer.captain.phone ? (
            <View style={{ flexDirection: "row", paddingTop: 6 }}>
              <LineAction testID={"pickup-call-" + peer.captain.id} label={`اتصال ${peer.captain.phone}`} icon="phone" tone="primary" onPress={() => call(peer.captain.phone)} />
            </View>
          ) : undefined}>
          {peer.items.map((p, k) => <ProductRow key={p.product_id} p={p} index={k} onOrder={onOrder} />)}
        </Section>
      ))}
      {list.shipping.length > 0 && (
        <Section index={i++} testID="pickup-shipping" title="يصلك بمناقلة شحن" icon="truck" note="لا تحتاج استلامه بنفسك؛ استلم المناقلة عند وصولها">
          {list.shipping.map((p, k) => <ProductRow key={p.product_id} p={p} index={k} onOrder={onOrder} />)}
        </Section>
      )}
      <Button testID="pickup-share" label="مشاركة القائمة عبر واتساب" icon="wa" onPress={() => void share()} />
    </View>
  );
}

/** Home: «طلبات بحاجة للمتابعة», the waiting orders and how many products to fetch; a tap opens the pickup list. */
export function WaitFollowEntry({ orders, products, ready, onPress }: { orders: number; products: number; ready: number; onPress: () => void }) {
  const { colors, s } = useTheme();
  if (!orders && !ready) return null;
  const label = orders ? `${countAr(orders, ORDERS)} بانتظار التوفّر${products ? ` · ${countAr(products, PRODUCTS)} للاستلام` : ""}` : `${countAr(ready, ORDERS)} ${ready === 1 ? "صار جاهزًا" : "صارت جاهزة"}`;
  return (
    <Rise>
      <Pressable testID="home-wait-follow" accessibilityRole="button" accessibilityLabel={`طلبات بحاجة للمتابعة: ${label}. افتح قائمة الاستلام`} onPress={onPress}
        style={({ pressed }) => [s.card, s.row, { gap: 12, padding: 14, minHeight: 64, opacity: pressed ? 0.85 : 1 }]}>
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: orders ? colors.infoFill : colors.successFill, alignItems: "center", justifyContent: "center" }}>
          <Icon name={orders ? "boxes" : "checkc"} size={20} color={orders ? colors.info : colors.green} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontWeight: "700" }}>طلبات بحاجة للمتابعة</Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>{label}</Text>
        </View>
        <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={14} color={colors.muted} /></View>
      </Pressable>
    </Rise>
  );
}
