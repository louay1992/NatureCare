// − ٢ +: how many. Plus is on the right, where the hand and the eye start in Arabic; each end is a full 44-point target
// and the figure between them never moves them. `min` 0: the last − takes the product out (it can be brought back).
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, type ViewStyle } from "react-native";
import { Minus, Plus } from "lucide-react-native";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { arDigits } from "./format";
import { leaf, round } from "./identity";
import { PressIcon, T, rtlRow } from "./ui";

export function QtyStepper({ qty, min = 1, max, name, set, testID, size = 44, style }: {
  qty: number; min?: 0 | 1; max: number; name: string; set: (qty: number) => void; testID?: string; size?: number; style?: ViewStyle;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // The figure ticks a few points the way it changed, as the kit's CountStepper does, from wherever the last tick left it.
  const [tick] = useState(() => new Animated.Value(0));
  const was = useRef(qty);
  useEffect(() => {
    const before = was.current;
    was.current = qty;
    if (before === qty || reduced) return;
    tick.setValue(qty > before ? 5 : -5);
    return landRun(Animated.timing(tick, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native }), () => tick.setValue(0), duration.press);
  }, [qty, reduced, tick]);
  const end = (label: string, to: number, Icon: typeof Plus, disabled: boolean, id: string) => (
    <Pressable onPress={() => set(to)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} testID={testID && `${testID}-${id}`}
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.35 : 1 }}>
      {({ pressed }) => <PressIcon pressed={pressed} to={0.78}><Icon size={19} strokeWidth={2.4} color={theme.brand} /></PressIcon>}
    </Pressable>
  );
  return (
    <View style={[rtlRow, { height: size, justifyContent: "space-between", backgroundColor: theme.brandSoft, ...leaf(round.button) }, style]} testID={testID}>
      {end(qty >= max ? `أقصى عدد من ${name}: ${max}` : `زد عدد ${name}`, qty + 1, Plus, qty >= max, "plus")}
      <View accessibilityLiveRegion="polite" accessibilityLabel={`${qty} من ${name}`} style={{ minWidth: 28 }} testID={testID && `${testID}-value`}>
        <Animated.View style={{ opacity: tick.interpolate({ inputRange: [-5, 0, 5], outputRange: [0.5, 1, 0.5] }), transform: [{ translateY: tick }] }}>
          <T size={17} bold center color={theme.brand} style={{ fontVariant: ["tabular-nums"] }}>{arDigits(String(qty))}</T>
        </Animated.View>
      </View>
      {end(qty > min + (min ? 0 : 1) ? `أنقص عدد ${name}` : min ? `أقل عدد من ${name}` : `أزل ${name} من السلة`, qty - 1, Minus, qty <= min, "minus")}
    </View>
  );
}
