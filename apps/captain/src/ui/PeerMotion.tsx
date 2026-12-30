// The step that takes another's place on a page between captains, and the mark of a person that the cash windows still use.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { L, LeafIcon, landRun, ease, leaf, useLeaf } from "@naturecare/ui";
import { useAnimatedValue } from "./animation";
import { useMotion } from "./primitives";

const native = Platform.OS !== "web";
const motionTimes = { leave: 100, enter: 220 };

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

/** Initials beside the full name; the chosen one shows a check in their place. */
export function PeerRecipientMark({ name, selected = false, size = 48 }: { name: string; selected?: boolean; size?: number }) {
  const c = useLeaf(), letters = name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] || "").join(" ");
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: size, height: size, backgroundColor: selected ? c.tint : c.wash, alignItems: "center", justifyContent: "center" }, leaf("tile")]}>
      {selected ? <LeafIcon name="check" size={size * 0.44} color={c.primary} /> : <L size={size * 0.3} weight={700} color={c.primary} numberOfLines={1} allowFontScaling={false}>{letters || "—"}</L>}
    </View>
  );
}
