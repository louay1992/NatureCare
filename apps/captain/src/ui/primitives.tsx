// The controls every screen of the captain's app uses, in the shapes of the approved design. Each is a thin hand on the kit's part
// (packages/naturecare-ui/src/leaf): the names and what they take stay the app's own. base.tsx holds the theme, the text and the shared shapes;
// Sheet.tsx the window that rises from the foot of the screen.
import { useAnimatedValue } from "./animation";
import { parseTabs, placeOrder } from "../domain/navigation";
import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, AppState, Platform, Pressable, ScrollView, View, useWindowDimensions, type GestureResponderEvent, type ScrollViewProps, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ground, LeafButton, PaleFlower, RoundButton, Segments, duration as motionDuration, ease, springOf, usePageFrame, type ButtonKind } from "@naturecare/ui";
import { Icon, Text, UiContext, useFit, useMotion, useTheme, toneColors, type Tone } from "./base";
export { Icon, Text, UiContext, useFit, useLetters, useMotion, useSystemReducedMotion, useTheme, themes, toneColors, type Tone } from "./base";
export { Sheet, useKeyboardHold, type Anchor } from "./Sheet";

/** Horizontal strip for RTL: starts at the right edge, and fades its edges where more chips hide (Dqnamo Scroll Fade List, roadmap ع4). */
export function RtlStrip({ fade, ...props }: ScrollViewProps & { fade?: string }) {
  const ref = useRef<React.ElementRef<typeof ScrollView>>(null),
    placed = useRef(false),
    width = useRef(0),
    content = useRef(0);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = (x: number) => {
    const max = content.current - width.current;
    const next = { left: max > 4 && x > 4, right: max > 4 && x < max - 4 };
    setEdges((e) => (e.left === next.left && e.right === next.right ? e : next));
  };
  const edge = (side: "left" | "right", color: string) => (
    <LinearGradient
      pointerEvents="none"
      colors={side === "left" ? [color, color + "00"] : [color + "00", color]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={{ position: "absolute", top: 0, bottom: 0, [side]: 0, width: 28 }}
    />
  );
  return (
    <View style={{ position: "relative" }}>
      <ScrollView
        {...props}
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(event) => {
          measure(event.nativeEvent.contentOffset.x);
          props.onScroll?.(event);
        }}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.width;
          if (width.current && next !== width.current) ref.current?.scrollToEnd({ animated: false });
          width.current = next;
          measure(Math.max(0, content.current - next));
          props.onLayout?.(event);
        }}
        onContentSizeChange={(w, h) => {
          content.current = w;
          if (w && !placed.current) {
            ref.current?.scrollToEnd({ animated: false });
            placed.current = true;
          }
          measure(Math.max(0, w - width.current));
          props.onContentSizeChange?.(w, h);
        }}
      />
      {!!fade && edges.left && edge("left", fade)}
      {!!fade && edges.right && edge("right", fade)}
    </View>
  );
}
/** A button of the app. One main button on a page, on its own colour; `outline` the quiet one beside it, on a tint; `accent` gold, for what
 *  waits for him; `compact` the small one inside a card or a line. */
