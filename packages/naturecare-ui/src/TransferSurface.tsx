import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { AnimatedLogo } from "./AnimatedLogo";
import { ToastLayer } from "./Toast";
import { KeyboardRoom } from "./KeyboardRoom";
import { landRun } from "./readableFade";
import { Landing } from "./Landing";
import { T, rtlRow } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { creditedAmount, type TsaIntent } from "./shamCash";

const symbols = {
  send: "M21 3 3 10l8 3 3 8 7-18Zm0 0L11 13",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12M6 18 18 6",
  time: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  alert: "M12 7v6m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  copy: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  note: "M4 20h16M6 15l1-4L17 1l4 4-10 10-5 1Z",
};
function Mark({ name, color, size = 21 }: { name: keyof typeof symbols; color: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <Path d={symbols[name]} />
    {name === "copy" && <Rect x={8} y={8} width={13} height={13} rx={3} />}
  </Svg>;
}

export function TransferBand({ title, children, badge }: { title: string; children: React.ReactNode; badge?: React.ReactNode }) {
  const t = useUITheme();
  return <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }}
    style={{ borderRadius: t.radius.lg, overflow: "hidden", padding: 16, gap: 5 }}>
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.26 }]}>
      <Svg width="100%" height="100%" viewBox="0 0 360 120" preserveAspectRatio="xMinYMid slice">
        {Array.from({ length: 19 }, (_, j) => <Path key={j} stroke={t.gold} fill="none" strokeWidth={0.75}
          d={`M-12 ${19 + j * 4}Q${59 + j * 4} ${-39 + j * 4} 118 89T266 ${122 + j * 3}`} />)}
      </Svg>
    </View>
    <View style={[rtlRow, { gap: 12, flexWrap: "wrap" }]}>
      <View style={{ flexGrow: 1, flexBasis: 105, gap: 5 }}>
        <T fixed size={13} bold color={t.onHero}>NatureCare</T>
        <T size={13} color={t.onHero}>{title}</T>
        {children}
      </View>
      {badge}
    </View>
  </LinearGradient>;
}

export function TransferAmount({ intent, hidden, badge }: { intent: TsaIntent; hidden?: boolean; badge?: React.ReactNode }) {
  const t = useUITheme();
  const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(creditedAmount(intent));
  const title = intent.kind === "sale" ? "سداد طلب البيع" : intent.kind === "deposit" ? "إيداع في الرصيد المالي" : "تسديد عهدة " + (intent.scope === "shipping" ? "الشحن" : "التوصيل");
  return <TransferBand title={title} badge={badge}>
    <T bold testID="tsa-amount" color={t.onHero} size={amount.length > 10 ? 20 : amount.length > 6 ? 24 : 30}
      style={{ fontVariant: ["tabular-nums"] }}>{hidden ? "••••" : `⁦${amount}⁩ ل.س`}</T>
    <View style={[rtlRow, { gap: 6 }]}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.gold }} />
      <T size={13} color={t.onHero} style={{ flex: 1 }}>شام كاش · محفظة الإدارة</T>
    </View>
  </TransferBand>;
}

