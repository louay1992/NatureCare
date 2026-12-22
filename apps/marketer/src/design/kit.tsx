import React, { useContext, useEffect, useRef, useState } from "react";
import { rowLayout } from "./webLayout";
import { KeyboardFocus } from "./KeyboardFocus";
import {
  ActivityIndicator,
  Animated as Native,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type DimensionValue,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { ActionPressable } from "./ActionPressable";
import Animated, {
  cubicBezier,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useFeedback } from "./Feedback";
import { useSound } from "../sound/SoundProvider";
import { duration, ease, type SoundId } from "@naturecare/ui";
import { native } from "@naturecare/ui/src/motion";
import { SuccessCheck } from "./SuccessCheck";
import { LinearGradient } from "expo-linear-gradient";
import { CheckCircle2, Eye, EyeOff, Send, type LucideIcon } from "lucide-react-native";
import { MotionIcon } from "./MotionIcon";
import { ToggleIcon } from "./StateIcon";
import { font, radius, scale, shadow, space, tabular, touch, type TypeRole } from "./tokens";
import { FocusGlow, StatePanel } from "@naturecare/ui";
import { useCorners, usePalette, useTextScale, useThemeName, themedStyles } from "./Theme";
import { accentInk, isDark } from "./palettes";
import { timing, useReducedMotionSetting } from "./motion";
import { landFade } from "./readableFade";
import { SkeletonBlock } from "@naturecare/ui/src/Skeleton";

// ---- Text -------------------------------------------------------------------------------------------------
export function Txt({
  kind = "body",
  tone = "ink",
  style,
  children,
  numeric = false,
  ...rest
}: {
  kind?: TypeRole;
  tone?: "ink" | "soft" | "faint" | "brand" | "onBrand" | "onHero" | "gold" | "danger" | "success" | "warning" | "info";
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
  /** A figure that changes (a balance rolling, a total repricing): tabular digits keep its width. */
  numeric?: boolean;
} & Omit<React.ComponentProps<typeof Text>, "style" | "children">) {
  const color = usePalette();
  const textScale = useTextScale();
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
    info: color.info,
  }[tone];
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      // Not selectable unless asked, as on the phones: on the web a long press on a card or a button otherwise selects
      // its Arabic label and opens the browser's callout. Codes, receipts and problem details pass `selectable`.
      selectable={false}
      {...rest}
      style={[
        {
          fontFamily: t.weight === "bold" ? font.bold : font.regular,
          fontSize: Math.round(t.size * textScale),
          lineHeight: Math.round(t.line * textScale),
          color: c,
          textAlign: "right",
          writingDirection: "rtl",
        },
        numeric && tabular,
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
  testID,
  send = false,
  accent = false,
  completed = false,
  icon: Icon,
  loadingIcon,
  completedIcon,
  glyph,
  brandIcon,
  sound: pressSound,
  haptic = send || accent || variant === "danger",
}: {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  hint?: string;
  testID?: string;
  send?: boolean;
  accent?: boolean;
  completed?: boolean;
  icon?: LucideIcon;
  /** Shown instead of the spinner while loading (the animated icon family's waiting state). */
  loadingIcon?: React.ReactNode;
  /** Shown instead of the drawn check once completed. */
  completedIcon?: React.ReactNode;
  /** Shown instead of the send plane at rest (a refusal of the animated family after a failed send). */
  glyph?: React.ReactNode;
  /** The animated family's icon in place of both the lucide icon and the spinner, one instance through loading, so its
   *  motion can follow the real wait and result. */
  brandIcon?: (state: { pressed: boolean; ink: string }) => React.ReactNode;
  /** The press sound: a light tap by default (the share sound for «مشاركة …» and «نسخ …»), none for a send button (its outcome has its own sound), or `null` where the
   *  action plays its own (the order steps). */
  sound?: SoundId | null;
  /** A selection tick on the phones when pressed (never on the web, Feedback.tsx). On by default only where a press commits
   *  something: a send, the accent action and a destructive one (owner item O-2); an ordinary button (back, cancel, open)
   *  answers with its press dip alone, so the commit haptics keep their meaning. */
  haptic?: boolean;
}) {
  const color = usePalette();
  const look = useLook();
  const feedback = useFeedback();
  const sound = useSound();
  // A share or a copy («مشاركة …», «نسخ …») has its own light «sent off» sound.
  const tapSound = pressSound === undefined ? (send ? null : typeof title === "string" && /^(مشاركة|نسخ)/.test(title) ? "share" : "tap") : pressSound;
  const corners = useCorners();
  const textScale = useTextScale();
  const onAccent = accentInk(useThemeName());
  const scale = useSharedValue(1);
  const depth = useSharedValue(0);
  const launch = useSharedValue(0);
  const availableWidth = useSharedValue(0);
  const morph = useAnimatedStyle(() => ({
    width: send && availableWidth.get() > 0 ? Math.max(64, availableWidth.get() - (availableWidth.get() - 64) * launch.get()) : undefined,
  }));
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }, { translateY: depth.value }] }));
  const flight = useAnimatedStyle(() => ({
    transform: [{ translateX: -17 * launch.value }, { translateY: -9 * launch.value }, { scaleX: -1 }],
    opacity: 1 - launch.value,
  }));
  const trail = useAnimatedStyle(() => ({ width: `${100 * launch.value}%`, opacity: launch.value * 0.22 }));
  useEffect(() => {
    if (send) launch.set(timing(loading ? 1 : 0, loading ? 270 : 180));
  }, [send, loading, launch]);
  const l = accent ? { bg: color.gold, fg: onAccent, border: color.gold } : look[variant];
  const off = disabled || loading || completed;
  return (
    <Animated.View style={[press, send && { width: "100%", alignItems: "center" }, style]}
      onLayout={send ? (event) => availableWidth.set(event.nativeEvent.layout.width) : undefined}>
      <Animated.View style={morph}>
      <ActionPressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={hint}
        accessibilityState={{ disabled: off, busy: loading }}
        // The web build does not pass accessibilityState on: the browser's screen reader (and the journeys) read these.
        {...(Platform.OS === "web" ? { "aria-busy": loading, "aria-disabled": off } : {})}
        disabled={off}
        onPressIn={() => { scale.set(timing(0.97, 90)); depth.set(timing(2, 90)); }}
        onPressOut={() => { scale.set(timing(1, 140)); depth.set(timing(0, 140)); }}
        onPress={() => {
          if (haptic) feedback();
          if (tapSound) sound(tapSound);
          onPress();
        }}
        style={{
          minHeight: touch,
          paddingHorizontal: send && loading ? space.md : small ? space.md : space.xl,
          paddingVertical: space.xs,
          borderRadius: variant === "primary" || send ? radius.pill : corners.md,
          borderCurve: variant === "primary" || send ? "circular" : "continuous",
          overflow: send || accent ? "hidden" : "visible",
          backgroundColor: l.bg,
          borderWidth: 1,
          borderBottomWidth: 1,
          borderColor: l.border,
          borderBottomColor: l.border,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row-reverse",
          gap: space.sm,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        {({ pressed }) => <>
        {accent && <LinearGradient pointerEvents="none" colors={[color.onHero, "transparent"]} start={{ x: 1, y: 0 }}
          end={{ x: 0, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: 0.18 }]} />}
        {send && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { left: undefined, backgroundColor: color.goldSoft }, trail]} />}
        {brandIcon && !completed && brandIcon({ pressed, ink: l.fg })}
        {!brandIcon && loading && (loadingIcon ?? <ActivityIndicator color={l.fg} size="small" />)}
        {!brandIcon && Icon && !loading && !completed && <MotionIcon icon={Icon} pressed={pressed} size={19} color={l.fg} aria-hidden />}
        {completed && (completedIcon ?? <SuccessCheck size={24} ink={l.fg} />)}
        {!(send && loading) && <Text
          maxFontSizeMultiplier={1.5}
          style={{ fontFamily: font.bold, fontSize: Math.round((small ? 14 : 17) * textScale), lineHeight: Math.round(26 * textScale), color: l.fg, textAlign: "center", flexShrink: 1 }}
        >
          {title}
        </Text>}
        {send && !loading && !completed && (glyph ?? <Animated.View pointerEvents="none" style={flight}><Send size={18} color={l.fg} /></Animated.View>)}
        </>}
      </ActionPressable>
      </Animated.View>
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
  inputRef,
  icon: Icon,
  leading,
  hideLabel = false,
  suffix,
  glow = false,
  invalid = false,
  ...props
}: TextInputProps & {
  label: string;
  /** The shared ivory-gold focus glow while this field holds the focus (the sign-in and sign-up fields). */
  glow?: boolean;
  /** The error border without a message under the field: the message is said once for several fields (wrong sign-in). */
  invalid?: boolean;
  /** A unit shown at the box's far end («ل.س» after an amount); the label already says it to screen readers. */
  suffix?: string;
  /** Keeps the label for screen readers only (a search field whose placeholder says enough). */
  hideLabel?: boolean;
  error?: string;
  hint?: string;
  password?: boolean;
  // Phone numbers and codes read left to right even inside an RTL form.
  ltr?: boolean;
  inputRef?: React.ComponentProps<typeof TextInput>["ref"];
  icon?: LucideIcon;
  /** Draws the leading icon in place of `icon` (the animated icon family), from the field's focus and its ink. */
  leading?: (state: { focus: boolean; ink: string }) => React.ReactNode;
}) {
  const color = usePalette();
  const corners = useCorners();
  const textScale = useTextScale();
  const [shown, setShown] = useState(false);
  const [focus, setFocus] = useState(false);
  const reveal = useContext(KeyboardFocus);
  // The eye keeps the focus where it was: on the web a click on it blurs the input first, so the blur waits a moment
  // there, and the press puts the focus back if she was typing; the glow and the keyboard never flicker off and on.
  const input = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const typing = useRef(false);
  const blurLater = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (blurLater.current) clearTimeout(blurLater.current); }, []);
  const attach = (node: React.ComponentRef<typeof TextInput> | null) => {
    input.current = node;
    if (typeof inputRef === "function") inputRef(node);
  };
  const refocus = () => (inputRef && typeof inputRef === "object" ? inputRef.current : input.current)?.focus();
  // The whole field (label, box, error line) is what must stay in view above the keyboard and a sheet's footer.
  const whole = useRef<React.ComponentRef<typeof View>>(null);
  // An error arriving on the field being typed in (a «أكملي بيانات الاستلام» tap) brings its line into view too.
  useEffect(() => { if (error && focus) reveal(whole); }, [error, focus, reveal]);
  return (
    <View ref={whole} style={{ gap: space.xs }}>
      {!hideLabel && <Txt kind="small" tone="soft">
        {label}
      </Txt>}
      <FocusGlow active={glow && focus} radius={corners.md}>
      <View
        style={{
          flexDirection: "row-reverse",
          alignItems: "center",
          minHeight: touch + 8,
          borderRadius: corners.md,
          borderCurve: "continuous",
          borderWidth: 2,
          borderColor: error || invalid ? color.danger : focus ? color.brand : color.fieldLine,
          backgroundColor: color.surface,
          paddingHorizontal: space.md,
          gap: space.sm,
        }}
      >
        {leading ? leading({ focus, ink: focus ? color.brand : color.inkFaint })
          : Icon && <Icon size={18} strokeWidth={1.8} color={focus ? color.brand : color.inkFaint} aria-hidden />}
        <TextInput
          {...props}
          ref={inputRef && typeof inputRef === "object" ? inputRef : attach}
          accessibilityLabel={label}
          secureTextEntry={password && !shown}
          placeholderTextColor={color.inkFaint}
          onFocus={(e) => {
            if (blurLater.current) { clearTimeout(blurLater.current); blurLater.current = null; }
            setFocus(true);
            reveal(whole);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            if (Platform.OS === "web" && password) {
              blurLater.current = setTimeout(() => { blurLater.current = null; setFocus(false); }, 80);
            } else setFocus(false);
            props.onBlur?.(e);
          }}
          maxFontSizeMultiplier={1.6}
          style={[
            {
              flex: 1,
              minWidth: 0,
              // The whole box is the touch target: the input fills its height, so a tap anywhere in it focuses.
              alignSelf: "stretch",
              outlineWidth: 0,
              outlineStyle: "solid",
              // The Arabic face has no Latin letters; codes and phone numbers use the system face.
              fontFamily: ltr ? undefined : font.regular,
              fontSize: Math.round(16 * textScale),
              color: color.ink,
              paddingVertical: space.sm,
              textAlign: ltr ? "left" : "right",
              writingDirection: ltr ? "ltr" : "rtl",
            },
            props.multiline && { minHeight: 84, textAlignVertical: "top" },
            props.style,
          ]}
        />
        {!!suffix && (
          <Txt kind="body" tone="soft" accessible={false} importantForAccessibility="no" style={{ fontFamily: font.bold }}>
            {suffix}
          </Txt>
        )}
        {password && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
            hitSlop={8}
            onPressIn={() => { typing.current = focus; }}
            onPress={() => {
              setShown((v) => !v);
              if (typing.current) refocus();
            }}
            // The eye only redraws once the state flips, so the touch itself dims it: the finger sees it landed.
            style={({ pressed }) => ({ minHeight: touch, minWidth: touch, justifyContent: "center", alignItems: "center", opacity: pressed ? 0.6 : 1 })}
          >
            <ToggleIcon first={Eye} second={EyeOff} active={shown} color={color.brand} size={17} />
            <Txt kind="small" tone="brand" style={{ textAlign: "center" }}>
              {shown ? "إخفاء" : "إظهار"}
            </Txt>
          </Pressable>
        )}
      </View>
      </FocusGlow>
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
  const corners = useCorners();
  // The card ink's shadow vanishes on a dark surface: the night theme lifts its cards with a deeper, neutral one.
  const dark = isDark(useThemeName());
  const bg = tone === "brand" ? color.brand : tone === "gold" ? color.goldSoft : color.surface;
  return (
    <View
      style={[
        {
          backgroundColor: bg,
          borderRadius: corners.lg,
          borderCurve: "continuous",
          padding: space.lg,
          gap: space.sm,
          borderWidth: tone === "plain" ? 1 : 0,
          borderColor: color.line,
        },
        tone === "plain" && (dark ? darkCard : shadow.card),
        style,
      ]}
    >
      {children}
    </View>
  );
}

