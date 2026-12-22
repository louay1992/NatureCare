// Motion for peer operations. Values and approval belong to the server; these components only present a state
// supplied by the screen. A sent request is visibly different from an accepted transfer.
import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Animated, AppState, Easing, Platform, StyleSheet, View, useWindowDimensions,
  type StyleProp, type TextStyle, type ViewStyle,
} from "react-native";
import { landRun, ease } from "@naturecare/ui";
import Svg, { Circle, Path } from "react-native-svg";
import { AnimatedLogo } from "./AnimatedLogo";
import { useAnimatedValue } from "./animation";
import { Button, Icon, Text, UiContext, useMotion, useTheme } from "./primitives";

const native = Platform.OS !== "web";
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
export type PeerMotionKind = "cash" | "stock";
export type PeerMotionPhase = "idle" | "waiting" | "sent" | "accepted";

// One timing vocabulary, scaled to the purpose rather than one repeated animation on every element.
const motionTimes = { leave: 100, enter: 220, amount: 240, recipient: 180, quantity: 190, send: 520, receipt: 580 };

/** A mounted waiting panel must not keep an animation running while the app is in the background. */
function useForegroundMotion() {
  const motion = useMotion();
  const [foreground, setForeground] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  return { motion: motion && foreground, foreground };
}

/** RTL stage change: the old content leaves, then the next stage enters from the side it came from.
 * The live form is never copied into a second accessibility tree. Repeated navigation replaces the target, and
 * changes within one stage (typing, validation) appear immediately without restarting its animation. */
export function PeerStage({ stageKey, direction = "forward", children, style, testID = "peer-stage" }: {
  stageKey: string | number; direction?: "forward" | "back"; children: React.ReactNode;
  style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const { motion } = useForegroundMotion();
  const [shown, setShown] = useState({ key: stageKey, node: children });
  const currentKey = useRef(stageKey);
  const latest = useRef({ key: stageKey, node: children });
  const opacity = useAnimatedValue(1), x = useAnimatedValue(0);
  // Keep the latest committed view of the current stage, so leaving it does not briefly restore its initial form.
  // This conditional snapshot follows React's previous-render state pattern; rendered output never reads a ref.
  if (shown.key === stageKey && shown.node !== children) setShown({ key: stageKey, node: children });
  useLayoutEffect(() => {
    latest.current = { key: stageKey, node: children };
  });
  useLayoutEffect(() => {
    let alive = true;
    let entry: (() => void) | undefined;
    let exit: (() => void) | undefined;
    const sign = direction === "forward" ? -1 : 1;
    opacity.stopAnimation(); x.stopAnimation();
    const swap = () => {
      if (!alive) return;
      currentKey.current = latest.current.key;
      setShown(latest.current);
      if (!motion) { opacity.setValue(1); x.setValue(0); return; }
      opacity.setValue(0); x.setValue(sign * 18);
      entry = landRun(Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: motionTimes.enter, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
        Animated.timing(x, { toValue: 0, duration: motionTimes.enter, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
      ]), () => { opacity.setValue(1); x.setValue(0); }, motionTimes.enter);
    };
    if (currentKey.current === stageKey) { opacity.setValue(1); x.setValue(0); }
    else if (!motion) swap();
    else {
      // The next step comes when the old one has left, or soon after its time if that never reports.
      exit = landRun(Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: motionTimes.leave, easing: ease.out, useNativeDriver: native }),
        Animated.timing(x, { toValue: -sign * 10, duration: motionTimes.leave, easing: ease.out, useNativeDriver: native }),
      ]), swap, motionTimes.leave);
    }
    return () => { alive = false; exit?.(); entry?.(); opacity.stopAnimation(); x.stopAnimation(); };
  }, [stageKey, direction, motion, opacity, x]);
  return <Animated.View testID={testID} pointerEvents={shown.key === stageKey ? "auto" : "none"}
    style={[{ alignSelf: "stretch" }, style, { opacity, transform: [{ translateX: x }] }]}>
    {shown.key === stageKey ? children : shown.node}
  </Animated.View>;
}

/** The complete, exact current value stays readable throughout. No invented intermediate monetary figures or
 * rounding away cents; `format` also provides the exact accessible name (including the account's hide setting). */
