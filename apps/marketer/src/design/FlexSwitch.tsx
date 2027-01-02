import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, type SwitchProps } from "react-native";
import Animated, { interpolateColor, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence } from "react-native-reanimated";
import { Check, Minus } from "lucide-react-native";
import { usePalette } from "./Theme";
import { timing } from "./motion";
import { shadow, touch } from "./tokens";
import { useIconStyle } from "./icons/runtime";
import { SwitchMark } from "./icons/SupportIcons";
import { useSound } from "../sound/SoundProvider";

// Arabic switches read like the phone's own Arabic settings: «on» puts the knob on the left, «off» on the right (owner
// item O-1, applied by default). One constant, so the old direction is a one-line change back.
export const MIRROR_SWITCHES = true;

type Props = Pick<SwitchProps, "value" | "onValueChange" | "disabled" | "accessibilityLabel" | "accessibilityState" | "trackColor" | "testID">;

// The owner of the setting commits its value. Cancelling device verification therefore leaves
// both the displayed switch and its accessible state unchanged; animation never commits a setting.
export function FlexSwitch({ value = false, onValueChange, disabled = false, accessibilityLabel, accessibilityState, trackColor, testID }: Props) {
  const color = usePalette();
  // «متحرّك وتفاعلي»: the knob's mark is the family's (the check is drawn when it turns on); classic keeps lucide's.
  const animatedMark = useIconStyle() === "animated";
  const [focused, setFocused] = useState(false);
  const sound = useSound();
  // Her flip sounds (on rises, off falls); a value the screen sets on its own stays silent.
  const flip = () => { sound(value ? "toggle_off" : "toggle_on"); onValueChange?.(!value); };
  const position = useSharedValue(value ? 1 : 0);
  const stretch = useSharedValue(0);
  useEffect(() => {
    position.set(timing(value ? 1 : 0, 280));
    stretch.set(withSequence(ReduceMotion.System, timing(1, 76), timing(-.41, 146), timing(0, 125)));
  }, [position, stretch, value]);
  const knob = useAnimatedStyle(() => {
    const travel = MIRROR_SWITCHES ? 1 - position.get() : position.get();
    return { transform: [{ translateX: 3 + 24 * travel }, { scaleX: 1 + stretch.get() * 0.17 }, { scaleY: 1 - stretch.get() * 0.09 }] };
  });
  const offColor = typeof trackColor?.false === "string" ? trackColor.false : color.surfaceAlt;
  const onColor = typeof trackColor?.true === "string" ? trackColor.true : color.brand;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(position.get(), [0, 1], [offColor, onColor]) }));
  // React Native Web's PressResponder handles Enter, but reserves Space for button roles.
  const onKeyDown: React.ComponentProps<typeof Pressable>["onKeyDown"] = (event) => {
    const { key, repeat } = event.nativeEvent;
    if (key !== " " && key !== "Spacebar") return;
    event.preventDefault();
    if (!disabled && !repeat) flip();
  };
  const keyboard = Platform.OS === "web" ? { onKeyDown } : {};
  return <Pressable {...keyboard} testID={testID} accessibilityRole="switch" accessibilityLabel={accessibilityLabel} aria-checked={value}
    accessibilityState={{ ...accessibilityState, checked: value, disabled }} disabled={disabled}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onPress={flip}
    style={({ pressed }) => [styles.target, focused && { borderColor: color.brand }, (pressed || disabled) && styles.dimmed]}>
    <Animated.View pointerEvents="none" style={[styles.track, track, { borderColor: value ? trackColor?.true ?? color.brand : color.fieldLine }]}>
      <Animated.View style={[styles.knob, { backgroundColor: color.surface, borderWidth: 1, borderColor: color.fieldLine }, knob]}>
        {animatedMark ? <SwitchMark on={value} color={color.brand} offColor={color.inkSoft} />
          : value ? <Check size={13} color={color.brand} strokeWidth={2.5} /> : <Minus size={12} color={color.inkSoft} />}
      </Animated.View>
    </Animated.View>
  </Pressable>;
}

const styles = StyleSheet.create({
  target: { width: 64, minHeight: touch, borderWidth: 2, borderColor: "transparent", borderRadius: 22,
    alignItems: "center", justifyContent: "center", flexShrink: 0 },
  // The track keeps its own left-to-right coordinates; the knob's travel is mirrored above, not by the layout direction.
  track: { width: 58, height: 34, borderWidth: 1, borderRadius: 18, direction: "ltr" },
  knob: { position: "absolute", left: 0, top: 3, width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", ...shadow.knob },
  dimmed: { opacity: 0.5 },
});
