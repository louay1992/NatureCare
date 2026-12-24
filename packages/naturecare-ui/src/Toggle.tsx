// The kit's flexible on/off switch (the references' «flexible switch»), first used by the customer store's notifications
// row («طلباتي»); the marketer app's FlexSwitch can move here later. Arabic switches read as the phones' own Arabic
// settings: «on» puts the knob on the left (the owner's item O-1, SWITCH_ON_LEFT).
// Motion: the knob slides on ease.out over duration.enter, and stretches mid-way (wider and flatter for 85 ms, back over
// 230 ms, as FlexSwitch does); the track's brand colour fades up beneath, the knob's check shows and its off mark fades
// out with it (by opacity). While a step is under way (`busy`: the browser's question, the server saving) the knob
// breathes, the one loop, since it means waiting. Reduced motion: every change lands at once, no stretch, no breathing.
// Interactive, it has a 48-point target and its own focus ring. Without `onChange` it is only drawn (accessible={false}):
// the row around it is the switch, with its role, state and focus ring.
import React, { useEffect, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { useReduceMotion, useUITheme } from "./theme";

/** The owner's item O-1: in Arabic, «on» puts the knob on the left. One constant, shared by the kit's switches. */
export const SWITCH_ON_LEFT = true;
export const toggleSize = { width: 52, height: 32, knob: 26, inset: 3, target: 48 } as const;
/** The knob's stretch as it travels (FlexSwitch's timing). */
export const toggleStretch = { grow: 85, settle: 230 } as const;

export function Toggle({ value, onChange, disabled, busy, label, testID }: {
  value: boolean; onChange?: (next: boolean) => void; disabled?: boolean; busy?: boolean; label?: string; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [position] = useState(() => new Animated.Value(value ? 1 : 0));
  const [stretch] = useState(() => new Animated.Value(0));
  const [breath] = useState(() => new Animated.Value(1));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const to = value ? 1 : 0;
    if (reduced) { position.stopAnimation(); position.setValue(to); stretch.setValue(0); return; }
    const run = Animated.parallel([
      Animated.timing(position, { toValue: to, duration: duration.enter, easing: ease.out, useNativeDriver: native }),
      Animated.sequence([
        Animated.timing(stretch, { toValue: 1, duration: toggleStretch.grow, easing: ease.out, useNativeDriver: native }),
        Animated.timing(stretch, { toValue: 0, duration: toggleStretch.settle, easing: ease.out, useNativeDriver: native }),
      ]),
    ]);
    // Always ends on the state, even when the phone loses the animation.
    return landRun(run, () => { position.setValue(to); stretch.setValue(0); }, Math.max(duration.enter, toggleStretch.grow + toggleStretch.settle));
  }, [value, reduced, position, stretch]);
  useEffect(() => {
    if (!busy || reduced) { breath.stopAnimation(); breath.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 0.45, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
      Animated.timing(breath, { toValue: 1, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
    ]));
    loop.start();
    return () => { loop.stop(); breath.setValue(1); };
  }, [busy, reduced, breath]);
  const { width, height, knob, inset, target } = toggleSize;
  // The track keeps its own left-to-right coordinates; which end means «on» is SWITCH_ON_LEFT's.
  const left = inset, right = width - knob - inset - 2;
  const travel = position.interpolate({ inputRange: [0, 1], outputRange: SWITCH_ON_LEFT ? [right, left] : [left, right] });
  const fill = theme.brandFill ?? theme.brand;
  const drawn = (
    <View pointerEvents="none" style={{ padding: 2, borderRadius: height / 2 + 4, borderWidth: 2, borderColor: focused ? theme.brand : "transparent" }}>
      <View style={{ width, height, borderRadius: height / 2, borderWidth: 1, direction: "ltr",
        borderColor: value ? fill : theme.fieldLine ?? theme.inkSoft, backgroundColor: theme.surfaceAlt, overflow: "hidden",
        opacity: disabled && !busy ? 0.5 : 1 }}>
        <Animated.View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: fill, opacity: position }} />
        <Animated.View style={{ position: "absolute", top: inset - 1, left: 0, width: knob, height: knob, borderRadius: knob / 2,
          backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", opacity: breath,
          transform: [{ translateX: travel },
            { scaleX: stretch.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) },
            { scaleY: stretch.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }) }],
          shadowColor: "#08200f", shadowOpacity: 0.18, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }}>
          {/* On: a check; off: a short dash, so the state never rests on colour alone. */}
          <Animated.View style={{ position: "absolute", opacity: position }}>
            <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
              <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={fill} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Animated.View>
          <Animated.View style={{ position: "absolute", opacity: position.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
            <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
              <Path d="M7 12h10" stroke={theme.inkSoft} strokeWidth={3} strokeLinecap="round" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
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
      accessibilityState={{ checked: value, disabled: !!disabled, busy: !!busy }} aria-checked={value}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => ({ minWidth: target, minHeight: target, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1,
        outlineWidth: 0 } as object)}>
      {drawn}
    </Pressable>
  );
}