export function PeerAmount({ value, format, style, testID = "peer-amount-display" }: {
  value: number; format: (value: number) => string; style?: StyleProp<TextStyle>; testID?: string;
}) {
  const { motion } = useForegroundMotion();
  const { prefs } = useContext(UiContext);
  const { width, fontScale = 1 } = useWindowDimensions();
  const text = format(value);
  const base = StyleSheet.flatten(style)?.fontSize || 34;
  const preferenceScale = prefs.font === "large" ? 1.15 : 1;
  // Budget for the narrow sheet's outer/body/card gutters and a neighbouring currency. This initial fit also
  // works on react-native-web, which does not implement adjustsFontSizeToFit. Native keeps that as a last guard.
  // Every digit remains present: large balances get smaller type, never an ellipsis or a compact-money suffix.
  const ems = Array.from(text).reduce((total, c) => total + (/[0-9٠-٩۰-۹]/.test(c) ? 0.6 : /[,.٬٫\s]/.test(c) ? 0.28 : 0.7), 0);
  const budget = Math.max(80, Math.min(width - 96, 664) - 8 - 2.6 * 16 * preferenceScale * fontScale);
  const fitted = Math.min(base, budget / Math.max(1, ems) / (preferenceScale * fontScale));
  const reveal = useAnimatedValue(1);
  const last = useRef(value);
  useEffect(() => {
    reveal.stopAnimation();
    if (!motion || last.current === value) { reveal.setValue(1); last.current = value; return; }
    last.current = value;
    reveal.setValue(0);
    const a = Animated.timing(reveal, { toValue: 1, duration: motionTimes.amount, easing: Easing.out(Easing.cubic), useNativeDriver: native });
    a.start();
    return () => { a.stop(); reveal.stopAnimation(); };
  }, [value, motion, reveal]);
  return <Animated.View style={{ minWidth: 0, maxWidth: "100%", flexShrink: 1, opacity: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }),
    transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [3, 0] }) }] }}>
    <Text testID={testID} accessibilityLabel={text} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} ellipsizeMode="clip"
      style={[{ fontVariant: ["tabular-nums"], fontWeight: "700", textAlign: "right" }, style, { fontSize: fitted }]}>{text}</Text>
  </Animated.View>;
}

/** A quantity/selected-counter pulse changes the drawing, never the touch target or the row's layout. */
export function PeerQuantityPulse({ value, children, style }: { value: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { motion } = useForegroundMotion();
  const scale = useAnimatedValue(1), last = useRef(value);
  useEffect(() => {
    scale.stopAnimation();
    if (!motion || last.current === value) { scale.setValue(1); last.current = value; return; }
    last.current = value;
    const a = Animated.sequence([
      Animated.timing(scale, { toValue: 1.08, duration: 70, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.timing(scale, { toValue: 1, duration: motionTimes.quantity - 70, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
    ]);
    a.start();
    return () => { a.stop(); scale.stopAnimation(); };
  }, [value, motion, scale]);
  return <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>;
}

/** Initials are a visual identifier beside the full recipient name; no long name is put inside a tiny circle. */
export function PeerRecipientMark({ name, selected = false, size = 48 }: { name: string; selected?: boolean; size?: number }) {
  const { colors } = useTheme();
  const { motion } = useForegroundMotion();
  const selection = useAnimatedValue(selected ? 1 : 0);
  useEffect(() => {
    selection.stopAnimation();
    if (!motion) { selection.setValue(selected ? 1 : 0); return; }
    const a = Animated.timing(selection, { toValue: selected ? 1 : 0, duration: motionTimes.recipient, easing: Easing.out(Easing.cubic), useNativeDriver: native });
    a.start();
    return () => { a.stop(); selection.stopAnimation(); };
  }, [selected, motion, selection]);
  const letters = name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] || "").join(" ");
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: selected ? colors.soft : colors.bg,
      borderWidth: 1, borderColor: selected ? colors.primary : colors.border, alignItems: "center", justifyContent: "center" }}>
    <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: colors.primary, fontSize: size * 0.30, fontWeight: "700" }}>{letters || "—"}</Text>
    <Animated.View style={{ position: "absolute", left: -4, bottom: -3, opacity: selection, transform: [{ scale: selection }],
      width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }}>
      <Icon name="check" size={12} color={colors.card} />
    </Animated.View>
  </View>;
}

/** A parcel/cash marker moves right-to-left on send. Waiting only breathes and indicates a path; it never draws a
 * success check. The circle/check is a separate, one-shot 470ms sequence reserved for server-accepted receipts. */
