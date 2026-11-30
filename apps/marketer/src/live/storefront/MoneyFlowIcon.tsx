import React from "react";
import { ArrowDownLeft, ArrowUpRight, CircleMinus, Clock3, Gift, RotateCcw } from "lucide-react-native";
import Animated, { ReduceMotion, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { usePalette } from "../../design/Theme";
import { walletFlow } from "./walletFlow";
import type { WalletRecord } from "./walletRecords";

const icons = { in: ArrowDownLeft, out: ArrowUpRight, held: Clock3, release: RotateCcw, reward: Gift, return: RotateCcw, neutral: CircleMinus };
export function MoneyFlowIcon({ row, pressed }: { row: WalletRecord; pressed: boolean }) {
  const color = usePalette(), flow = walletFlow(row);
  const ink = flow.tone === "soft" ? color.inkSoft : color[flow.tone];
  const backgroundColor = flow.tone === "soft" ? color.surfaceAlt : color[`${flow.tone}Soft`];
  const style = useAnimatedStyle(() => {
    const config = { duration: 180, reduceMotion: ReduceMotion.System };
    const vector = flow.direction === "out" ? -1 : 1;
    return { transform: [{ scale: withTiming(pressed ? 0.9 : 1, config) },
      { translateY: withTiming(pressed ? vector * 3 : 0, config) },
      { rotate: withTiming(pressed && flow.direction === "released" ? "-28deg" : "0deg", config) }] };
  }, [pressed, flow.direction]);
  const Icon = icons[flow.icon];
  return <Animated.View accessible={false} pointerEvents="none" style={[{ width: 44, height: 44, borderRadius: 15, backgroundColor, alignItems: "center", justifyContent: "center" }, style]}>
    <Icon size={23} color={ink} strokeWidth={1.7} />
  </Animated.View>;
}
