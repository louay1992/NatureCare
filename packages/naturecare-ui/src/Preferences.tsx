// The preferences vocabulary, one for both apps (owner, 2 December 2026: «رتّب ونسّق وقسّم تفضيلات الكابتن بنفس طريقة
// تفضيلات المسوّقة»). A bar of section tiles, grouped cards with divided rows, a row with a trailing control, a segmented
// choice, an action row, and the footer that holds the «N تغييرات» bar and guards leaving with changes not applied.
//
// Motion map (development plan §8; durations from ./motion):
//   - Section bar: one highlight slides under the tiles (220ms ease-in-out, as the choice pill); each tile's icon and label cross-fade to the
//     on-brand colour exactly as the highlight passes under them, and the newly chosen icon pops once. A gold dot pops
//     on a section that holds changes not applied yet.
//   - Section body: enters from the side of the tile that was chosen (right-to-left: a later section from the left),
//     and its groups fade in one after another.
//   - Segmented choice: the pill slides to the chosen option; labels cross-fade under it like the tiles.
//   - Footer: the shared «N تغييرات» bar (ChangesBar: rises once, the count pops). Leaving with changes raises a short
//     question in the same place; while «اعتماد والخروج» saves, it carries the breathing NatureCare logo.
// Reduced motion: every change lands at once; nothing slides, pops or breathes.
// Layout is right-to-left by hand (row-reverse, right-aligned text), as in both apps.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { AnimatedLogo } from "./AnimatedLogo";
import { StateGlyph } from "./StateGlyph";
import { ScreenTransition } from "./ScreenTransition";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme, type UITheme } from "./theme";
import { Chevron, digits, rtlRow, T, touch } from "./internal";
import { Segmented, type SegmentOption } from "./Segmented";
import { ChangesBar } from "./ChangesBar";
import { PendingDot } from "./PendingDot";
import { changesCount } from "./draft";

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
        <PendingDot on={!!item.dot} testID={"pref-dot-" + item.key} />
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
function IconChip({ icon, tone = "brand" }: { icon?: ReactNode; tone?: "brand" | "danger" }) {
  const theme = useUITheme();
  if (!icon) return null;
  return <View style={{ width: 34, height: 34, borderRadius: theme.radius.sm, backgroundColor: tone === "danger" ? theme.dangerSoft : theme.brandSoft, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{icon}</View>;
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

/** A row that opens or does something: the chevron points the way forward. Pressing highlights its background;
 *  a full-width row never scales (that reads as the screen squishing). */
export function PrefAction({ icon, title, detail, onPress, disabled, tone = "brand", badge = 0, value, testID }: {
  icon?: ReactNode; title: string; detail?: string; onPress: () => void; disabled?: boolean; tone?: "brand" | "danger";
  /** Something waiting behind the row (a count in red). */
  badge?: number;
  /** A short value on the trailing side (a version, a state). */
  value?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title + (badge ? `، ${digits(badge)}` : "") + (value ? `، ${value}` : "")} accessibilityHint={detail}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ opacity: disabled ? 0.45 : 1, backgroundColor: pressed ? theme.surfaceAlt : "transparent" })}>
      <View style={[rtlRow, rowPadding(theme), { gap: 12, minHeight: touch + 8 }]}>
        <IconChip icon={icon} tone={tone} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <T bold color={tone === "danger" ? theme.danger : theme.ink}>{title}</T>
          {!!detail && <T size={13} color={theme.inkSoft}>{detail}</T>}
        </View>
        {!!value && <T size={12} bold color={theme.inkSoft} style={{ fontVariant: ["tabular-nums"] }}>{value}</T>}
        {badge > 0 && (
          <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", backgroundColor: theme.danger }}>
            <T size={11} bold center fixed color="#FFFFFF" style={{ lineHeight: 15 }}>{badge > 99 ? "99+" : digits(badge)}</T>
          </View>
        )}
        {tone !== "danger" && <Chevron color={theme.inkSoft} />}
      </View>
    </Pressable>
  );
}

export type PrefOption<K extends string> = SegmentOption<K>;

