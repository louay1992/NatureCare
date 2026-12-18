// Stock holds on the captain's side: the strip on a held order's card («بحاجة إجراء توفر») and the panel it opens,
// with the two ways forward — ask the supply officer, or confirm availability once the stock is settled. Core
// Animated only (no reanimated in this app); every movement stops under reduced motion.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { MeaningBadge, StateGlyph } from "@naturecare/ui";
import { Button, Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { AnimatedLogo } from "./AnimatedLogo";
import { etaLabel, holdSummary, holdTag, lineReason, type ConfirmResult, type HoldLine, type StockHold } from "../domain/supply";

const native = Platform.OS !== "web";

/** The held order's card strip: the tag, what is missing and when it is expected. The box tilts twice when it
 *  appears (attention, not a loop). */
export function HoldStrip({ hold, onPress, dense }: { hold: StockHold; onPress: () => void; dense?: boolean }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const tilt = useAnimatedValue(0);
  useEffect(() => {
    if (!motion) return;
    tilt.setValue(0);
    const step = (toValue: number, ms: number) => Animated.timing(tilt, { toValue, duration: ms, easing: Easing.out(Easing.quad), useNativeDriver: native });
    Animated.sequence([Animated.delay(240), step(1, 110), step(-0.7, 130), step(0.4, 120), step(0, 140)]).start();
  }, [hold.order_id, hold.lines.length, motion, tilt]);
  const summary = holdSummary(hold), eta = etaLabel(hold.eta);
  return (
    <Pressable
      testID={"hold-" + hold.order_id}
      accessibilityRole="button"
      accessibilityLabel={`${holdTag}: ${summary}، ${eta}`}
      accessibilityHint="يفتح إجراءات توفر المخزون"
      onPress={onPress}
      style={({ pressed }) => [s.row, {
        gap: 8, minHeight: 44, paddingHorizontal: 10, paddingVertical: dense ? 4 : 6, borderRadius: 14,
        backgroundColor: colors.warningFill, borderWidth: 1, borderColor: colors.warning + "40", opacity: pressed ? 0.75 : 1,
      }]}
    >
      <Animated.View style={{ transform: [{ rotate: tilt.interpolate({ inputRange: [-1, 1], outputRange: ["-14deg", "14deg"] }) }] }}>
        <Icon name="box" size={18} color={colors.warning} />
      </Animated.View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 13, lineHeight: 22, fontWeight: "700", color: colors.warning }}>{holdTag}</Text>
        <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 20, color: colors.text }}>{summary} · {eta}</Text>
      </View>
      <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={14} color={colors.warning} /></View>
    </Pressable>
  );
}

/** One short line: the product, why, when, and the transfer bringing it. Rows arrive one after another. */
function LineRow({ line, index, onTransfer }: { line: HoldLine; index: number; onTransfer?: (id: string) => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const a = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) { a.setValue(1); return; }
    Animated.timing(a, { toValue: 1, duration: 260, delay: 60 + index * 45, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [a, index, motion]);
  const t = line.transfer;
  return (
    <Animated.View testID={"hold-line-" + line.product_id} style={{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
      borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12, gap: 6 }}>
      <View style={[s.row, { gap: 8 }]}>
        <Text style={{ flex: 1, fontWeight: "700", fontSize: 15 }}>{line.name}</Text>
        <MeaningBadge label={line.state === "out" ? "نفد" : "غير كافٍ"} meaning={line.state === "out" ? "problem" : "attention"} />
      </View>
      <Text style={{ fontSize: 13, color: colors.muted }}>{lineReason(line)}</Text>
      <View style={[s.row, { gap: 6 }]}>
        <Icon name="calendar" size={14} color={colors.primary} />
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>{etaLabel(line.eta)}</Text>
        <Text style={{ fontSize: 12, color: colors.muted }}>{line.eta_basis === "transit" ? "حسب المناقلة الواردة" : "حسب مدة التوريد المعتادة"}</Text>
      </View>
      {t && (
        <Pressable accessibilityRole="button" disabled={!onTransfer} onPress={() => onTransfer?.(t.id)}
          accessibilityLabel={`مناقلة في الطريق رقم ${t.transfer_no}، فيها ${t.remaining ?? line.incoming} قطعة من ${line.name}`}
          style={({ pressed }) => [s.row, { gap: 6, minHeight: 36, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.infoFill, opacity: pressed ? 0.75 : 1 }]}>
          <Icon name="truck" size={15} color={colors.info} />
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 12.5, fontWeight: "700", color: colors.info }}>
            في الطريق: مناقلة #{t.transfer_no} · {t.remaining ?? line.incoming} قطعة
          </Text>
          {onTransfer && <Text style={{ fontSize: 12, color: colors.info }}>استلام</Text>}
        </Pressable>
      )}
    </Animated.View>
  );
}

type Phase = "idle" | "checking" | "cleared" | "short" | "error";

