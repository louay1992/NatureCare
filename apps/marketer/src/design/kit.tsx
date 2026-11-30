import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { CheckCircle2, Eye, EyeOff, Send, type LucideIcon } from "lucide-react-native";
import { MotionIcon } from "./MotionIcon";
import { ToggleIcon } from "./StateIcon";
import { font, radius, scale, shadow, space, touch, type TypeRole } from "./tokens";
import { usePalette, themedStyles } from "./Theme";
import { timing } from "./motion";

// ---- Text -------------------------------------------------------------------------------------------------
export function Txt({
  kind = "body",
  tone = "ink",
  style,
  children,
  ...rest
}: {
  kind?: TypeRole;
  tone?: "ink" | "soft" | "faint" | "brand" | "onBrand" | "onHero" | "gold" | "danger" | "success" | "warning";
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
} & Omit<React.ComponentProps<typeof Text>, "style" | "children">) {
  const color = usePalette();
  const t = scale[kind];
  const c = {
    ink: color.ink,
    soft: color.inkSoft,
    faint: color.inkFaint,
    brand: color.brand,
    onBrand: color.onBrand,
    onHero: color.onHero,
    gold: color.goldInk,
    danger: color.danger,
    success: color.success,
    warning: color.warning,
  }[tone];
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        {
          fontFamily: t.weight === "bold" ? font.bold : font.regular,
          fontSize: t.size,
          lineHeight: t.line,
          color: c,
          textAlign: "right",
          writingDirection: "rtl",
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

// ---- Button -----------------------------------------------------------------------------------------------
type Variant = "primary" | "secondary" | "ghost" | "danger";
const useLook = themedStyles<Record<Variant, { bg: string; fg: string; border: string }>>((color) => ({
  primary: { bg: color.brand, fg: color.onBrand, border: color.brand },
  secondary: { bg: color.brandSoft, fg: color.brand, border: color.brandSoft },
  ghost: { bg: "transparent", fg: color.brand, border: color.lineStrong },
  danger: { bg: color.dangerSoft, fg: color.danger, border: color.dangerSoft },
}));
export function Button({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  small = false,
  style,
  hint,
  send = false,
}: {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  hint?: string;
  send?: boolean;
}) {
  const color = usePalette();
  const look = useLook();
  const scale = useSharedValue(1);
  const launch = useSharedValue(0);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const flight = useAnimatedStyle(() => ({
    transform: [{ translateX: -17 * launch.value }, { translateY: -9 * launch.value }, { scaleX: -1 }],
    opacity: 1 - launch.value,
  }));
  const trail = useAnimatedStyle(() => ({ width: `${100 * launch.value}%`, opacity: launch.value * 0.22 }));
  useEffect(() => {
    if (send) launch.set(timing(loading ? 1 : 0, loading ? 360 : 140));
  }, [send, loading, launch]);
  const l = look[variant];
  const off = disabled || loading;
  return (
    <Animated.View style={[press, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={hint}
        accessibilityState={{ disabled: off, busy: loading }}
        disabled={off}
        onPressIn={() => scale.set(timing(0.97, 90))}
        onPressOut={() => scale.set(timing(1, 140))}
        onPress={() => {
          void Haptics.selectionAsync().catch(() => {});
          onPress();
        }}
        style={{
          minHeight: touch,
          paddingHorizontal: small ? space.md : space.lg,
          paddingVertical: space.xs,
          borderRadius: variant === "primary" || send ? radius.pill : radius.md,
          overflow: send ? "hidden" : "visible",
          backgroundColor: l.bg,
          borderWidth: 1,
          borderColor: l.border,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row-reverse",
          gap: space.sm,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        {send && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { left: undefined, backgroundColor: color.goldSoft }, trail]} />}
        {loading && <ActivityIndicator color={l.fg} size="small" />}
        <Text
          maxFontSizeMultiplier={1.5}
          style={{ fontFamily: font.bold, fontSize: small ? 14 : 17, lineHeight: 26, color: l.fg, textAlign: "center", flexShrink: 1 }}
        >
          {send && loading ? "جارٍ الإرسال…" : title}
        </Text>
        {send && <Animated.View pointerEvents="none" style={flight}><Send size={18} color={l.fg} /></Animated.View>}
      </Pressable>
    </Animated.View>
  );
}

// ---- Field ------------------------------------------------------------------------------------------------
export function Field({
  label,
  error,
  hint,
  password = false,
  ltr = false,
  ...props
}: TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
  password?: boolean;
  // Phone numbers and codes read left to right even inside an RTL form.
  ltr?: boolean;
}) {
  const color = usePalette();
  const [shown, setShown] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <Txt kind="small" tone="soft">
        {label}
      </Txt>
      <View
        style={{
          flexDirection: "row-reverse",
          alignItems: "center",
          minHeight: touch + 4,
          borderRadius: radius.md,
          borderWidth: focus || error ? 2 : 1,
          borderColor: error ? color.danger : focus ? color.brand : color.fieldLine,
          backgroundColor: color.surface,
          paddingHorizontal: space.md,
        }}
      >
        <TextInput
          {...props}
          accessibilityLabel={label}
          secureTextEntry={password && !shown}
          placeholderTextColor={color.inkFaint}
          onFocus={(e) => {
            setFocus(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            props.onBlur?.(e);
          }}
          maxFontSizeMultiplier={1.6}
          style={[
            {
              flex: 1,
              minWidth: 0,
              // The Arabic face has no Latin letters; codes and phone numbers use the system face.
              fontFamily: ltr ? undefined : font.regular,
              fontSize: 16,
              color: color.ink,
              paddingVertical: space.sm,
              textAlign: ltr ? "left" : "right",
              writingDirection: ltr ? "ltr" : "rtl",
            },
            props.multiline && { minHeight: 84, textAlignVertical: "top" },
          ]}
        />
        {password && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
            hitSlop={8}
            onPress={() => setShown((v) => !v)}
            style={{ minHeight: touch, minWidth: touch, justifyContent: "center", alignItems: "center" }}
          >
            <ToggleIcon first={Eye} second={EyeOff} active={shown} color={color.brand} size={17} />
            <Txt kind="small" tone="brand" style={{ textAlign: "center" }}>
              {shown ? "إخفاء" : "إظهار"}
            </Txt>
          </Pressable>
        )}
      </View>
      {!!error && (
        <Animated.View entering={FadeIn.duration(140).reduceMotion(ReduceMotion.System)}>
          <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {error}
          </Txt>
        </Animated.View>
      )}
      {!error && !!hint && (
        <Txt kind="caption" tone="faint">
          {hint}
        </Txt>
      )}
    </View>
  );
}

// ---- Surfaces ---------------------------------------------------------------------------------------------
export function Card({
  children,
  style,
  tone = "plain",
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: "plain" | "brand" | "gold";
}) {
  const color = usePalette();
  const bg = tone === "brand" ? color.brand : tone === "gold" ? color.goldSoft : color.surface;
  return (
    <View
      style={[
        {
          backgroundColor: bg,
          borderRadius: radius.lg,
          padding: space.lg,
          gap: space.sm,
          borderWidth: tone === "plain" ? 1 : 0,
          borderColor: color.line,
        },
        tone === "plain" && shadow.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Chip({
  title,
  active,
  disabled = false,
  radio = false,
  onPress,
}: {
  title: string;
  active: boolean;
  disabled?: boolean;
  radio?: boolean;
  onPress: () => void;
}) {
  const color = usePalette();
  return (
    <Pressable
      accessibilityRole={radio ? "radio" : "button"}
      accessibilityState={radio ? { checked: active, disabled } : { selected: active, disabled }}
      aria-checked={radio ? active : undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: touch,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        justifyContent: "center",
        backgroundColor: active ? color.brand : color.surface,
        borderWidth: 1,
        borderColor: active ? color.brand : color.lineStrong,
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      <Txt kind="small" tone={active ? "onBrand" : "ink"} style={{ textAlign: "center", fontFamily: font.bold }}>
        {title}
      </Txt>
    </Pressable>
  );
}

type Tone = "success" | "warning" | "danger" | "info" | "neutral" | "gold";
const useTones = themedStyles<Record<Tone, { bg: string; fg: string }>>((color) => ({
  success: { bg: color.successSoft, fg: color.success },
  warning: { bg: color.warningSoft, fg: color.warning },
  danger: { bg: color.dangerSoft, fg: color.danger },
  info: { bg: color.infoSoft, fg: color.info },
  neutral: { bg: color.surfaceAlt, fg: color.inkSoft },
  gold: { bg: color.goldSoft, fg: color.goldInk },
}));
export function Badge({ title, tone = "neutral", icon: Icon }: { title: string; tone?: Tone; icon?: LucideIcon }) {
  const tones = useTones();
  const t = tones[tone];
  return (
    <View style={{ alignSelf: "flex-end", maxWidth: "100%", flexDirection: "row-reverse", alignItems: "center", gap: space.xs,
      backgroundColor: t.bg, borderRadius: radius.pill, paddingHorizontal: Icon ? space.sm : space.md, paddingVertical: 2 }}>
      {Icon && <Icon size={13} color={t.fg} aria-hidden />}
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.bold, fontSize: 12, lineHeight: 18, color: t.fg, flexShrink: 1, textAlign: "right" }}>
        {title}
      </Text>
    </View>
  );
}

export function Banner({
  message,
  tone = "warning",
  action,
  animate = true,
}: {
  message: string;
  tone?: Tone;
  action?: { title: string; onPress: () => void };
  animate?: boolean;
}) {
  const tones = useTones();
  const t = tones[tone];
  const Container = animate ? Animated.View : View;
  const motion = animate ? {
    entering: FadeIn.duration(180).reduceMotion(ReduceMotion.System),
    exiting: FadeOut.duration(120).reduceMotion(ReduceMotion.System),
  } : {};
  return (
    <Container
      {...motion}
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space.md, gap: space.sm }}
    >
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        {tone === "success" && <MotionIcon icon={CheckCircle2} size={19} color={t.fg} selected />}
        <Text style={{ flex: 1, fontFamily: font.regular, fontSize: 14, lineHeight: 24, color: t.fg, textAlign: "right", writingDirection: "rtl" }}>
          {message}
        </Text>
      </View>
      {action && <Button small variant="ghost" title={action.title} onPress={action.onPress} />}
    </Container>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: { title: string; onPress: () => void } }) {
  return (
    <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.lg }}>
      <Txt kind="heading" style={{ textAlign: "center" }}>
        {title}
      </Txt>
      {!!body && (
        <Txt tone="soft" style={{ textAlign: "center" }}>
          {body}
        </Txt>
      )}
      {action && <Button title={action.title} onPress={action.onPress} style={{ alignSelf: "stretch" }} />}
    </View>
  );
}

// A label and a value on one row, value on the left: used for prices, totals, order lines.
export function Row({ label, value, strong = false, tone = "ink" }: { label: string; value: string; strong?: boolean; tone?: "ink" | "brand" | "success" | "danger" | "soft" }) {
  return (
    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "baseline", gap: space.md }}>
      <Txt kind={strong ? "heading" : "body"} tone={tone === "soft" ? "soft" : "ink"} style={{ flexShrink: 1 }}>
        {label}
      </Txt>
      <Txt kind={strong ? "heading" : "body"} tone={tone === "soft" || tone === "ink" ? "ink" : tone} style={{ textAlign: "left", writingDirection: "rtl", flexShrink: 1 }}>
        {value}
      </Txt>
    </View>
  );
}

export function Skeleton({ height = 96 }: { height?: number }) {
  const color = usePalette();
  return <View style={{ height, borderRadius: radius.lg, backgroundColor: color.surfaceAlt }} />;
}