// Never insert separators or truncate a destination. The button and the selectable
// value always use the same bytes. An unsuccessful clipboard operation is visible.
export function TransferCopy({ code, label, testID, copy, onCopied, onFailure }: {
  code: string; label: string; testID: string; copy: (value: string) => Promise<void>;
  onCopied?: () => void; onFailure?: () => void;
}) {
  const t = useUITheme();
  const [state, set] = useState<"ready" | "done" | "failed">("ready");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const done = state === "done";
  const note = testID !== "tsa-wallet";
  const handle = async () => {
    try {
      await copy(code);
      clearTimeout(timer.current);
      set("done"); onCopied?.();
      timer.current = setTimeout(() => set("ready"), 1900);
    } catch { clearTimeout(timer.current); set("failed"); onFailure?.(); }
  };
  return <View testID={testID} style={{ gap: 2 }}>
    <View style={[rtlRow, { gap: 6 }]}>
      <T bold size={14} color={t.ink} style={{ flex: 1 }}>{label}</T>
      <Pressable testID={testID + "-copy"} onPress={() => void handle()} accessibilityRole="button"
        accessibilityLabel={done ? "تم النسخ" : "نسخ " + label} accessibilityLiveRegion="polite"
        style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", opacity: pressed ? 0.65 : 1 })}>
        <View style={[rtlRow, { gap: 6, borderRadius: 18, backgroundColor: done ? t.successSoft : t.brandSoft, paddingHorizontal: 12, paddingVertical: 6 }]}>
          <Landing key={state} from={{ scale: 0.74 }}><Mark size={16} color={done ? t.success : t.brand} name={done ? "check" : "copy"} /></Landing>
          <T fixed bold size={13} color={done ? t.success : t.brand}>{done ? "تم النسخ" : "نسخ"}</T>
        </View>
      </Pressable>
    </View>
    <T selectable bold={note} size={note ? 18 : 15} color={note ? t.goldInk : t.ink} testID={testID + "-value"}
      style={{ textAlign: "left", writingDirection: "ltr", fontVariant: ["tabular-nums"], letterSpacing: note ? 0.5 : 0,
        ...Platform.select({ web: { overflowWrap: "anywhere" }, default: {} }),
        paddingVertical: 7, paddingHorizontal: 10, borderRadius: t.radius.sm, backgroundColor: note ? t.goldSoft : t.surfaceAlt }}>
      {code}
    </T>
    {state === "failed" && <T color={t.danger} size={13} accessibilityRole="alert">تعذّر النسخ. يمكن تحديد النص ونسخه يدوياً.</T>}
  </View>;
}

export type Launch = { x: number; y: number; width: number };
export function SentButton({ onSent, disabled }: { onSent: (origin?: Launch) => void; disabled: boolean }) {
  const t = useUITheme();
  const reduced = useReduceMotion();
  const button = useRef<React.ComponentRef<typeof View>>(null);
  const [pressed, mark] = useState(false);
  const lock = useRef(false);
  const fire = () => {
    if (lock.current || disabled) return;
    lock.current = true;
    mark(true);
    // Fallback when the native host is in the middle of a resize.
    let used = false;
    const commit = (point?: Launch) => {
      if (used) return;
      used = true;
      onSent(point);
    };
    button.current?.measureInWindow((x, y, w, h) => commit(w && h ? { x: x + w / 2, y: y + h / 2, width: w } : undefined));
    requestAnimationFrame(() => requestAnimationFrame(() => commit()));
  };
  return <Pressable ref={button} collapsable={false} testID="tsa-sent" accessibilityRole="button" disabled={disabled || pressed}
    accessibilityLabel="تم إرسال المبلغ" accessibilityHint="تأكيد الإرسال من شام كاش وبدء التحقق من الوصول"
    onPress={fire} style={({ pressed: down }) => ({ transform: [{ scale: !reduced && down ? 0.975 : 1 }],
      backgroundColor: t.brandFill ?? t.brand, borderRadius: t.radius.md, paddingHorizontal: 10, justifyContent: "center", minHeight: 56 })}>
    <Landing key={String(pressed)} from={{ scale: 0.84 }} style={[rtlRow, { justifyContent: "center", gap: 10 }]}>
      <Mark name={pressed ? "check" : "send"} color={t.onBrand} />
      <T bold size={16} color={t.onBrand}>تم إرسال المبلغ</T>
    </Landing>
  </Pressable>;
}