/** The panel inside the sheet: what is missing, then «طلب المنتج من مسؤول التوريد» or «تأكيد التوفر». */
export function StockHoldPanel({ hold, readonly, confirm, onSupply, onTransfer, onInvoice, onCleared }: {
  hold: StockHold;
  readonly: boolean;
  confirm: () => Promise<ConfirmResult>;
  onSupply: () => void;
  onTransfer: (id?: string) => void;
  onInvoice: () => void;
  onCleared: (r: ConfirmResult) => void;
}) {
  const { colors, s } = useTheme();
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<ConfirmResult | null>(null);
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const lines = result && !result.cleared ? result.lines : hold.lines;
  const incoming = lines.find((l) => l.transfer);
  async function check() {
    setPhase("checking"); setError("");
    const started = Date.now();
    try {
      const r = await confirm();
      // A result that lands instantly still lets the waiting state read (no flash).
      await new Promise((ok) => setTimeout(ok, Math.max(0, 700 - (Date.now() - started))));
      if (!alive.current) return;
      setResult(r);
      setPhase(r.cleared ? "cleared" : "short");
      AccessibilityInfo.announceForAccessibility?.(r.cleared ? "اكتمل مخزون الطلب" : "ما زال الطلب ينتظر مخزوناً");
      if (native) void Haptics.notificationAsync(r.cleared ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } catch (e) {
      if (!alive.current) return;
      setError((e as Error).message || "تعذّر التحقق الآن");
      setPhase("error");
    }
  }
  if (phase === "cleared" && result) {
    return (
      <View testID="hold-cleared" style={{ alignItems: "center", gap: 10, paddingVertical: 12 }} accessibilityLiveRegion="polite">
        <StateGlyph meaning="done" size={60} />
        <Text accessibilityRole="header" style={[s.pageTitle, { textAlign: "center" }]}>اكتمل مخزون الطلب</Text>
        <Text style={{ color: colors.muted, textAlign: "center" }}>الطلب #{result.order_no} صار مخزونه متوفراً في مستودعك، وزال وسم «{holdTag}». يمكنك بدء التوصيل.</Text>
        <Button testID="hold-cleared-done" label="العودة إلى الطلبات" icon="check" onPress={() => onCleared(result)} style={{ alignSelf: "stretch" }} />
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }} testID="hold-panel">
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <MeaningBadge label={holdTag} meaning="attention" icon testID="hold-tag" />
        <Text style={{ color: colors.muted, fontSize: 13 }}>الطلب #{hold.order_no}{hold.customer_name ? " · " + hold.customer_name : ""}</Text>
      </View>
      {phase === "short" ? (
        <View testID="hold-still-short" style={[s.row, { gap: 10, alignItems: "flex-start", backgroundColor: colors.warningFill, borderRadius: 14, padding: 12 }]}>
          <StateGlyph meaning="attention" size={30} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ fontWeight: "700" }}>ما زال الطلب ينتظر</Text>
            <Text style={{ fontSize: 13 }}>لإكمال الطلب يجب تسوية رصيد المخزون أولاً: استلم المناقلة الواردة، أو أدخل فاتورة منتجات بما وصلك.</Text>
          </View>
        </View>
      ) : (
        <Text style={{ fontSize: 14, lineHeight: 24 }}>مستودعك لا يغطي هذا الطلب الآن. يبقى في «الجديدة» بهذا الوسم، ويزول الوسم وحده حين يتوفر ما ينقصه.</Text>
      )}
      <View style={{ gap: 8 }}>
        {lines.map((l, i) => <LineRow key={l.product_id} line={l} index={i} onTransfer={readonly ? undefined : (id) => onTransfer(id)} />)}
      </View>
      {phase === "short" && incoming?.transfer && (
        <View testID="hold-incoming" style={{ gap: 8, borderRadius: 14, padding: 12, backgroundColor: colors.infoFill }}>
          <Text style={{ fontWeight: "700", color: colors.info }}>مناقلة من مسؤول التوريد في الطريق</Text>
          <Text style={{ fontSize: 13 }}>المناقلة #{incoming.transfer.transfer_no} فيها {incoming.transfer.remaining ?? incoming.incoming} قطعة من {incoming.name}. استلمها ليكتمل الطلب.</Text>
          {!readonly && <Button testID="hold-receive" label="استلام المناقلة" icon="truck" onPress={() => onTransfer(incoming.transfer!.id)} />}
        </View>
      )}
      {phase === "checking" ? (
        <View testID="hold-checking" accessibilityLiveRegion="polite" style={[s.row, { gap: 12, justifyContent: "center", paddingVertical: 8 }]}>
          <AnimatedLogo size={44} mode="wait" once="captain-wait" testID="hold-logo" />
          <Text style={{ fontWeight: "700", color: colors.primary }}>نراجع رصيد مستودعك…</Text>
        </View>
      ) : !readonly && (
        <View style={{ gap: 10 }}>
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
          {/* With a transfer already on its way, receiving it leads; asking the supply officer again is secondary. */}
          <Button testID="hold-supply" label="طلب المنتج من مسؤول التوريد" icon="truck" outline={phase === "short" && !!incoming?.transfer} onPress={onSupply} />
          <Button testID="hold-confirm" label={phase === "short" || phase === "error" ? "إعادة تأكيد التوفر" : "تأكيد التوفر"} icon="check" outline onPress={() => void check()} />
          {phase === "short" && !incoming && (
            <Button testID="hold-invoice" label="إدخال فاتورة منتجات" icon="receipt" outline onPress={onInvoice} />
          )}
        </View>
      )}
    </View>
  );
}
