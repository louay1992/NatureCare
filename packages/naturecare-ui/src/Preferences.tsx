// The preferences vocabulary, one for both apps (owner, 2 December 2026: «رتّب ونسّق وقسّم تفضيلات الكابتن بنفس طريقة
// تفضيلات المسوّقة»). A bar of section tiles, grouped cards with divided rows, a row with a trailing control, a segmented
// choice, an action row, and the footer that applies a draft and guards leaving with changes not applied.
//
// Motion map (development plan §8; durations from ./motion):
//   - Section bar: one highlight slides under the tiles (220ms ease-in-out, as the choice pill); each tile's icon and label cross-fade to the
//     on-brand colour exactly as the highlight passes under them, and the newly chosen icon pops once. A gold dot pops
//     on a section that holds changes not applied yet.
//   - Section body: enters from the side of the tile that was chosen (right-to-left: a later section from the left),
//     and its groups fade in one after another.
//   - Segmented choice: the pill slides to the chosen option; labels cross-fade under it like the tiles.
//   - Footer: the button counts the changes; while saving it carries the breathing NatureCare logo, then a drawn check
//     («اعتُمدت») for a moment. Leaving with changes raises a short question in the same place.
// Reduced motion: every change lands at once; nothing slides, pops or breathes.
// Layout is right-to-left by hand (row-reverse, right-aligned text), as in both apps.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, Text, View, type GestureResponderEvent, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { AnimatedLogo } from "./AnimatedLogo";
import { StateGlyph } from "./StateGlyph";
import { ScreenTransition } from "./ScreenTransition";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme, type UITheme } from "./theme";

const touch = 44;
const rtlRow: ViewStyle = { flexDirection: "row-reverse", alignItems: "center" };
// Counts read in the same digits as the apps' tab badges on every engine (locale digits differ between Hermes and web).
const digits = (n: number) => String(n);

function useType() {
  const theme = useUITheme();
  const k = theme.textScale ?? 1;
  return { theme, px: (n: number) => Math.round(n * k) };
}

/** Kit text: right-aligned, the theme's fonts, sized by the app's text scale (`fixed` keeps navigation labels at
 *  their size, like the bottom bar's). The system text size is capped as in both apps, so layouts hold. */
function T({ size = 15, bold, color, center, fixed, style, ...props }: TextProps & { size?: number; bold?: boolean; color?: string; center?: boolean; fixed?: boolean }) {
  const { theme, px: scaled } = useType();
  const px = fixed ? (n: number) => n : scaled;
  return (
    <Text
      maxFontSizeMultiplier={1.25}
      {...props}
      style={[{
        color: color ?? theme.ink, fontSize: px(size), lineHeight: Math.round(px(size) * 1.5), textAlign: center ? "center" : "right", writingDirection: "rtl",
        fontFamily: bold ? theme.font.bold : theme.font.regular, fontWeight: bold && !theme.font.bold ? "700" : undefined,
      }, style]}
    />
  );
}

function Chevron({ color }: { color: string }) {
  // Points to the left: in right-to-left, the way forward.
  return <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M15 5 L8 12 L15 19" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}

export type PrefSectionItem<K extends string> = {
  key: K;
  title: string;
  /** A shorter label for the tile, when the title is long. */
  short?: string;
  /** Draws the icon in the given colour (each app passes its own icon set). */
  icon: (color: string) => ReactNode;
  /** The section holds changes not applied yet. */
  dot?: boolean;
};

export function PrefSections<K extends string>({ items, value, onChange, testID }: { items: PrefSectionItem<K>[]; value: K; onChange: (key: K) => void; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, items.findIndex((item) => item.key === value));
  const pad = 4, gap = 4, n = Math.max(1, items.length);
  const tile = width ? (width - pad * 2 - gap * (n - 1)) / n : 0;
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    if (reduced) { at.setValue(index); return; }
    // A tap, not a fling: no momentum to carry, so it moves without overshoot, like the segmented pill.
    const run = Animated.timing(at, { toValue: index, duration: 220, easing: ease.inOut, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [index, reduced, at]);
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel="أقسام التفضيلات" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[rtlRow, { gap, padding: pad, borderRadius: theme.radius.lg, backgroundColor: theme.surfaceAlt }]}>
      {tile > 0 && (
        <Animated.View pointerEvents="none" style={{
          position: "absolute", top: pad, bottom: pad, right: pad, width: tile, borderRadius: theme.radius.md, backgroundColor: theme.brandFill ?? theme.brand,
          transform: [{ translateX: at.interpolate({ inputRange: [0, Math.max(1, n - 1)], outputRange: [0, -Math.max(1, n - 1) * (tile + gap)] }) }],
        }} />
      )}
      {/* Narrow phones (about 360 and below) give each of six tiles under 52 points: the labels step down to 11. */}
      {items.map((item, i) => <SectionTile key={item.key} item={item} index={i} at={at} active={i === index} compact={tile > 0 && tile < 52} onPress={() => onChange(item.key)} />)}
    </View>
  );
}

