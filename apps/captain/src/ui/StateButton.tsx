import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View } from "react-native";
import { AnimatedLogo } from "@naturecare/ui";
import * as Haptics from "expo-haptics";
import { Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";

const native = Platform.OS !== "web";
export type ButtonState = "idle" | "saving" | "success" | "error";

/**
 * One button for every save in 3.4: instant press feedback, then saving → success (after the server confirmed) or a
 * short shake on failure. The width never changes, the label and icon cross-fade, and a second tap while saving is
 * ignored. Reduced motion gets the same states without movement.
 */
export function StateButton({
  label, savingLabel = "جارٍ الحفظ…", doneLabel = "تم", icon, onPress, before, disabled, outline, danger, testID,
}: {
  label: string;
  savingLabel?: string;
  doneLabel?: string;
  icon?: string;
  /** Resolves when the server accepted; throws to show the failure state. */
  onPress: () => Promise<unknown>;
  /** Asked first: false leaves the button as it is (a question opened instead). */
  before?: () => boolean;
  disabled?: boolean;
  outline?: boolean;
  danger?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const [state, setState] = useState<ButtonState>("idle");
  const flight = useRef(false);
  const press = useAnimatedValue(1), shake = useAnimatedValue(0), check = useAnimatedValue(0);
  const alive = useRef(true);
  const reset = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; if (reset.current) clearTimeout(reset.current); };
  }, []);
  useEffect(()=>{
    if(!motion){press.setValue(1); shake.setValue(0); check.setValue(1);}
  },[motion,press,shake,check]);
  // An outlined button stays light whatever its tone; danger then colours only its border and text.
  const fill = outline ? colors.soft : danger ? colors.dangerAction : colors.action;
  const ink = outline ? (danger ? colors.red : colors.primary) : "#fff";
  const run = async () => {
    if (flight.current || disabled || before?.() === false) return;
    if (reset.current) clearTimeout(reset.current);
    shake.setValue(0);
    flight.current = true;
    setState("saving");
    try {
      await onPress();
      if (!alive.current) return;
      setState("success");
      check.setValue(0);
      if (motion) Animated.spring(check, { toValue: 1, speed: 18, bounciness: 12, useNativeDriver: native }).start();
      else check.setValue(1);
      if (native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      AccessibilityInfo.announceForAccessibility?.(doneLabel);
      reset.current = setTimeout(() => alive.current && setState("idle"), 1400);
    } catch {
      if (!alive.current) return;
      setState("error");
      if (motion)
        Animated.sequence([-6, 6, -4, 4, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 55, easing: Easing.linear, useNativeDriver: native }))).start();
      if (native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      reset.current = setTimeout(() => alive.current && setState("idle"), 1600);
    } finally {
      flight.current = false;
    }
  };
  const text = state === "saving" ? savingLabel : state === "success" ? doneLabel : state === "error" ? "تعذّر — أعد المحاولة" : label;
  return (
    <Animated.View style={{ transform: [{ scale: press }, { translateX: shake }], alignSelf: "stretch" }}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityLiveRegion="polite"
        accessibilityState={{ disabled: !!disabled || state === "saving", busy: state === "saving" }}
        disabled={disabled || state==="saving"}
        onPressIn={() => motion && Animated.timing(press, { toValue: 0.96, duration: 90, useNativeDriver: native }).start()}
        onPressOut={() => motion && Animated.spring(press, { toValue: 1, speed: 30, bounciness: 8, useNativeDriver: native }).start()}
        onPress={() => void run()}
        style={{
          minHeight: 52, borderRadius: 26, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8,
          paddingHorizontal: 18, backgroundColor: state === "success" ? colors.action : state === "error" ? colors.dangerAction : fill,
          borderWidth: outline ? 1 : 0, borderColor: danger ? colors.red : colors.border, opacity: disabled ? 0.5 : 1,
        }}
      >
        <View style={{ width: 20, alignItems: "center" }}>
          {state === "saving" ? (
            <AnimatedLogo variant="save" active={motion} size={20} label={savingLabel} />
          ) : state === "success" ? (
            <Animated.View style={{ transform: [{ scale: check }] }}><Icon name="checkc" size={20} color="#fff" /></Animated.View>
          ) : state === "error" ? (
            <Icon name="xc" size={20} color="#fff" />
          ) : icon ? (
            <Icon name={icon} size={20} color={ink} />
          ) : null}
        </View>
        <Text numberOfLines={1} style={{ fontWeight: "700", fontSize: 16, color: state === "idle" ? ink : "#fff", flexShrink: 1 }}>{text}</Text>
      </Pressable>
    </Animated.View>
  );
}
