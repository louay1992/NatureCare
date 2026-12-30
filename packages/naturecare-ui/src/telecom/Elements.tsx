import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, Image, Pressable, View, type ViewStyle } from "react-native";
import { Text } from "../internal";
import Svg, { Path } from "react-native-svg";
import { useUITheme, useReduceMotion } from "../theme";
import { duration, ease, native } from "../motion";
import { landRun } from "../readableFade";
import type { Service } from "./model";

export const disabledSurface = "rgba(128,128,128,0.12)";
export const row = { flexDirection: "row-reverse", alignItems: "center", gap: 8 } as const;
export const between = { ...row, flexWrap: "wrap", justifyContent: "space-between" } as const;
export const wrap = { ...row, flexWrap: "wrap" } as const;
const paths = {
  check: "M4 12l5 5L20 6",
  cross: "M6 6l12 12M6 18L18 6",
  back: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  undo: "M9 4l-6 6 6 6M4 10h10a7 7 0 0 1 7 7v3",
  arrow: "M20 12H4m7-7-7 7 7 7",
  eye: "M2 12Q12 -4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  hide: "M3 3l18 18M6 7l-4 5q6 9 14 6M10 5q7-1 12 7l-3 4",
  bill: "M5 22V2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2zM9 9h6m-6 4h6",
  phone: "M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2ZM11 18h2",
  wallet: "M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14q0 2 2 2h15V7M21 12h-5a2 2 0 0 0 0 4h5Z",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2",
  refresh: "M3 10a9 9 0 0 1 16-4l2 3m0-5v5h-5M21 14a9 9 0 0 1-16 4l-2-3m0 5v-5h5",
  shield: "M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 12l3 3 5-6",
  plus: "M12 4v16M4 12h16",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6",
};
type Glyph = keyof typeof paths;
export function Icon({ name, color, size = 21 }: { name: Glyph; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={paths[name]} stroke={color} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.85} />
    </Svg>
  );
}
export function Brand({ service, size = 32 }: { service: Service; size?: number }) {
  const logo = service.startsWith("mtn")
    ? require("../../../../apps/marketer/assets/telecom/mtn.webp")
    : require("../../../../apps/marketer/assets/telecom/syriatel.png");
  return (
    <Image
      source={logo}
      resizeMode="contain"
      accessible={false}
      style={{ width: size, height: size * 0.82, borderRadius: 5 }}
    />
  );
}
export function Waves() {
  const t = useUITheme();
  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: 0 }} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 340 100" preserveAspectRatio="none" accessible={false}>
        {Array.from({ length: 18 }, (_, i) => (
          <Path
            key={i}
            d={`M-8 ${26 + i * 4} Q55 ${145 + i * 3} 156 ${64 + i * 3} T360 ${12 + i * 5}`}
            fill="none"
            stroke={t.gold}
            opacity={0.19}
            strokeWidth={0.85}
          />
        ))}
      </Svg>
    </View>
  );
}
export function Label({
  children,
  size = 15,
  bold,
  center,
  color,
  ltr,
  fill,
}: {
  children: ReactNode;
  size?: number;
  bold?: boolean;
  center?: boolean;
  color?: string;
  ltr?: boolean;
  fill?: boolean;
}) {
  const t = useUITheme(),
    n = Math.round(size * (t.textScale ?? 1));
  return (
    <Text
      style={{
        flex: fill ? 1 : undefined,
        flexShrink: 1,
        fontSize: n,
        lineHeight: Math.ceil(n * 1.52),
        fontFamily: bold ? t.font.bold : t.font.regular,
        color: color ?? t.ink,
        writingDirection: ltr ? "ltr" : "rtl",
        textAlign: center ? "center" : ltr ? "left" : "right",
        fontVariant: ["tabular-nums"],
      }}
    >
      {children}
    </Text>
  );
}
export function Reveal({
  children,
  mode = "up",
  style,
}: {
  children: ReactNode;
  mode?: "up" | "forward" | "back" | "pop" | "sheet";
  style?: ViewStyle;
}) {
  const reduce = useReduceMotion(),
    v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    const run = Animated.timing(v, {
      toValue: 1,
      duration: mode === "pop" ? duration.feedback : duration.enter,
      easing: mode === "pop" ? ease.pop : ease.out,
      useNativeDriver: native,
    });
    return landRun(run, () => v.setValue(1), duration.enter);
  }, [v, reduce, mode]);
  const from = mode === "pop" ? 0.82 : mode === "forward" ? -24 : mode === "back" ? 24 : mode === "sheet" ? 70 : 10;
  const pos = v.interpolate({ inputRange: [0, 1], outputRange: [from, mode === "pop" ? 1 : 0] });
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" }),
          transform:
            mode === "pop"
              ? [{ scale: pos }]
              : mode === "up" || mode === "sheet"
                ? [{ translateY: pos }]
                : [{ translateX: pos }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
export function Action({
  title,
  press,
  icon,
  kind = "primary",
  disabled,
  id,
  flex,
  active,
  small,
}: {
  title: string;
  press: () => void;
  icon?: Glyph;
  kind?: "primary" | "secondary" | "bare" | "round" | "hero";
  disabled?: boolean;
  id?: string;
  flex?: boolean;
  active?: boolean;
  small?: boolean;
}) {
  const t = useUITheme(),
    reduced = useReduceMotion();
  const solid = kind === "primary" || active,
    fg = disabled ? t.inkSoft : solid ? t.onBrand : kind === "hero" ? t.onHero : t.brand;
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled, selected: active }}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => ({
        ...row,
        justifyContent: "center",
        minWidth: 44,
        minHeight: small || kind === "round" ? 44 : 52,
        paddingHorizontal: kind === "round" ? 0 : small ? 9 : 13,
        borderRadius: small ? 14 : 28,
        paddingVertical: 5,
        flexGrow: flex ? 1 : 0,
        backgroundColor: disabled
          ? disabledSurface
          : solid
            ? t.brandFill || t.brand
            : kind === "secondary"
              ? t.brandSoft
              : kind === "round" || active === false
                ? t.surface
                : "transparent",
        borderWidth: kind === "round" || active === false ? 1 : 0,
        borderColor: t.frame ?? t.line,
        opacity: pressed ? 0.76 : 1,
        transform: [{ scale: pressed && !reduced ? 0.97 : 1 }],
      })}
    >
      {icon && <Icon name={icon} color={fg} size={small ? 17 : 20} />}
      {kind !== "round" && (
        <Label color={fg} center bold size={small ? 13 : 16}>
          {title}
        </Label>
      )}
    </Pressable>
  );
}
export const amount = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const money = (n: number) => amount(n) + " ل.س";
export function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const t = useUITheme();
  return (
    <View style={between}>
      <Label color={strong ? t.ink : t.inkSoft} bold={strong}>
        {label}
      </Label>
      <Label bold={strong} size={strong ? 19 : 15} ltr>
        {value}
      </Label>
    </View>
  );
}
export function Notice({ text }: { text: string }) {
  const t = useUITheme();
  return (
    <View accessibilityLiveRegion="polite" style={{ padding: 12, borderRadius: 14, backgroundColor: t.warningSoft }}>
      <Label color={t.warning} size={14}>
        {text}
      </Label>
    </View>
  );
}