export function PeerTransferMark({ kind, phase, size = 88, testID = "peer-transfer-mark" }: {
  kind: PeerMotionKind; phase: PeerMotionPhase; size?: number; testID?: string;
}) {
  const { colors } = useTheme();
  const { motion } = useForegroundMotion();
  const move = useAnimatedValue(phase === "sent" ? (motion ? 0 : 1) : 0.5), breath = useAnimatedValue(0);
  const circle = useAnimatedValue(phase === "accepted" && !motion ? 1 : 0), tick = useAnimatedValue(phase === "accepted" && !motion ? 1 : 0);
  const width = size * 1.8, height = size + 12;
  const radius = size * 0.33, circumference = 2 * Math.PI * radius;
  const tickLength = size * (Math.hypot(0.11, 0.11) + Math.hypot(0.23, 0.24));
  useEffect(() => {
    move.stopAnimation(); breath.stopAnimation(); circle.stopAnimation(); tick.stopAnimation();
    let a: Animated.CompositeAnimation | undefined;
    if (!motion) {
      move.setValue(phase === "sent" ? 1 : 0.5); breath.setValue(0);
      circle.setValue(phase === "accepted" ? 1 : 0); tick.setValue(phase === "accepted" ? 1 : 0);
      return;
    }
    if (phase === "waiting") {
      move.setValue(0.5); breath.setValue(0);
      a = Animated.loop(Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(breath, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]));
    } else if (phase === "sent") {
      move.setValue(0); breath.setValue(0);
      a = Animated.timing(move, { toValue: 1, duration: motionTimes.send, easing: Easing.inOut(Easing.cubic), useNativeDriver: native });
    } else if (phase === "accepted") {
      circle.setValue(0); tick.setValue(0);
      a = Animated.sequence([
        Animated.timing(circle, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.timing(tick, { toValue: 1, duration: 270, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      ]);
    } else { move.setValue(0.5); breath.setValue(0); }
    a?.start();
    return () => { a?.stop(); move.stopAnimation(); breath.stopAnimation(); circle.stopAnimation(); tick.stopAnimation(); };
  }, [kind, phase, motion, move, breath, circle, tick]);
  const subject = kind === "cash" ? "التحويل المالي" : "المناقلة المخزنية";
  const label = phase === "accepted" ? `تم اعتماد ${subject}` : phase === "sent" ? `أُرسل طلب ${subject} وبانتظار المستلم`
    : phase === "waiting" ? `جارٍ إرسال طلب ${subject}` : subject;
  return <View testID={testID} accessible accessibilityLabel={label} accessibilityState={{ busy: phase === "waiting" }}
    style={{ width, height, alignItems: "center", justifyContent: "center", alignSelf: "center" }}>
    {phase === "accepted" ? <Svg width={width} height={height} accessible={false}>
      <Circle cx={width / 2} cy={height / 2} r={radius + 8} fill={colors.successFill} />
      <AnimatedCircle cx={width / 2} cy={height / 2} r={radius} fill="none" stroke={colors.green} strokeWidth={2.5}
        strokeLinecap="round" strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={circle.interpolate({ inputRange: [0, 1], outputRange: [circumference, 0] })}
        transform={`rotate(-90 ${width / 2} ${height / 2})`} />
      <AnimatedPath d={`M ${width / 2 - size * 0.16} ${height / 2} l ${size * 0.11} ${size * 0.11} l ${size * 0.23} ${-size * 0.24}`}
        fill="none" stroke={colors.green} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={`${tickLength} ${tickLength}`} strokeDashoffset={tick.interpolate({ inputRange: [0, 1], outputRange: [tickLength, 0] })} />
    </Svg> : <>
      <View style={{ position: "absolute", left: size * 0.18, right: size * 0.18, top: height / 2,
        borderTopWidth: 1.5, borderStyle: "dashed", borderColor: colors.field }} />
      {(["right", "left"] as const).map((side) => <View key={side} style={{ position: "absolute", [side]: 0, width: size * 0.54,
        height: size * 0.54, borderRadius: size * 0.20, backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border,
        alignItems: "center", justifyContent: "center" }}><Icon name={side === "right" ? "user" : "inbox"} size={size * 0.22} color={colors.primary} /></View>)}
      <Animated.View style={{ width: size * 0.66, height: size * 0.66, borderRadius: size * 0.23,
        backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.primary, alignItems: "center", justifyContent: "center",
        transform: [
          { translateX: move.interpolate({ inputRange: [0, 1], outputRange: [size * 0.48, -size * 0.48] }) },
          { translateY: breath.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) },
          { rotate: phase === "sent" && kind === "stock" ? move.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["0deg", "-8deg", "0deg"] }) : "0deg" },
        ] }}>
        <Icon name={kind === "cash" ? "cash" : "box"} size={size * 0.32} color={colors.primary} />
      </Animated.View>
      {phase === "sent" && <View style={{ position: "absolute", left: size * 0.18, bottom: 4, width: 24, height: 24,
        borderRadius: 12, backgroundColor: colors.warningFill, alignItems: "center", justifyContent: "center" }}>
        <Icon name="hourglass" size={14} color={colors.warning} />
      </View>}
    </>}
  </View>;
}