export function Button({ label, onPress, icon, color, outline = false, accent = false, compact = false, disabled = false, busy, style, testID, about }: {
  label: string;
  /** What it is about, for a screen reader, where several buttons on a page say the same word. */
  about?: string;
  onPress: (event: GestureResponderEvent) => void;
  icon?: string; color?: string; outline?: boolean; accent?: boolean; compact?: boolean; field?: boolean; disabled?: boolean; busy?: boolean;
  style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const { colors } = useTheme();
  // Existing forms already bind their progress text and disabled state to the pending request.
  const pending = busy ?? (disabled && /^جار[ٍي]?\s/.test(label));
  const kind: ButtonKind = outline ? (color === colors.red ? "dangerQuiet" : "second") : color === colors.red ? "danger" : accent ? "gold" : "main";
  // The red and the green of words are pale at night: under white words a filled button takes the ground made for it.
  const own = color && color !== colors.red && color !== colors.green && color !== colors.primary && color !== colors.action ? color : undefined;
  const ground = outline ? (color === colors.green ? colors.successFill : color === colors.warning ? colors.warningFill : undefined) : own;
  return (
    <LeafButton testID={testID} label={label} name={about ? label + ": " + about : undefined} onPress={onPress} kind={kind} size={compact ? "small" : "medium"} icon={icon} busy={pending} disabled={disabled}
      ground={ground} ink={outline && color ? color : undefined} lines={Platform.OS === "web" || label.length > 18 ? 2 : 1} style={style} />
  );
}
/** A state in one word with its icon. It has no ground of its own: what stands beside it does. */
export function StatusBadge({ label, color, tone, icon }: { label: string; color?: string; tone?: Tone; icon?: string }) {
  const { colors, s } = useTheme();
  const ink = tone ? toneColors(colors, tone).ink : color || colors.primary;
  return (
    <View style={[s.row, { alignSelf: "flex-end", flexShrink: 1, gap: 5, minHeight: 24 }]}>
      {icon && <Icon name={icon} size={16} color={ink} />}
      <Text style={{ fontSize: 13, fontWeight: "600", color: ink }}>{label}</Text>
    </View>
  );
}
/** The head of a page that was opened from another one: the way back, and its name. */
export function BackBar({ label, onPress, title }: { label: string; onPress: () => void; title?: string }) {
  const { s } = useTheme();
  // The house gives the page its head and its way back.
  if (usePageFrame().back) return null;
  return (
    <View style={[s.row, { gap: 12, minHeight: 60 }]}>
      {/* RTL: "back" points to the right, where the reader came from. */}
      <RoundButton icon="back" label={label} onPress={onPress} style={{ marginHorizontal: -2 }} />
      {!!title && <Text accessibilityRole="header" style={[s.pageTitle, { flex: 1 }]}>{title}</Text>}
    </View>
  );
}
/** The parts of one place, and a piece of paper that slides under the chosen one. */
export function SegmentTabs<K extends string>({ items, value, onChange }: { items: { key: K; label: string; badge?: number }[]; value: K; onChange: (k: K) => void }) {
  return <Segments items={items.map(({ key, label, badge }) => ({ key, label, name: label, count: badge || undefined }))} value={value} onChange={onChange} />;
}
/** Copies, and says so where it was pressed: the icon turns into a check for a moment. */
export function CopyButton({ value, label, compact }: { value: string; label: string; compact?: boolean }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(t);
  }, [done]);
  return <RoundButton icon={done ? "check" : "copy"} label={done ? "تم النسخ" : "نسخ " + label} size={compact ? 44 : 48} quiet={compact} box={!compact}
    onPress={() => { void import("expo-clipboard").then((c) => c.setStringAsync(value)).then(() => setDone(true)).catch(() => {}); }} />;
}
/** A part of the page that opens and closes; its arrow turns with it. */
export function Accordion({ title, children, initiallyOpen = false, testID, tool, subtitle }: { subtitle?: string; tool?: React.ReactNode; title: string; children: React.ReactNode; initiallyOpen?: boolean; testID?: string }) {
  const { colors, s } = useTheme();
  const [open, setOpen] = useState(initiallyOpen);
  const turn = useAnimatedValue(initiallyOpen ? 1 : 0);
  const motion = useMotion();
  useEffect(() => {
    if (motion) Animated.spring(turn, { toValue: open ? 1 : 0, ...springOf("fold"), useNativeDriver: Platform.OS !== "web", isInteraction: false }).start();
    else turn.setValue(open ? 1 : 0);
  }, [open, motion, turn]);
  return (
    <Ground testID={testID}>
      <View style={[s.row, { paddingHorizontal: 16, flexWrap: "wrap" }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={subtitle ? title + " " + subtitle : title} aria-expanded={open} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
          style={({ pressed }) => [s.row, { minHeight: 56, flex: 1, justifyContent: "space-between", opacity: pressed ? 0.7 : 1 }]}>
          {subtitle ? <View style={[s.row, { gap: 6, flexShrink: 1, flexWrap: "wrap" }]}>
            <Icon name="box" size={20} /><Text style={{ fontWeight: "700" }}>{title}</Text>
            <Text style={{ fontSize: 13, color: colors.muted }}>{subtitle}</Text>
          </View> : <Text style={{ fontWeight: "700", fontSize: 16, flex: 1 }}>{title}</Text>}
          <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: subtitle ? ["-90deg", "0deg"] : ["90deg", "-90deg"] }) }] }}>
            <Icon name="chev" size={18} color={colors.muted} />
          </Animated.View>
        </Pressable>
        {tool}
      </View>
      {open && <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>{children}</View>}
    </Ground>
  );
}
/** A switch: its knob slides and the track takes the colour. RTL: on stands at the left, where the line ends. */
export function FlexSwitch({ value, onChange, label, testID }: { value: boolean; onChange: (v: boolean) => void; label: string; testID?: string }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const pos = useAnimatedValue(value ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.spring(pos, { toValue: value ? 1 : 0, ...springOf("choice"), useNativeDriver: false }).start();
    else pos.setValue(value ? 1 : 0);
  }, [value, motion, pos]);
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityLabel={label} aria-checked={value} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} hitSlop={8} style={{ minWidth: 54, minHeight: 48, justifyContent: "center" }}>
      <Animated.View style={{ width: 54, height: 34, borderRadius: 17, backgroundColor: pos.interpolate({ inputRange: [0, 1], outputRange: [colors.rule, colors.action] }) }}>
        <Animated.View style={{ position: "absolute", top: 3, right: pos.interpolate({ inputRange: [0, 1], outputRange: [3, 23] }), width: 28, height: 28, borderRadius: 14, backgroundColor: "#FFFFFF", boxShadow: "0px 2px 6px rgba(0,20,8,0.35)" }} />
      </Animated.View>
    </Pressable>
  );
}
/**
 * A bottom-bar label. It stays on one line and shrinks to fit its slot rather than wrap or cut off ("بيع خا…" on a
 * narrow phone with large system text); the system text size is capped so five slots still fit at 360dp.
 */
