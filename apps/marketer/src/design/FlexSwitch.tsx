import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View, type SwitchProps } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "./Theme";
import { timing } from "./motion";
import { touch } from "./tokens";

type Props = Pick<SwitchProps, "value" | "onValueChange" | "disabled" | "accessibilityLabel" | "accessibilityState" | "trackColor">;

// The owner of the setting commits its value. Cancelling device verification therefore leaves
// both the displayed switch and its accessible state unchanged; animation never commits a setting.
export function FlexSwitch({ value = false, onValueChange, disabled = false, accessibilityLabel, accessibilityState, trackColor }: Props) {
  const color = usePalette();
  const [focused, setFocused] = useState(false);
  const position = useSharedValue(value ? 1 : 0);
  useEffect(() => { position.set(timing(value ? 1 : 0, 200)); }, [position, value]);
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: 3 + 22 * position.get() }, { scaleX: 1 + Math.sin(Math.PI * position.get()) * 0.3 }],
  }));
  // React Native Web's PressResponder handles Enter, but reserves Space for button roles.
  const onKeyDown: React.ComponentProps<typeof Pressable>["onKeyDown"] = (event) => {
    const { key, repeat } = event.nativeEvent;
    if (key !== " " && key !== "Spacebar") return;
    event.preventDefault();
    if (!disabled && !repeat) onValueChange?.(!value);
  };
  const keyboard = Platform.OS === "web" ? { onKeyDown } : {};
  return <Pressable {...keyboard} accessibilityRole="switch" accessibilityLabel={accessibilityLabel} aria-checked={value}
    accessibilityState={{ ...accessibilityState, checked: value, disabled }} disabled={disabled}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onPress={() => onValueChange?.(!value)}
    style={({ pressed }) => [styles.target, focused && { borderColor: color.brand }, (pressed || disabled) && styles.dimmed]}>
    <View pointerEvents="none" style={[styles.track, { backgroundColor: value ? trackColor?.true ?? color.brand : trackColor?.false ?? color.surfaceAlt,
      borderColor: value ? trackColor?.true ?? color.brand : color.fieldLine }]}>
      <Animated.View style={[styles.knob, { backgroundColor: value ? color.onBrand : color.ink }, knob]} />
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  target: { width: 56, minHeight: touch, borderWidth: 2, borderColor: "transparent", borderRadius: 18,
    alignItems: "center", justifyContent: "center", flexShrink: 0 },
  track: { width: 52, height: 30, borderWidth: 1, borderRadius: 15, direction: "ltr" },
  knob: { position: "absolute", left: -1, top: 2, width: 24, height: 24, borderRadius: 12 },
  dimmed: { opacity: 0.5 },
});