function SectionTile<K extends string>({ item, index, at, active, compact, onPress }: {
  item: PrefSectionItem<K>; index: number; at: Animated.Value; active: boolean; compact: boolean; onPress: () => void;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const pop = useRef(new Animated.Value(1)).current;
  const dot = useRef(new Animated.Value(item.dot ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const was = useRef(active);
  useEffect(() => {
    if (active && !was.current && !reduced) {
      // Seen on every switch: a quiet settle, no bounce.
      pop.setValue(0.92);
      Animated.timing(pop, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start();
    }
    was.current = active;
  }, [active, reduced, pop]);
  useEffect(() => {
    if (reduced) { dot.setValue(item.dot ? 1 : 0); return; }
    Animated.timing(dot, { toValue: item.dot ? 1 : 0, duration: item.dot ? duration.enter : duration.exit, easing: item.dot ? ease.pop : ease.out, useNativeDriver: native }).start();
  }, [item.dot, reduced, dot]);
  // The on-brand layer shows exactly where the sliding highlight is.
  const on = at.interpolate({ inputRange: [index - 1, index, index + 1], outputRange: [0, 1, 0], extrapolate: "clamp" });
  const off = on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const face = (color: string) => (
    <>
      {item.icon(color)}
      <T size={compact ? 11 : 12} bold center fixed numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1} color={color}
        style={{ lineHeight: 17, alignSelf: "stretch" }}>{item.short ?? item.title}</T>
    </>
  );
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={item.title + (item.dot ? "، فيه تغييرات غير معتمدة" : "")} accessibilityState={{ checked: active }} aria-checked={active}
      onPress={() => { if (!active) onPress(); }}
      onPressIn={() => { if (!reduced) Animated.timing(press, { toValue: 0.95, duration: duration.press, useNativeDriver: native }).start(); }}
      onPressOut={() => { Animated.timing(press, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start(); }}
      style={{ flex: 1, minWidth: 0, minHeight: touch + 16 }}>
      <Animated.View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 6, transform: [{ scale: press }] }}>
        <Animated.View style={{ alignItems: "center", gap: 2, opacity: off, transform: [{ scale: pop }] }}>{face(theme.brand)}</Animated.View>
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 6, bottom: 6, alignItems: "center", justifyContent: "center", gap: 2, opacity: on, transform: [{ scale: pop }] }}>
          {face(theme.onBrand)}
        </Animated.View>
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 5, left: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: theme.gold,
          borderWidth: 1.5, borderColor: theme.surface, opacity: dot, transform: [{ scale: dot }] }} />
      </Animated.View>
    </Pressable>
  );
}

/** The content of one section. It enters from the side of the chosen tile: a later section from the left (RTL). */
export function PrefSectionBody({ sectionKey, direction, children, testID }: { sectionKey: string; direction: "forward" | "back"; children: ReactNode; testID?: string }) {
  return (
    <ScreenTransition kind={direction} transitionKey={sectionKey} fill={false} duration={240}>
      <View testID={testID} style={{ gap: 20 }}>{children}</View>
    </ScreenTransition>
  );
}