const darkCard = { boxShadow: "0 3px 10px rgba(0,0,0,0.32)" } as const;

export function Chip({
  title,
  active,
  disabled = false,
  radio = false,
  grow = false,
  onPress,
  testID,
}: {
  title: string;
  active: boolean;
  disabled?: boolean;
  radio?: boolean;
  /** Shares a row with its siblings in equal parts (a row of quick picks that never wraps). */
  grow?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const color = usePalette();
  const tick = useFeedback();
  const sound = useSound();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={radio ? "radio" : "button"}
      accessibilityState={radio ? { checked: active, disabled } : { selected: active, disabled }}
      aria-checked={radio ? active : undefined}
      disabled={disabled}
      onPress={() => { if (!active) { tick(); sound("tap"); } onPress(); }}
      style={[{ minHeight: touch, justifyContent: "center", opacity: disabled ? 0.5 : 1 }, grow && { flex: 1, minWidth: 0 }]}
    >
      {({ pressed }) => (
        // Selection crossfades its fill in 140 ms (a CSS transition retargets on rapid taps); press scales to 0.97.
        <Animated.View
          style={{
            paddingVertical: space.sm,
            paddingHorizontal: grow ? space.xs : space.lg,
            borderRadius: radius.pill,
            borderCurve: "continuous",
            justifyContent: "center",
            backgroundColor: active ? color.brand : color.surface,
            borderWidth: 1,
            borderColor: active ? color.brand : color.lineStrong,
            transform: [{ scale: pressed ? 0.97 : 1 }],
            transitionProperty: ["backgroundColor", "borderColor", "transform"],
            transitionDuration: pressed ? 100 : 140,
            transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
          }}
        >
          <Txt kind="small" tone={active ? "onBrand" : "ink"} numberOfLines={1} style={{ textAlign: "center", fontFamily: font.bold }}>
            {title}
          </Txt>
        </Animated.View>
      )}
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
  selectable = tone === "danger" || tone === "warning",
  announce = tone === "danger",
}: {
  message: string;
  tone?: Tone;
  action?: { title: string; onPress: () => void };
  animate?: boolean;
  /** The message can be long-pressed and copied: on by default for a problem (danger, warning), so its exact words reach
   *  a supervisor or support. A banner is never inside a pressable card, so this cannot bring back the web's callout. */
  selectable?: boolean;
  /** A screen reader hears it as an alert: on by default for a danger. Off where the same problem is already an alert
   *  under its field, so it is announced once. */
  announce?: boolean;
}) {
  const tones = useTones();
  const textScale = useTextScale();
  const t = tones[tone];
  // Its entrance is the kit's own fade, not Reanimated's `entering`: on Android that one mounts the view at opacity 0 and
  // keeps the way back in its native bookkeeping, which can lose the last frame when React commits as the fade ends. No
  // later render brings the message back, as its style names no opacity (reanimated#12021 is a sibling of this loss).
  // Here the message always lands: when the fade ends, is cut short, or never reports.
  const reduced = useReducedMotionSetting();
  const [fade] = useState(() => new Native.Value(reduced ? 1 : 0));
  const [settled, setSettled] = useState(reduced);
  useEffect(() => {
    if (!animate || settled) return;
    // Opacity 1 goes down both ways: setValue to the native driver, whose last opacity Android keeps over React's, and
    // the render to React's own style. `fade` stays attached at rest, so the native side cannot miss it.
    const land = () => { fade.setValue(1); setSettled(true); };
    if (reduced) { land(); return; }
    return landFade((ended) => {
      const run = Native.timing(fade, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native });
      run.start(ended);
      return () => run.stop();
    }, land, duration.feedback * 2);
  }, [animate, settled, reduced, fade]);
  const Container = (animate ? Native.View : View) as typeof Native.View;
  const banner = (
    <Container
      accessibilityLiveRegion="polite"
      accessibilityRole={announce ? "alert" : undefined}
      style={[{ backgroundColor: t.bg, borderRadius: radius.md, borderCurve: "continuous", padding: space.md, gap: space.sm },
        animate && { opacity: fade }]}
    >
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        {tone === "success" && <MotionIcon icon={CheckCircle2} size={19} color={t.fg} selected />}
        {/* Txt brings the app's text size («حجم الخط»), the 1.6 cap, the Arabic face and RTL; 14/24 as before. */}
        <Txt kind="small" selectable={selectable}
          style={{ flex: 1, color: t.fg, fontSize: Math.round(14 * textScale), lineHeight: Math.round(24 * textScale) }}>
          {message}
        </Txt>
      </View>
      {action && <Button small variant="ghost" title={action.title} onPress={action.onPress} />}
    </Container>
  );
  // Leaving is still Reanimated's: it holds the removed view for the fade, and never hides one that stays.
  return animate ? <Animated.View exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}>{banner}</Animated.View> : banner;
}

