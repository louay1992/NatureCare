// «3 تغييرات · تجاهل · مراجعة» (development plan §4, «المظهر 2»; owner, 2 December 2026: in every setting that needs
// a confirmation). A sticky bar at the foot of a settings surface while her choices differ from what is applied.
// Nothing applies until she reviews and confirms; the surface may preview live meanwhile.
//
// The flower beside the count is the logo's own eight leaves round a gold pearl (owner, 25 December 2026): one leaf lights
// for each change and goes out when it is taken back. Given the `changes`, the count is a button too: the bar opens
// upwards and shows each one, before ← after, with its own undo, without leaving the screen.
//
// Motion map (durations from ./motion; every curve here is ease out):
//   - A leaf lights in 180ms (0.6 -> 1 and its light), 30ms after the one before it; it goes out in 120ms. The bar's opened
//     part rises 8 points in 180ms while its arrow turns; closing is at once, so the screen under it is hers again.
//   - One slot holds the idle line and the bar at the same height (touch + 8), so the surface above never jumps. They
//     cross-fade over 150ms; the bar also rises 14 points in 240ms with the first change and sinks away in 160ms when
//     the last one is taken back. A bar that comes back already holding changes (after «متابعة التعديل») only fades in.
//   - Further changes pop the count a little (1.06: 60ms up, 90ms back), since it fires many times a session.
//   - Buttons, the row undo included, press to 0.97 over 120ms and come back in 180ms.
//   - A review row arrives 45ms after the one above it, capped at the third row (220ms). The host animates its exit and
//     the reflow (opacity only, so a leaving row never crosses the one sliding up).
// Reduced motion: fades only (150ms), no rise, no pop; a button's press dip lands at once instead of easing (pressTo).
// Layout is right-to-left by hand (row-reverse, right-aligned text), as in both apps.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { landRun } from "./readableFade";
import { Landing } from "./Landing";
import { changesCount, type Change } from "./draft";
import { duration, ease, native, pressTo } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T, touch } from "./internal";
import { kitShadow } from "./shadow";
import { arabicDigits } from "./steps";

const FADE = 150;

/** `#rrggbb` with an alpha; any other colour is returned as it is. */
function alpha(color: string, a: number) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const run = (value: Animated.Value, toValue: number, ms: number) => Animated.timing(value, { toValue, duration: ms, easing: ease.out, useNativeDriver: native }).start();