/** A titled card of divided rows. `order` staggers its arrival inside a section. */
export function PrefGroup({ title, caption, order = 0, children, testID }: { title: string; caption?: string; order?: number; children: ReactNode; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const appear = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { appear.setValue(1); return; }
    // The body already slides in from the chosen side; the groups only follow it in, 40ms apart.
    const run = Animated.timing(appear, { toValue: 1, duration: 240, delay: order * 40, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [appear, order, reduced]);
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <Animated.View testID={testID} style={{ gap: 8, opacity: appear }}>
      <View style={{ gap: 2, paddingHorizontal: 4 }}>
        <T size={17} bold accessibilityRole="header">{title}</T>
        {!!caption && <T size={13} color={theme.inkSoft}>{caption}</T>}
      </View>
      <View style={{ backgroundColor: theme.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.line, overflow: "hidden" }}>
        {rows.map((row, i) => <View key={i} style={i > 0 ? { borderTopWidth: 1, borderColor: theme.line } : undefined}>{row}</View>)}
      </View>
    </Animated.View>
  );
}

function rowPadding(theme: UITheme): ViewStyle {
  return { paddingHorizontal: 14, paddingVertical: theme.density === "compact" ? 8 : 11 };
}
function IconChip({ icon }: { icon?: ReactNode }) {
  const theme = useUITheme();
  if (!icon) return null;
  return <View style={{ width: 34, height: 34, borderRadius: theme.radius.sm, backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{icon}</View>;
}
function RowText({ title, detail }: { title: string; detail?: string }) {
  const theme = useUITheme();
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
      <T bold>{title}</T>
      {!!detail && <T size={13} color={theme.inkSoft}>{detail}</T>}
    </View>
  );
}

/** Icon, title, detail and a trailing control (a switch, a value). */
export function PrefRow({ icon, title, detail, children, testID }: { icon?: ReactNode; title: string; detail?: string; children?: ReactNode; testID?: string }) {
  const theme = useUITheme();
  return (
    <View testID={testID} style={[rtlRow, rowPadding(theme), { gap: 12, minHeight: touch + 8 }]}>
      <IconChip icon={icon} />
      <RowText title={title} detail={detail} />
      {children}
    </View>
  );
}

/** A row that opens or does something: the chevron points the way forward. */
export function PrefAction({ icon, title, detail, onPress, disabled, tone = "brand", testID }: {
  icon?: ReactNode; title: string; detail?: string; onPress: () => void; disabled?: boolean; tone?: "brand" | "danger"; testID?: string;
}) {
  const theme = useUITheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [rtlRow, rowPadding(theme), { gap: 12, minHeight: touch + 8, opacity: disabled ? 0.45 : 1, backgroundColor: pressed ? theme.surfaceAlt : "transparent" }]}>
      <IconChip icon={icon} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T bold color={tone === "danger" ? theme.danger : theme.ink}>{title}</T>
        {!!detail && <T size={13} color={theme.inkSoft}>{detail}</T>}
      </View>
      <Chevron color={theme.inkSoft} />
    </Pressable>
  );
}

export type PrefOption<K extends string> = { key: K; label: string; accessibilityLabel?: string; testID?: string; disabled?: boolean };

/**
 * A labelled segmented choice: up to three short options share one track and a pill slides to the chosen one. More
 * options, or long labels, wrap into chips instead of squeezing Arabic words.
 */