export function TabLabel({ children, color, size = 12 }: { children: string; color: string; size?: number }) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      maxFontSizeMultiplier={1.25}
      style={{ fontSize: size, fontWeight: "700", color, textAlign: "center", alignSelf: "stretch", paddingHorizontal: 2 }}
    >
      {children}
    </Text>
  );
}
/** A number that rolls from its previous value to the new one (Motion UI 1), instant with reduced motion. */
export function RollingNumber({ value, format, style, lines, testID }: { value: number; format: (n: number) => string; style?: TextProps["style"]; lines?: number; testID?: string }) {
  const motion = useMotion();
  const [shown, setShown] = useState(value);
  const [precision, setPrecision] = useState(Number.isInteger(value) ? 0 : 2);
  const from = useRef(value);
  useEffect(() => {
    if (!motion || from.current === value) {
      from.current = value;
      setShown(value);
      setPrecision(Number.isInteger(value) ? 0 : 2);
      return;
    }
    const start = from.current, delta = value - start, began = Date.now();
    // Whole-number counters keep their integer steps. Custody may contain cents after a peer transfer, including
    // a transition from/to a whole amount: never round the final money away while its accessible name stays exact.
    setPrecision(Number.isInteger(start) && Number.isInteger(value) ? 0 : 2);
    let frame = 0, active = true;
    const tick = () => {
      if (!active) return;
      const t = Math.min(1, (Date.now() - began) / 400);
      const next = t === 1 ? value : start + delta * (1 - Math.pow(1 - t, 3));
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [value, motion]);
  const rounded = precision ? Math.round(shown * 100) / 100 : Math.round(shown);
  return <Text testID={testID} numberOfLines={lines} style={style} accessibilityLabel={format(value)}>{format(rounded)}</Text>;
}
/** A surface: one thing and what belongs to it. */
export function Card({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { s } = useTheme();
  return <Ground testID={testID} style={[s.card, style]}>{children}</Ground>;
}
export function Hero({
  label,
  value,
  icon = "wallet",
  detail,
}: {
  label: string;
  value: string;
  icon?: string;
  detail?: string;
}) {
  const { colors, s } = useTheme();
  const fit = useFit(), { width } = useWindowDimensions();
  return (
    <LinearGradient
      colors={[colors.navy, colors.navy]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.hero}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
        <View style={s.row}>
          <Text style={{ color: colors.headerText, fontSize: 14, flex: 1 }}>
            {label}
          </Text>
          <Icon name={icon} color={colors.headerText} size={28} />
        </View>
        <Text
          testID="hero-value"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={{
            // The page's margins and its own.
            fontSize: fit(value, Math.min(width, 760) - 36 - 44, 30),
            fontWeight: "700",
            color: "#fff",
          }}
        >
          {value}
        </Text>
        {!!detail && (
          <Text style={{ color: colors.headerText, fontSize: 13 }}>
            {detail}
          </Text>
        )}
      </View>
    </LinearGradient>
  );
}
/** Nothing here yet: the pale flower with what belongs here in its heart, what that means, and the way on when there is one. */
export function Empty({ title = "لا توجد بيانات بعد", detail, icon = "box", testID, children }: {
  title?: string; detail?: string; icon?: string; testID?: string;
  /** An optional way forward under the text (one action). */ children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={{ alignItems: "center", paddingVertical: 30, paddingHorizontal: 20, gap: 6 }}>
      <PaleFlower icon={icon} />
      <Text style={{ fontWeight: "700", fontSize: 20, textAlign: "center", marginTop: 8 }}>{title}</Text>
      {detail && <Text style={{ color: colors.muted, textAlign: "center", maxWidth: 420 }}>{detail}</Text>}
      {children && <View style={{ marginTop: 12, alignSelf: "stretch", alignItems: "center" }}>{children}</View>}
    </View>
  );
}
export type ScreenMotionKind = "fade" | "forward" | "back";
const screenMotion = {
  fade: { duration: motionDuration.feedback, distance: 0, opacity: 0.94 },
  forward: { duration: motionDuration.enter, distance: -28, opacity: 0.88 },
  back: { duration: motionDuration.enter, distance: 28, opacity: 0.88 },
} satisfies Record<ScreenMotionKind, { duration: number; distance: number; opacity: number }>;

export function Motion({
  children,
  identity,
  testID,
  fill = true,
  kind = "fade",
}: {
  children: React.ReactNode;
  identity: string;
  testID?: string;
  fill?: boolean;
  kind?: ScreenMotionKind;
}) {
  const a = useAnimatedValue(1);
  const motion = useMotion();
  const previous = useRef(identity);
  const [moving, setMoving] = useState<number|null>(null);
  const {prefs}=useContext(UiContext);
  const bar=placeOrder(parseTabs(prefs.navTabs,prefs.privateProfit)).join(",");
  const { width, height } = useWindowDimensions();
  const { duration, distance, opacity } = screenMotion[kind];
  useLayoutEffect(() => {
    const order=bar.split(",");
    const origin=order.indexOf(previous.current),destination=order.indexOf(identity);
    const changed = previous.current !== identity;
    previous.current = identity;
    a.stopAnimation();
    if (!motion || !changed) {
      a.setValue(1);
      setMoving(null);
      return;
    }
    let live = true;
    const settle = () => {
      if (!live) return;
      a.stopAnimation();
      a.setValue(1);
      setMoving(null);
    };
    // Destinations on the RTL bar follow the actual order picked by this captain.
    const delta=kind==="fade" && origin>=0 && destination>=0 ? Math.sign(origin-destination)*18 : distance;
    setMoving(delta);
    a.setValue(0);
    const run = Animated.timing(a, {
      toValue: 1,
      duration,
      easing: ease.out,
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    });
    // Native transitions can be interrupted by backgrounding or rapid navigation. A starting offset is temporary.
    const deadline = setTimeout(settle, duration + 120);
    const appState = AppState.addEventListener("change", settle);
    run.start(({ finished }) => { if (finished) settle(); });
    return () => {
      live = false;
      clearTimeout(deadline);
      appState.remove();
      run.stop();
      a.setValue(1);
    };
  }, [identity, motion, a, duration, width, height, bar, kind, distance]);
  return (
    <Animated.View
      testID={testID}
      style={{
        flex: fill ? 1 : undefined,
        minWidth: 0,
        alignSelf: "stretch",
        ...(motion && moving!==null && {
          opacity: a.interpolate({ inputRange: [0, 1], outputRange: [opacity, 1] }),
          ...(moving !== 0 && { transform: [
            { translateX: a.interpolate({ inputRange: [0, 1], outputRange: [moving, 0] }) },
            { scale: a.interpolate({ inputRange: [0, 1], outputRange: [kind==="back"?1.009:.991, 1] }) },
          ] }),
        }),
      }}
    >
      {children}
    </Animated.View>
  );
}