/** A pressable that dips to 0.97 over 120ms and comes back in 120ms (at once under reduced motion, so it still shows). */
export function Press({ label, onPress, disabled, expanded, style, children, testID }: {
  label: string; /** It opens and closes something: said as its state. */ expanded?: boolean; onPress: () => void; disabled?: boolean; style: object | ((pressed: boolean) => object); children: ReactNode; testID?: string;
}) {
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, expanded }} aria-expanded={expanded} disabled={disabled} onPress={onPress}
      onPressIn={() => { setPressed(true); pressTo(scale, 0.97, duration.press, reduced); }}
      onPressOut={() => { setPressed(false); pressTo(scale, 1, duration.feedback, reduced); }}>
      <Animated.View style={[typeof style === "function" ? style(pressed) : style, { opacity: disabled ? 0.5 : 1, transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

const LEAVES = 8;

/** The logo's leaves round its pearl, one lit for each change (all eight from the eighth on; the words carry the number). */
function ChangesFlower({ count, size, rest, lit }: { count: number; size: number; rest: string; lit: string }) {
  const reduced = useReduceMotion();
  const [leaves] = useState(() => Array.from({ length: LEAVES }, (_, i) => new Animated.Value(i < count ? 1 : 0)));
  const last = useRef(count);
  useEffect(() => {
    const before = last.current;
    last.current = count;
    if (before === count) return;
    leaves.forEach((leaf, i) => {
      const on = i < count;
      if (on === i < before) return;
      if (reduced) { leaf.setValue(on ? 1 : 0); return; }
      Animated.timing(leaf, { toValue: on ? 1 : 0, duration: on ? duration.feedback : duration.press, delay: on ? (i - Math.min(before, LEAVES)) * 30 : 0, easing: ease.out, useNativeDriver: native }).start();
    });
  }, [count, reduced, leaves]);
  const wide = size * 0.25, tall = size * 0.36, pearl = size * 0.24;
  const shape = { position: "absolute" as const, width: wide, height: tall, left: (size - wide) / 2, top: (size - tall) / 2,
    borderTopLeftRadius: wide, borderTopRightRadius: wide, borderBottomLeftRadius: wide / 3, borderBottomRightRadius: wide / 3 };
  const at = (i: number) => [{ rotate: `${i * 45}deg` }, { translateY: -(size - tall) / 2 }];
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      {leaves.map((_, i) => <View key={i} style={[shape, { backgroundColor: rest, transform: at(i) }]} />)}
      {leaves.map((leaf, i) => <Animated.View key={i} style={[shape, { backgroundColor: lit, opacity: leaf,
        transform: [...at(i), { scale: leaf.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]} />)}
      <View style={{ position: "absolute", width: pearl, height: pearl, borderRadius: pearl, left: (size - pearl) / 2, top: (size - pearl) / 2, backgroundColor: lit }} />
    </View>
  );
}

/**
 * Shown while `count` is above zero; `idle` (a short line on how the surface applies) takes its place otherwise, in
 * the same slot. Keep it mounted: it plays its own entrance and exit.
 */
export function ChangesBar({ count, onDiscard, onReview, disabled = false, idle, changes, onUndo, action, numerals = "latin", testID = "changes-bar" }: {
  count: number;
  /** «تجاهل». Left out when the changes are not hers to drop (a price that moved). */
  onDiscard?: () => void;
  /** «مراجعة», unless `action` takes its place. */
  onReview?: () => void;
  disabled?: boolean; idle?: ReactNode;
  /** The changes themselves: the count then opens the bar and lists them, each with its undo (`onUndo`). */
  changes?: Change[]; onUndo?: (key: string) => void;
  /** One press approves from the bar itself, named by what it does («اعرض 12 منتجاً»): for a surface where every change is
   *  already in sight, so a review of its own would only be a step more. */
  action?: { label: string; onPress: () => void; disabled?: boolean; testID?: string };
  numerals?: "latin" | "arabic"; testID?: string;
}) {
  const narrow = useWindowDimensions().width < 380;
  const [wantsOpen, setWantsOpen] = useState(false);
  const canOpen = !!changes?.length && count > 0, open = wantsOpen && canOpen;
  // Closed again by itself once nothing is left to show, so the next change does not find it open.
  if (wantsOpen && !canOpen) setWantsOpen(false);
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [shown, setShown] = useState(count > 0);
  // While sinking away the bar keeps reading the last count, not «0».
  const [label, setLabel] = useState(count);
  // Rendered as a hardware layer only while it moves, so its shadow does not ghost on Android during the fade.
  const [moving, setMoving] = useState(count > 0);
  const fade = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(count > 0 ? 1 : 0)).current;
  const quiet = useRef(new Animated.Value(count > 0 ? 0 : 1)).current;
  const turn = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const last = useRef(count);
  // The bar holds the way to her review: it ends whole even if its fade never reports, unless it is already sinking away.
  const appearIn = (ms: number) => landRun(Animated.timing(fade, { toValue: 1, duration: ms, easing: ease.out, useNativeDriver: native }),
    () => { if (last.current > 0) { fade.setValue(1); lift.setValue(1); setMoving(false); } }, ms);
  useEffect(() => {
    // Mounted with changes already (the bar back from the leave question): a short fade only.
    if (count > 0) appearIn(FADE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const before = last.current;
    last.current = count;
    if (count > 0) {
      setLabel(count);
      setShown(true);
      if (before === 0) {
        setMoving(true);
        run(quiet, 0, FADE);
        appearIn(reduced ? FADE : 240);
        if (!reduced) run(lift, 1, 240); else lift.setValue(1);
      } else if (before !== count && !reduced) {
        Animated.sequence([
          Animated.timing(pop, { toValue: 1.06, duration: 60, easing: ease.out, useNativeDriver: native }),
          Animated.timing(pop, { toValue: 1, duration: 90, easing: ease.out, useNativeDriver: native }),
        ]).start();
      }
    } else if (before > 0) {
      setMoving(true);
      landRun(Animated.timing(quiet, { toValue: 1, duration: FADE, easing: ease.out, useNativeDriver: native }), () => { if (last.current === 0) quiet.setValue(1); }, FADE);
      if (!reduced) run(lift, 0, 160);
      // Gone even if its fade never reports, so it never lies over the line that takes its place.
      landRun(Animated.timing(fade, { toValue: 0, duration: reduced ? FADE : 160, easing: ease.out, useNativeDriver: native }),
        () => { if (last.current === 0) { setShown(false); setMoving(false); } }, reduced ? FADE : 160);
    }
  }, [count, reduced, fade, lift, quiet, pop]);
  useEffect(() => { if (reduced) turn.setValue(open ? 1 : 0); else run(turn, open ? 1 : 0, duration.feedback); }, [open, reduced, turn]);
  const fill = theme.brandFill ?? theme.brand;
  const text = numerals === "arabic" ? changesCount(label).replace(/\d+/, (n) => arabicDigits(Number(n))) : changesCount(label);
  const chip = [rtlRow, { gap: narrow ? 5 : 7, minHeight: touch - 8, paddingRight: 6, paddingLeft: narrow ? 8 : 12, borderRadius: 999, backgroundColor: alpha(theme.onBrand, 0.16) }];
  const counted = <>
    <ChangesFlower count={label} size={narrow ? 22 : 26} rest={alpha(theme.onBrand, 0.3)} lit={theme.gold} />
    <T size={14} bold color={theme.onBrand} maxFontSizeMultiplier={1.3} numberOfLines={1}>{text}</T>
  </>;
  return (
    <View style={{ minHeight: touch + 8, justifyContent: "center" }}>
      {idle != null && (
        <Animated.View pointerEvents={count > 0 ? "none" : "box-none"} aria-hidden={count > 0} importantForAccessibility={count > 0 ? "no-hide-descendants" : "auto"}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: touch + 8, justifyContent: "center", opacity: quiet }}>
          {idle}
        </Animated.View>
      )}
      {shown && (
        <Animated.View testID={testID} pointerEvents={count > 0 ? "auto" : "none"} renderToHardwareTextureAndroid={moving} style={{
          backgroundColor: fill, borderRadius: (touch + 8) / 2, padding: 4, minHeight: touch + 8, opacity: fade,
          transform: [{ translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
          boxShadow: kitShadow.bar,
        }}>
          {open && (
            <Landing from={{ y: 8 }} ms={duration.feedback} gentle testID={`${testID}-list`} style={{ padding: 4, paddingBottom: 8 }}>
              <ScrollView style={{ maxHeight: 232 }} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
                {changes!.map((change) => <ChangeRow key={change.key} still change={change} onUndo={onUndo} disabled={disabled} />)}
              </ScrollView>
            </Landing>
          )}
          <View style={[rtlRow, { gap: 4 }]}>
            <Animated.View accessible={!canOpen} accessibilityRole={canOpen ? undefined : "text"} accessibilityLiveRegion="polite" accessibilityLabel={canOpen ? undefined : `${text} لم تُعتمد بعد`}
              style={{ transform: [{ scale: pop }] }}>
              {canOpen ? (
                <Press label={`${text} لم تُعتمد بعد، ${open ? "إخفاؤها" : "عرضها"}`} expanded={open} onPress={() => setWantsOpen(!open)} testID={`${testID}-count`}
                  style={[...chip, { minHeight: touch }]}>
                  {counted}
                  {!narrow && <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
                    <Svg width={16} height={16} viewBox="0 0 24 24"><Path d="M6 15 L12 9 L18 15" stroke={theme.onBrand} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
                  </Animated.View>}
                </Press>
              ) : <View style={chip}>{counted}</View>}
            </Animated.View>
            {!action && <View style={{ flex: 1, minWidth: 0 }} />}
            {!!onDiscard && <Press label="تجاهل التغييرات" disabled={disabled} onPress={onDiscard} testID={`${testID}-discard`}
              style={{ minWidth: touch, minHeight: touch, alignItems: "center", justifyContent: "center", paddingHorizontal: action ? 0 : narrow ? 10 : 14, borderRadius: 999 }}>
              {action ? <UndoGlyph color={theme.onBrand} /> : <T size={14} bold color={theme.onBrand} maxFontSizeMultiplier={1.3}>تجاهل</T>}
            </Press>}
            {action ? <View style={{ flex: 1, minWidth: 0 }}><Press label={action.label} disabled={disabled || action.disabled} onPress={action.onPress} testID={action.testID}
              style={{ minHeight: touch, justifyContent: "center", paddingHorizontal: 8, borderRadius: 999, backgroundColor: theme.onBrand }}>
              <T size={14} bold center color={fill} maxFontSizeMultiplier={1.3} numberOfLines={2} style={{ lineHeight: 20 }}>{action.label}</T>
            </Press></View> : !!onReview && <Press label="مراجعة التغييرات" disabled={disabled} onPress={onReview}
              style={{ minHeight: touch, justifyContent: "center", paddingHorizontal: narrow ? 14 : 20, borderRadius: 999, backgroundColor: theme.onBrand }}>
              <T size={14} bold color={fill} maxFontSizeMultiplier={1.3}>مراجعة</T>
            </Press>}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

/** Undo, drawn for right-to-left: the arrow turns back to the right. */
function UndoGlyph({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path d="M15 14 L20 9 L15 4" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d="M20 9 H9.5 A5.5 5.5 0 0 0 4 14.5 A5.5 5.5 0 0 0 9.5 20 H13" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** One pending change in the review: the label, before (struck) ← after, and its own undo. */
export function ChangeRow({ change, index = 0, onUndo, disabled = false, before, after, still = false }: {
  change: Change; index?: number; /** Left out: a change she can only read. */ onUndo?: (key: string) => void; disabled?: boolean;
  /** No arrival of its own: the container it sits in already fades in (one entrance, not two). */
  still?: boolean;
  /** Optional small visuals beside the values (a theme's swatch). */
  before?: ReactNode; after?: ReactNode;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const appear = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) return;
    const anim = Animated.timing(appear, { toValue: 1, duration: reduced ? FADE : 220, delay: reduced ? 0 : Math.min(index, 2) * duration.stagger,
      easing: ease.out, useNativeDriver: native });
    return landRun(anim, () => appear.setValue(1), 220 + 2 * duration.stagger);
    // Only the arrival is staggered; a row that moves up after an undo keeps its place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appear, reduced]);
  return (
    <Animated.View accessible accessibilityLabel={`${change.label}: من ${change.before} إلى ${change.after}`}
      style={[rtlRow, { gap: 10, borderWidth: 1, borderColor: theme.frame ?? theme.line, borderRadius: theme.radius.md, padding: 12, backgroundColor: theme.surface,
        opacity: appear, transform: [{ translateY: reduced ? 0 : appear.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={13} color={theme.inkSoft}>{change.label}</T>
        <View style={[rtlRow, { gap: 8, flexWrap: "wrap", marginTop: 2 }]}>
          <View style={[rtlRow, { gap: 4, flexShrink: 1 }]}>{before}<T numberOfLines={2} color={theme.inkSoft} style={{ textDecorationLine: "line-through", flexShrink: 1 }}>{change.before}</T></View>
          <T color={theme.brand} aria-hidden>←</T>
          <View style={[rtlRow, { gap: 4, flexShrink: 1 }]}>{after}<T bold numberOfLines={2} style={{ flexShrink: 1 }}>{change.after}</T></View>
        </View>
      </View>
      {!!onUndo && <Press label={`التراجع عن تغيير ${change.label}`} disabled={disabled} onPress={() => onUndo(change.key)}
        style={(pressed) => ({ width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center",
          backgroundColor: pressed ? theme.brandSoft : theme.surfaceAlt })}>
        <UndoGlyph color={theme.brand} />
      </Press>}
    </Animated.View>
  );
}