export function PrefChoice<K extends string>({ icon, title, detail, options, value, onChange, disabled, testID }: {
  icon?: ReactNode; title: string; detail?: string; options: PrefOption<K>[]; value: K; onChange: (key: K) => void; disabled?: boolean; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((option) => option.key === value));
  const wrap = options.length > 3 || options.some((option) => option.label.length > 15);
  const segment = options.length ? (width - 8) / options.length : 0;
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    if (reduced) { at.setValue(index); return; }
    const run = Animated.timing(at, { toValue: index, duration: 220, easing: ease.inOut, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [index, reduced, at]);
  const last = Math.max(1, options.length - 1);
  return (
    <View testID={testID} style={[rowPadding(theme), { gap: 10, minHeight: touch + 8 }]}>
      <View style={[rtlRow, { gap: 12 }]}>
        <IconChip icon={icon} />
        <RowText title={title} detail={detail} />
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={wrap ? [rtlRow, { flexWrap: "wrap", gap: 8 }] : [rtlRow, { padding: 4, borderRadius: 999, backgroundColor: theme.brandSoft }]}>
        {!wrap && width > 0 && (
          <Animated.View pointerEvents="none" style={{ position: "absolute", top: 4, bottom: 4, right: 4, width: segment, borderRadius: 999, backgroundColor: theme.brandFill ?? theme.brand,
            transform: [{ translateX: at.interpolate({ inputRange: [0, last], outputRange: [0, -last * segment] }) }] }} />
        )}
        {options.map((option, i) => (
          <ChoiceOption key={option.key} option={option} index={i} at={at} wrap={wrap} count={options.length} active={i === index} disabled={disabled || option.disabled}
            onPress={() => { if (i !== index) onChange(option.key); }} />
        ))}
      </View>
    </View>
  );
}

function ChoiceOption<K extends string>({ option, index, at, wrap, count, active, disabled, onPress }: {
  option: PrefOption<K>; index: number; at: Animated.Value; wrap: boolean; count: number; active: boolean; disabled?: boolean; onPress: () => void;
}) {
  const theme = useUITheme();
  const on = at.interpolate({ inputRange: [index - 1, index, index + 1], outputRange: [0, 1, 0], extrapolate: "clamp" });
  const off = on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const common = {
    testID: option.testID, accessibilityRole: "radio" as const, accessibilityLabel: option.accessibilityLabel ?? option.label,
    accessibilityState: { checked: active, disabled: !!disabled }, "aria-checked": active, disabled, onPress,
  };
  if (wrap) {
    return (
      <Pressable {...common} style={({ pressed }) => ({
        // Four options sit two by two; otherwise three to a line.
        flexGrow: 1, minWidth: count === 4 ? "45%" : "30%", minHeight: touch, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, alignItems: "center", justifyContent: "center",
        backgroundColor: active ? theme.brandFill ?? theme.brand : theme.brandSoft, opacity: disabled ? 0.45 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.97 : 1 }],
      })}>
        <T size={14} bold center numberOfLines={2} color={active ? theme.onBrand : theme.brand}>{option.label}</T>
      </Pressable>
    );
  }
  return (
    <Pressable {...common} style={({ pressed }) => ({ flex: 1, minHeight: touch, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 6,
      opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}>
      <Animated.View style={{ opacity: off }}><T size={14} bold center numberOfLines={2} color={theme.brand}>{option.label}</T></Animated.View>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 6, right: 6, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", opacity: on }}>
        <T size={14} bold center numberOfLines={2} color={theme.onBrand}>{option.label}</T>
      </Animated.View>
    </Pressable>
  );
}

type BarState = "idle" | "busy" | "done";

/**
 * The footer under the preferences: it applies the draft and guards leaving with changes not applied. `apply` saves
 * (and rejects with a message on failure); it receives the point that was pressed, for a reveal that starts there.
 */
export function PrefApplyBar({ changes, apply, leaving, onLeft, onStay, testID = "prefs-apply-bar" }: {
  changes: number;
  apply: (at: { x: number; y: number }) => Promise<void>;
  /** The user tried to leave with changes not applied. */
  leaving: boolean;
  /** Left after «اعتماد والخروج» succeeded (true) or «الخروج دون حفظ» (false). */
  onLeft: (applied: boolean) => void;
  onStay: () => void;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [state, setState] = useState<BarState>("idle");
  const [error, setError] = useState("");
  const flight = useRef(false);
  const rise = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { rise.setValue(1); return; }
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
  }, [leaving, reduced, rise]);
  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => setState("idle"), 1400);
    return () => clearTimeout(t);
  }, [state]);
  const run = async (event: GestureResponderEvent | null, leave: boolean) => {
    if (flight.current) return;
    flight.current = true;
    setError("");
    // A save on the phone takes a few milliseconds: the waiting logo shows only when it is slower than that, so a
    // quick save goes straight to the check instead of flashing the logo for one frame.
    const slow = setTimeout(() => setState("busy"), 160);
    try {
      await apply({ x: event?.nativeEvent.pageX ?? 0, y: event?.nativeEvent.pageY ?? 0 });
      clearTimeout(slow);
      setState("done");
      if (leave) onLeft(true);
    } catch (problem) {
      clearTimeout(slow);
      setState("idle");
      setError((problem as Error)?.message || "تعذّر حفظ التفضيلات. حاول مجدداً.");
    } finally {
      flight.current = false;
    }
  };
  const busy = state === "busy";
  return (
    <View testID={testID} style={{ gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: theme.surface, borderTopWidth: 1, borderColor: theme.line,
      shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: -3 }, elevation: 6 }}>
      {!!error && (
        <View accessibilityRole="alert" style={[rtlRow, { gap: 8, padding: 10, borderRadius: theme.radius.md, backgroundColor: theme.dangerSoft }]}>
          <StateGlyph meaning="problem" size={20} />
          <T size={13} bold color={theme.danger} style={{ flex: 1 }}>{error}</T>
        </View>
      )}
      <Animated.View style={{ gap: 10, opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
        {leaving && changes > 0 ? (
          <>
            <T size={14} color={theme.inkSoft} accessibilityLiveRegion="polite">لم تُعتمد تغييراتك بعد. اعتمادها قبل الخروج؟</T>
            <View style={[rtlRow, { gap: 8 }]}>
              <BarButton label="اعتماد والخروج" kind="primary" busy={busy} onPress={(event) => void run(event, true)} testID="prefs-leave-apply" />
              <BarButton label="الخروج دون حفظ" kind="outline" disabled={busy} onPress={() => onLeft(false)} testID="prefs-leave-discard" />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="متابعة التعديل" disabled={busy} onPress={onStay} style={{ alignSelf: "center", minHeight: touch, justifyContent: "center", paddingHorizontal: 12 }}>
              <T size={13} bold color={theme.brand} style={{ textDecorationLine: "underline" }}>متابعة التعديل</T>
            </Pressable>
          </>
        ) : (
          <BarButton
            testID="prefs-apply"
            kind={state === "done" ? "success" : "primary"}
            busy={busy}
            disabled={!changes && state !== "done"}
            label={state === "done" ? "اعتُمدت التفضيلات" : busy ? "جارٍ الاعتماد…" : changes ? "اعتماد التفضيلات" : "لا تغييرات بعد"}
            count={state === "idle" && changes > 0 ? changes : 0}
            onPress={(event) => void run(event, false)}
          />
        )}
      </Animated.View>
    </View>
  );
}

