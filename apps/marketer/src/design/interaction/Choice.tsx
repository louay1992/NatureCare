import React, { useState } from "react";
import { View, Pressable, useWindowDimensions } from "react-native";
import { usePalette } from "../Theme";
import { Txt } from "../kit";
import Animated, { useAnimatedStyle, withTiming, Easing } from "react-native-reanimated";
import { useReducedMotionSetting } from "../motion";
export type ChoiceProps<K extends string> = {
  value: K;
  options: readonly { key: K; label: string }[];
  onChange: (key: K) => void;
  disabled?: boolean;
  prefix: string;
  title: string;
};
export function Choice<K extends string>({ value, options, onChange, disabled, prefix, title }: ChoiceProps<K>) {
  const c = usePalette(),
    reduce = useReducedMotionSetting();
  const [frames, setFrames] = useState<Record<string, { x: number; y: number; width: number; height: number }>>({});
  const { width, fontScale } = useWindowDimensions();
  const box = frames[value];
  const style = useAnimatedStyle(() => {
    const t = (v: number) => (reduce ? v : withTiming(v, { duration: 315, easing: Easing.bezier(0.15, 0.83, 0.26, 1.05) }));
    return {
      width: t(box?.width ?? 0),
      height: t(box?.height ?? 0),
      transform: [{ translateX: t(box?.x ?? 0) }, { translateY: t(box?.y ?? 0) }],
    };
  });
  return (
    <View
      accessibilityLabel={title}
      testID={prefix + "-controls"}
      style={{
        padding: 4,
        borderRadius: 17,
        backgroundColor: c.brandSoft,
        flexDirection: "row-reverse",
        flexWrap: "wrap",
        gap: 3,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", top: 0, left: 0, backgroundColor: c.brand, borderRadius: 14 }, style]}
      />
      {options.map(({ key, label }) => (
        <Pressable
          accessibilityRole="button"
          key={key}
          disabled={disabled}
          accessibilityState={{ selected: key === value, disabled: !!disabled }}
          onLayout={({ nativeEvent: { layout: b } }) =>
            setFrames((old) => {
              const a = old[key];
              return a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
                ? old
                : { ...old, [key]: b };
            })
          }
          testID={prefix + "-" + key}
          onPress={() => onChange(key)}
          style={({ pressed }) => ({
            flexGrow: 1,
            flexBasis: width / fontScale < 360 && options.length > 3 ? "45%" : 0,
            minHeight: 44,
            paddingVertical: 5,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 14,
            opacity: pressed || disabled ? 0.7 : 1,
            backgroundColor: key === value && !box ? c.brand : undefined,
          })}
        >
          <Txt kind="small" style={{ textAlign: "center", color: key === value ? c.onBrand : c.brand }}>
            {label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}