/** A labelled segmented choice (see Segmented): the row's icon, title and detail above the options. */
export function PrefChoice<K extends string>({ icon, title, detail, options, value, onChange, disabled, testID }: {
  icon?: ReactNode; title: string; detail?: string; options: PrefOption<K>[]; value: K; onChange: (key: K) => void; disabled?: boolean; testID?: string;
}) {
  const theme = useUITheme();
  return (
    <View testID={testID} style={[rowPadding(theme), { gap: 10, minHeight: touch + 8 }]}>
      <View style={[rtlRow, { gap: 12 }]}>
        <IconChip icon={icon} />
        <RowText title={title} detail={detail} />
      </View>
      <Segmented label={title} options={options} value={value} onChange={onChange} disabled={disabled} />
    </View>
  );
}

type BarState = "idle" | "busy";

/**
 * The foot of a preferences screen, the same pattern as every setting that waits for a confirmation (owner,
 * 2 December 2026): while the draft differs from what is applied, the «N تغييرات · تجاهل · مراجعة» bar (ChangesBar);
 * otherwise nothing: the foot slides away. Leaving with changes raises a short question in the same place:
 * apply and leave, leave without saving, or keep editing. `apply` saves (and rejects with a message on failure); it
 * receives the point that was pressed, for a reveal that starts there.
 */