function BarButton({ label, kind, busy, disabled, count = 0, onPress, testID }: {
  label: string; kind: "primary" | "outline" | "success"; busy?: boolean; disabled?: boolean; count?: number; onPress: (event: GestureResponderEvent) => void; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const fill = kind === "primary" ? theme.brandFill ?? theme.brand : kind === "success" ? theme.success : "transparent";
  const ink = kind === "outline" ? theme.brand : theme.onBrand;
  const off = disabled && !busy;
  const style: StyleProp<ViewStyle> = [rtlRow, {
    flex: 1, minHeight: 52, borderRadius: 26, justifyContent: "center", gap: 8, paddingHorizontal: kind === "outline" ? 10 : 14, paddingVertical: 4,
    backgroundColor: off && kind === "primary" ? theme.line : fill, borderWidth: kind === "outline" ? 1.5 : 0, borderColor: theme.brand,
  }];
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label + (count ? `، ${digits(count)} تغيير` : "")} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy} onPress={onPress}
      onPressIn={() => { if (!reduced) Animated.timing(scale, { toValue: 0.97, duration: duration.press, useNativeDriver: native }).start(); }}
      onPressOut={() => { Animated.timing(scale, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start(); }}
      style={{ flex: 1 }}>
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        {busy && (
          // The breathing emblem on its own cream disc, so the green petals read on any brand colour.
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}>
            <AnimatedLogo size={26} mode="wait" label="جارٍ الاعتماد" />
          </View>
        )}
        {kind === "success" && (
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}>
            <StateGlyph meaning="done" size={24} />
          </View>
        )}
        <T size={16} bold center numberOfLines={2} color={off && kind === "primary" ? theme.inkSoft : ink} style={{ flexShrink: 1, lineHeight: 22 }}>{label}</T>
        {count > 0 && (
          <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: theme.gold, alignItems: "center", justifyContent: "center" }}>
            <T size={12} bold center color={theme.onGold ?? "#14301f"} style={{ lineHeight: 18 }}>{digits(count)}</T>
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}
