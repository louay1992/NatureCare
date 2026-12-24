// An on/off switch, as the phones' own Arabic settings read it: «on» puts the knob on the left, «off» on the right (the
// owner's item O-1, as the marketer app's FlexSwitch). First used by the customer store's notifications row («طلباتي»).
// The knob slides on ease.out over duration.enter and its check draws in with it; the track's brand colour fades up
// beneath. While a step is under way (`busy`: the browser's question, the server saving) the knob breathes, the one loop,
// since it means waiting. Reduced motion: every change lands at once and nothing breathes.
//
// Without `onChange` it is only drawn (accessible={false}): the row around it is the switch, with its role and state.
import React, { useEffect, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { touch } from "./internal";
import { duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { useReduceMotion, useUITheme } from "./theme";

export const toggleSize = { width: 52, height: 32, knob: 26, inset: 3 } as const;

export function Toggle({ value, onChange, disabled, busy, label, testID }: {
  value: boolean; onChange?: (next: boolean) => void; disabled?: boolean; busy?: boolean; label?: string; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [position] = useState(() => new Animated.Value(value ? 1 : 0));
  const [breath] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) { position.stopAnimation(); position.setValue(value ? 1 : 0); return; }
    const to = value ? 1 : 0;
    const run = Animated.timing(position, { toValue: to, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    // Always ends on the state, even when the phone loses the animation.
    return landRun(run, () => position.setValue(to), duration.enter);
  }, [value, reduced, position]);
  useEffect(() => {
    if (!busy || reduced) { breath.stopAnimation(); breath.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 0.45, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
      Animated.timing(breath, { toValue: 1, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
    ]));
    loop.start();
    return () => { loop.stop(); breath.setValue(1); };
  }, [busy, reduced, breath]);
  const { width, height, knob, inset } = toggleSize;
  // Off: the knob at the right end; on: at the left end (the track keeps its own left-to-right coordinates).
  const travel = position.interpolate({ inputRange: [0, 1], outputRange: [width - knob - inset - 2, inset] });
  const drawn = (
    <View pointerEvents="none" style={{ width, height, borderRadius: height / 2, borderWidth: 1, direction: "ltr",
      borderColor: value ? theme.brandFill ?? theme.brand : theme.fieldLine ?? theme.inkSoft, backgroundColor: theme.surfaceAlt, overflow: "hidden",
      opacity: disabled && !busy ? 0.5 : 1 }}>
      <Animated.View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.brandFill ?? theme.brand, opacity: position }} />
      <Animated.View style={{ position: "absolute", top: inset - 1, left: 0, width: knob, height: knob, borderRadius: knob / 2,
        backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", opacity: breath, transform: [{ translateX: travel }],
        shadowColor: "#08200f", shadowOpacity: 0.18, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }}>
        <Animated.View style={{ opacity: position }}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
            <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={theme.brandFill ?? theme.brand} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
  if (!onChange) return <View accessible={false} importantForAccessibility="no-hide-descendants" testID={testID}>{drawn}</View>;
  const flip = () => { if (!disabled && !busy) onChange(!value); };
  // React Native Web's press responder answers Enter, but keeps Space for buttons only.
  const keyboard = Platform.OS === "web" ? { onKeyDown: (event: { nativeEvent: { key: string; repeat?: boolean }; preventDefault: () => void }) => {
    if (event.nativeEvent.key !== " " && event.nativeEvent.key !== "Spacebar") return;
    event.preventDefault();
    if (!event.nativeEvent.repeat) flip();
  } } : {};
  return (
    <Pressable {...keyboard} onPress={flip} disabled={disabled} testID={testID} accessibilityRole="switch" accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled, busy: !!busy }} aria-checked={value} hitSlop={6}
      style={({ pressed }) => ({ minWidth: touch, minHeight: touch, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}>
      {drawn}
    </Pressable>
  );
}
