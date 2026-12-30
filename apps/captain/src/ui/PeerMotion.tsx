// The step that takes another's place on a page between captains, and the mark of a person that the cash windows still use.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { landRun, ease } from "@naturecare/ui";
import { useAnimatedValue } from "./animation";
import { Icon, Text, useMotion, useTheme } from "./primitives";

const native = Platform.OS !== "web";
const motionTimes = { leave: 100, enter: 220, recipient: 180 };

/** Nothing plays while the app is in the background. */
function useForegroundMotion() {
  const motion = useMotion();
  const [foreground, setForeground] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  return { motion: motion && foreground };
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
      width: 20, height: 20, borderRadius: 10, backgroundColor: colors.action, alignItems: "center", justifyContent: "center" }}>
      <Icon name="check" size={12} color="#fff" />
    </Animated.View>
  </View>;
}