export function PrefDraftFooter({ changes, onReview, onDiscard, apply, leaving, onLeft, onStay, testID = "prefs-footer" }: {
  changes: number;
  onReview: () => void;
  onDiscard: () => void;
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
  const rise = useRef(new Animated.Value(0)).current;
  const asking = leaving && changes > 0;
  // The question stays on screen while it fades out (150ms), then the bar fades back in its place.
  const [question, setQuestion] = useState(asking);
  if (asking && !question) setQuestion(true);
  useEffect(() => {
    if (asking) {
      rise.setValue(0);
      // Under reduced motion the question only fades in.
      Animated.timing(rise, { toValue: 1, duration: reduced ? 150 : 220, easing: ease.out, useNativeDriver: native }).start();
      return;
    }
    Animated.timing(rise, { toValue: 0, duration: 150, easing: ease.out, useNativeDriver: native }).start(({ finished }) => { if (finished) setQuestion(false); });
  }, [asking, reduced, rise]);
  // Shown only while something waits for approval (owner, 2 December 2026): a change, the way-out question or a save in
  // flight. It slides up from the bottom edge when needed and back down when not, so the screen never jumps by its height
  // in one frame. Mounted fresh with changes, the bar inside only fades: a first change is one motion, not two.
  const wanted = changes > 0 || asking || question || state !== "idle";
  const [present, setPresent] = useState(wanted);
  // Adjusted during render: it appears at once, and with reduced motion it also leaves at once (no slide to wait for).
  if (wanted && !present) setPresent(true);
  if (!wanted && present && reduced) setPresent(false);
  const [height, setHeight] = useState(0);
  // While the foot slides away, the bar keeps the last count, so it leaves with the foot as one piece instead of fading
  // on its own.
  const [lastCount, setLastCount] = useState(changes);
  if (changes > 0 && changes !== lastCount) setLastCount(changes);
  const slide = useRef(new Animated.Value(wanted ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { slide.setValue(wanted ? 1 : 0); return; }
    const move = Animated.timing(slide, { toValue: wanted ? 1 : 0, duration: wanted ? duration.enter : duration.exit, easing: ease.out, useNativeDriver: native });
    move.start(({ finished }) => { if (finished && !wanted) setPresent(false); });
    return () => move.stop();
  }, [wanted, reduced, slide]);
  const run = async (event: GestureResponderEvent | null) => {
    if (flight.current) return;
    flight.current = true;
    setError("");
    // A save on the phone takes a few milliseconds: the waiting logo shows only when it is slower than that.
    const slow = setTimeout(() => setState("busy"), 160);
    try {
      await apply({ x: event?.nativeEvent.pageX ?? 0, y: event?.nativeEvent.pageY ?? 0 });
      clearTimeout(slow);
      setState("idle");
      onLeft(true);
    } catch (problem) {
      clearTimeout(slow);
      setState("idle");
      setError((problem as Error)?.message || "تعذّر حفظ التفضيلات. حاول مجدداً.");
    } finally {
      flight.current = false;
    }
  };
  const busy = state === "busy";
  if (!present) return null;
  return (
    <Animated.View testID={testID} pointerEvents={wanted ? "auto" : "none"} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={{ gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: theme.surface, borderTopWidth: 1, borderColor: theme.line,
        shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: -3 }, elevation: 6,
        opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [height || 80, 0] }) }] }}>
      {!!error && asking && (
        <View accessibilityRole="alert" style={[rtlRow, { gap: 8, padding: 10, borderRadius: theme.radius.md, backgroundColor: theme.dangerSoft }]}>
          <StateGlyph meaning="problem" size={20} />
          <T size={13} bold color={theme.danger} style={{ flex: 1 }}>{error}</T>
        </View>
      )}
      {question ? (
        <Animated.View testID="prefs-leave" pointerEvents={asking ? "auto" : "none"}
          style={{ gap: 10, opacity: rise, transform: [{ translateY: reduced || !asking ? 0 : rise.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
          <T size={14} color={theme.inkSoft} accessibilityLiveRegion="polite">{`لم تُعتمد تغييراتك بعد (${changesCount(Math.max(1, changes))}). اعتمادها قبل الخروج؟`}</T>
          <View style={[rtlRow, { gap: 8 }]}>
            <BarButton label="اعتماد والخروج" kind="primary" busy={busy} onPress={(event) => void run(event)} testID="prefs-leave-apply" />
            <BarButton label="الخروج دون حفظ" kind="outline" disabled={busy} onPress={() => onLeft(false)} testID="prefs-leave-discard" />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="متابعة التعديل" disabled={busy} onPress={onStay}
            style={({ pressed }) => ({ alignSelf: "center", minHeight: touch, justifyContent: "center", paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 })}>
            <T size={13} bold color={theme.brand} style={{ textDecorationLine: "underline" }}>متابعة التعديل</T>
          </Pressable>
        </Animated.View>
      ) : (
        <ChangesBar count={wanted ? changes : lastCount} onDiscard={onDiscard} onReview={onReview} disabled={busy} />
      )}
    </Animated.View>
  );
}

function BarButton({ label, kind, busy, disabled, onPress, testID }: {
  label: string; kind: "primary" | "outline"; busy?: boolean; disabled?: boolean; onPress: (event: GestureResponderEvent) => void; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const fill = kind === "primary" ? theme.brandFill ?? theme.brand : "transparent";
  const ink = kind === "outline" ? theme.brand : theme.onBrand;
  const style: StyleProp<ViewStyle> = [rtlRow, {
    flex: 1, minHeight: 52, borderRadius: 26, justifyContent: "center", gap: 8, paddingHorizontal: kind === "outline" ? 10 : 14, paddingVertical: 4,
    backgroundColor: fill, borderWidth: kind === "outline" ? 1.5 : 0, borderColor: theme.brand, opacity: disabled && !busy ? 0.5 : 1,
  }];
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy} onPress={onPress}
      onPressIn={() => { if (!reduced) Animated.timing(scale, { toValue: 0.97, duration: duration.press, easing: ease.out, useNativeDriver: native }).start(); }}
      onPressOut={() => { Animated.timing(scale, { toValue: 1, duration: duration.press, easing: ease.out, useNativeDriver: native }).start(); }}
      style={{ flex: 1 }}>
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        {busy && (
          // The breathing emblem on its own cream disc, so the green petals read on any brand colour.
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}>
            <AnimatedLogo size={26} mode="wait" label="جارٍ الاعتماد" />
          </View>
        )}
        <T size={16} bold center numberOfLines={2} color={ink} style={{ flexShrink: 1, lineHeight: 22 }}>{label}</T>
      </Animated.View>
    </Pressable>
  );
}