export function VerificationDialog({ scene, origin, close, children }: { scene: string; origin?: Launch; close: () => void; children: React.ReactNode }) {
  const t = useUITheme();
  const reduced = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const delay = origin && !reduced ? duration.enter : 0;
  useEffect(() => {
    if (reduced) { progress.setValue(1); return; }
    const show = Animated.timing(progress, { toValue: 1, delay, duration: duration.screen, easing: ease.drawer, useNativeDriver: native });
    return landRun(show, () => progress.setValue(1), delay + duration.screen);
  }, [progress, reduced, delay]);
  const start = (value: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [value, 0] });
  return <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: progress, backgroundColor: t.scrim }]} />
    {origin && !reduced && <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", width: origin.width, top: origin.y - 28, left: origin.x - origin.width / 2,
        opacity: progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 0, 0] }) }}>
      <Landing from={{ scale: 0.93 }} ms={duration.feedback} style={[rtlRow, { gap: 10, justifyContent: "center",
        height: 56, borderRadius: t.radius.md, backgroundColor: t.brandFill ?? t.brand }]}>
        <Mark name="check" color={t.onBrand} /><T bold size={16} color={t.onBrand}>تم إرسال المبلغ</T>
      </Landing>
    </Animated.View>}
    <KeyboardRoom reveal behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 14, paddingVertical: height < 540 ? 14 : 42 }}>
        <Animated.View accessibilityViewIsModal onAccessibilityEscape={close} testID="tsa-dialog"
          style={{ width: "100%", maxWidth: 414, maxHeight: "100%", backgroundColor: t.window ?? t.surface, overflow: "hidden",
            borderRadius: t.radius.xl ?? t.radius.lg, opacity: progress, transform: [
              { translateX: start(origin ? origin.x - width / 2 : 0) },
              { translateY: start(origin ? origin.y - height / 2 : 16) },
              { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [origin ? 0.18 : 0.94, 1] }) },
            ] }}>
          <View style={[rtlRow, { gap: 8, paddingRight: 18, paddingLeft: 6, paddingVertical: 4, borderBottomWidth: 1, borderColor: t.line }]}>
            <T size={16} bold accessibilityRole="header" style={{ flex: 1 }}>التحقق من الحوالة</T>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق نافذة التحقق" testID="tsa-close" onPress={close}
              style={({ pressed }) => ({ width: 48, height: 48, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.55 : 1 })}>
              <Mark name="close" color={t.inkSoft} />
            </Pressable>
          </View>
          <ScrollView key={scene} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 18, gap: 12 }}>
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </KeyboardRoom>
    <ToastLayer />
  </Modal>;
}

type Seal = "checking" | "paid" | "warning" | "error" | "cancelled";
export function VerificationSeal({ state, active }: { state: Seal; active: boolean }) {
  const t = useUITheme();
  const reduced = useReduceMotion();
  const phase = useRef(new Animated.Value(0)).current;
  const waiting = state === "checking";
  const run = waiting && active && !reduced;
  useEffect(() => {
    if (!run) return;
    const animation = Animated.loop(Animated.timing(phase, { toValue: 1, duration: 2200,
      easing: Easing.linear, isInteraction: false, useNativeDriver: native }));
    animation.start();
    return () => animation.stop();
  }, [run, phase]);
  const color = state === "error" ? t.danger : state === "paid" ? t.success : state === "warning" ? t.goldInk : t.brand;
  const fill = state === "error" ? t.dangerSoft : state === "paid" ? t.successSoft : state === "warning" ? t.goldSoft : t.brandSoft;
  return <Landing from={{ scale: 0.72 }} ms={duration.enter} style={{ width: 100, height: 100, alignSelf: "center", alignItems: "center", justifyContent: "center" }}>
    {run && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 50, backgroundColor: color,
      opacity: 0.09,
      transform: [{ scale: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.82, 1.1, 0.82] }) }],
    }]} />}
    <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: fill, alignItems: "center", justifyContent: "center" }}>
      {waiting || state === "paid" ? <AnimatedLogo variant={waiting ? "fetch" : "done"} size={60} active={active} label={waiting ? "جارٍ التحقق" : "تمت المطابقة"} />
        : <Mark name={state === "cancelled" ? "close" : state === "error" ? "alert" : "time"} color={color} size={38} />}
    </View>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }]}>
      <Svg width={100} height={100} fill="none">
        <Circle cx={50} cy={50} r={46} stroke={color} opacity={0.22} strokeWidth={2} />
        {waiting && <><Path d="M4 50A46 46 0 0 1 50 4" stroke={color} strokeWidth={3} strokeLinecap="round" />
          <Circle cx={50} cy={96} r={4} fill={t.gold} /></>}
      </Svg>
    </Animated.View>
  </Landing>;
}