/** General wait only. Keep mounted for a fetch/save, then remove on its real resolution; no fake progress timer. */
export function PeerWaiting({ label, detail }: { label: string; detail?: string }) {
  const { s } = useTheme();
  const { foreground } = useForegroundMotion();
  return <View testID="peer-waiting" accessibilityLiveRegion="polite" accessibilityState={{ busy: true }}
    style={{ paddingVertical: 20, gap: 8, alignItems: "center", alignSelf: "stretch" }}>
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AnimatedLogo size={56} mode="wait" once="captain-wait" active={foreground} />
    </View>
    <Text style={{ fontWeight: "700", textAlign: "center" }}>{label}</Text>
    {!!detail && <Text style={[s.muted, { textAlign: "center", maxWidth: 320 }]}>{detail}</Text>}
  </View>;
}

/** A neutral record after send; a final receipt after acceptance. A short rise avoids clipping tall Arabic rows. */
export function PeerReceiptReveal({ kind, accepted, children, testID = "peer-receipt" }: {
  kind: PeerMotionKind; accepted: boolean; children: React.ReactNode; testID?: string;
}) {
  const { colors } = useTheme();
  const { motion } = useForegroundMotion();
  const reveal = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    reveal.stopAnimation();
    if (!motion) { reveal.setValue(1); return; }
    reveal.setValue(0);
    const a = Animated.timing(reveal, { toValue: 1, duration: motionTimes.receipt, easing: Easing.out(Easing.cubic), useNativeDriver: native });
    return landRun(a, () => reveal.setValue(1), motionTimes.receipt);
  }, [accepted, motion, reveal]);
  return <View testID={testID} style={{ gap: 12, alignSelf: "stretch" }}>
    <PeerTransferMark kind={kind} phase={accepted ? "accepted" : "sent"} />
    <Animated.View style={{ opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }],
      borderRadius: 20, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border,
      padding: 16, gap: 12 }}>
      {children}
    </Animated.View>
  </View>;
}

/** At most one calm icon pulse draws attention to an error. Amounts and names never shake. */
export function PeerFailure({ message, onRetry, busy = false }: { message: string; onRetry?: () => void; busy?: boolean }) {
  const { colors } = useTheme();
  const { motion } = useForegroundMotion();
  const emphasis = useAnimatedValue(1);
  useEffect(() => {
    emphasis.stopAnimation();
    if (!motion) { emphasis.setValue(1); return; }
    const a = Animated.sequence([
      Animated.timing(emphasis, { toValue: 1.10, duration: 100, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.timing(emphasis, { toValue: 1, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
    ]);
    a.start();
    return () => { a.stop(); emphasis.stopAnimation(); };
  }, [message, motion, emphasis]);
  return <View testID="peer-error" style={{ padding: 14, borderRadius: 18, backgroundColor: colors.dangerFill, gap: 10 }}>
    <View style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 10 }}>
      <Animated.View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ paddingTop: 4, transform: [{ scale: emphasis }] }}>
        <Icon name="xc" size={20} color={colors.red} />
      </Animated.View>
      <Text accessibilityRole="alert" style={{ color: colors.red, flex: 1 }}>{message}</Text>
    </View>
    {!!onRetry && <Button label={busy ? "جارٍ التحقق…" : "إعادة المحاولة"} icon="refresh" outline disabled={busy} onPress={onRetry} />}
  </View>;
}