// An empty list or a missing record: the shared StatePanel (icon tile, one title, one line of help, one next action, a
// short rise-in that stops under reduced motion), so every empty state in both apps speaks one visual language.
export function Empty({ title, body, action, icon }: { title: string; body?: string; action?: { title: string; onPress: () => void };
  /** The tile's icon (lucide, 26 px in the brand ink); without one the panel shows the words alone. */
  icon?: React.ReactNode }) {
  return <StatePanel title={title} body={body} icon={icon}
    action={action && <Button title={action.title} onPress={action.onPress} style={{ alignSelf: "stretch" }} />} />;
}

// A label and a value on one row, value on the left: used for prices, totals, order lines.
export function Row({ label, value, strong = false, tone = "ink", ltr = false, stacked = false, selectable = false, numeric = false }: { label: string; value: string; strong?: boolean; ltr?: boolean; tone?: "ink" | "brand" | "success" | "danger" | "soft";
  /** Label above value (large text): the value keeps its whole line instead of wrapping into a squeezed column. */
  stacked?: boolean;
  /** The value can be long-pressed and copied (an order number, a phone, a receipt amount). Off by default: a Row inside a
   *  pressable card must not select its text on a long press on the web. The label is never selectable. */
  selectable?: boolean;
  /** The value changes in place (a total repricing while a slider moves): tabular digits keep the column still. */
  numeric?: boolean }) {
  if (stacked) return (
    <View style={{ gap: 2 }}>
      <Txt kind={strong ? "small" : "caption"} tone="soft">{label}</Txt>
      <Txt kind={strong ? "heading" : "body"} tone={tone === "soft" || tone === "ink" ? "ink" : tone} selectable={selectable} numeric={numeric}
        style={{ writingDirection: ltr ? "ltr" : "rtl" }}>{value}</Txt>
    </View>
  );
  // The web: an amount («80,000 ل.س») or a short figure never wraps or shrinks: the label gives the room and wraps between
  // words, its «× الكمية» kept together. A long value (a sentence) still wraps beside the label. The phones keep the row
  // as it was (webLayout.ts rowLayout).
  const layout = rowLayout(label, value, Platform.OS);
  return (
    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "baseline", gap: space.md }}>
      <Txt kind={strong ? "heading" : "body"} tone={tone === "soft" ? "soft" : "ink"} style={layout.labelFill ? { flex: 1, flexShrink: 1, minWidth: 0 } : { flexShrink: 1 }}>
        {layout.label}
      </Txt>
      <Txt kind={strong ? "heading" : "body"} tone={tone === "soft" || tone === "ink" ? "ink" : tone} numberOfLines={layout.valueLines}
        selectable={selectable} numeric={numeric}
        style={{ textAlign: "left", writingDirection: ltr ? "ltr" : "rtl", flexShrink: layout.valueShrink }}>
        {layout.value}
      </Txt>
    </View>
  );
}

// A placeholder shaped like the content that is coming: the shared SkeletonBlock (one clock, its light sweeps right to
// left, paused off screen, still under reduced motion), in the user's corner style unless a call site names its own.
export function Skeleton({ height = 96, width, radius: corner }: { height?: number; width?: DimensionValue; radius?: number }) {
  const corners = useCorners();
  return <SkeletonBlock height={height} width={width} radius={corner ?? corners.lg} style={continuousCorners} />;
}
const continuousCorners = { borderCurve: "continuous" } as const;
