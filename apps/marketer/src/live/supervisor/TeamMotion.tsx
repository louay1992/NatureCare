import React, { useEffect, useState } from "react";
import { Animated, AppState, Easing, Platform, View } from "react-native";
import { Gift, Megaphone } from "lucide-react-native";
import { AnimatedLogo } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { useReducedMotionSetting } from "../../design/motion";
import { useCorners, usePalette } from "../../design/Theme";
import { Txt } from "../../design/kit";
import { font, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";

// The kit traces the actual ring, petals, seeds and stem. No forced splash delay.
export function TeamBloom({ size = 46, intro = false }: { size?: number; intro?: boolean }) {
  const reduced = useReducedMotionSetting();
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  return <View aria-hidden pointerEvents="none">
    <AnimatedLogo size={size} mode="wait" variant={intro ? undefined : size <= 24 ? "save" : "fetch"} active={active && !reduced} />
  </View>;
}

export function TeamShortcuts({ board, rewards }: { board: () => void; rewards: () => void }) {
  return <View style={[rtlRow, { flexWrap: "wrap", alignItems: "stretch", gap: space.sm }]}>
    <Shortcut kind="board" open={board} />
    <Shortcut kind="rewards" open={rewards} />
  </View>;
}

function Shortcut({ kind, open }: { kind: "board" | "rewards"; open: () => void }) {
  const board = kind === "board";
  const c = usePalette();
  const corners = useCorners();
  const reduced = useReducedMotionSetting();
  const [phase] = useState(() => new Animated.Value(0));
  const Icon = board ? Megaphone : Gift;
  const label = board ? "إعلانات الفريق" : "المكافآت";
  useEffect(() => {
    phase.setValue(0);
    if (reduced) return;
    const cue = Animated.sequence([
      Animated.delay(board ? 90 : 175),
      Animated.timing(phase, { toValue: 1, duration: 135, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(phase, { toValue: 0, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }),
    ]);
    cue.start();
    return () => cue.stop();
  }, [board, phase, reduced]);
  return <ActionPressable testID={"team-" + kind} accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint={board ? "نشر إعلان ومتابعة عدد القارئات" : "سجل المكافآت وإرسال مكافأة جديدة"}
    onPress={open} style={({ pressed }) => [rtlRow, { flexGrow: 1, flexBasis: 126, minHeight: touch,
      borderRadius: corners.md, backgroundColor: pressed ? c.surfaceAlt : board ? c.brandSoft : c.goldSoft,
      justifyContent: "center", gap: space.sm, padding: space.sm }]}>
    <Animated.View style={{ transform: board ? [{ rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-16deg"] }) }]
      : [{ translateY: Animated.multiply(phase, -4) }] }}>
      <Icon color={board ? c.brand : c.goldInk} size={19} aria-hidden />
    </Animated.View>
    <Txt kind="small" style={{ flexShrink: 1, fontFamily: font.bold, color: board ? c.brand : c.goldInk }}>{label}</Txt>
  </ActionPressable>;
}
