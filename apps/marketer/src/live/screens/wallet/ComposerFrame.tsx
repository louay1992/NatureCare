import React, { createContext, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { BackHandler, Keyboard, LayoutAnimation, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions, type KeyboardEvent } from "react-native";
import { KeyboardFocus } from "../../../design/KeyboardFocus";
import Animated, { Easing, FadeOut, ReduceMotion, interpolate, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Check, ChevronDown, X } from "lucide-react-native";
import { Landing, PumpCounter, coarsePointer, useHoldKeyboardRoom, withAlpha } from "@naturecare/ui";
import { landTiming } from "@naturecare/ui/src/landTiming";
import { Txt } from "../../../design/kit";
import { formatMoney } from "../../../design/format";
import { font, radius, space, touch } from "../../../design/tokens";
import { EASE_IN_OUT, EASE_OUT, useReducedMotionSetting } from "../../../design/motion";
import { themedStyles, usePalette, useTextScale } from "../../../design/Theme";
import { rtlRow } from "../../storefront/controls";
import { SIMULATED_KEYBOARD_EVENT, focusScrollTarget, keepVisibleTarget, keyboardOverlap, stepCaption, stripFits, type ComposerStripModel } from "./composerKeyboard";

// The balance card turns over and grows into the pickup composer: the front (the card as it was) rotates away to 90°,
// the composer arrives from 90° while scaling from the card's frame to the full screen. Closing plays it backwards and
// lands on the card again. Reduced motion: the composer simply appears and disappears.
// root: the screen's size, measured with the card, so the first frame is drawn at once; turned: the live card already
// turned to edge-on under the finger, so the composer starts at the hand-off instead of turning a copy first.
export type Rect = { x: number; y: number; w: number; h: number; root?: { w: number; h: number }; turned?: boolean };
// Picks up the live card's turn at the speed the finger left it (initial slope 2 ≈ 430°/s), then settles.
const HAND_OFF = Easing.bezier(0.25, 0.5, 0.25, 1);
// Keyboard (compact) mode: the hero folds away quickly as the keyboard comes up, and returns a little slower.
const FOLD_MS = 200;
const UNFOLD_MS = 240;
// The hero belongs to the delivery step: it folds away in the exit time as the amount step arrives (its pump meter
// rises once the hero has gone).
const HERO_AWAY_MS = 200;
const HERO_BACK_MS = 280;
// The footer's surface (and its top line) fades away when the confirm step's slide floats over the content.
const SURFACE_MS = 200;
// A block that is re-measured while open (a meter switching form, a hint appearing) eases to its new height.
const REMEASURE_MS = 200;
// A focus that is not followed by a keyboard (a hardware keyboard) leaves compact mode after this long.
const KEYBOARD_GRACE_MS = 900;
// The keyboard briefly hides while focus moves between steps (the note's «تم» opening the amount): wait this long
// before unfolding, so the hero does not bounce.
const HIDE_SETTLE_MS = 90;

// The docked quick picks rise 8dp onto the footer once the hero has mostly folded (never a bare fade from nowhere).
const dockIn = { from: { y: 8 }, ms: 160, delay: 80 } as const;

export type ComposerHandle = {
  /** Scroll a block of the form (a picker opened from a select) to the top of the view once the layout settles. */
  reveal: (node: React.ComponentRef<typeof View> | null) => void;
  /** Put the keyboard away (also ends the web journey's simulated keyboard). */
  hideKeyboard: () => void;
};

type Target = { node: unknown; align: "field" | "top" };
type Measurable = { measureLayout?: (relative: unknown, done: (x: number, y: number, w: number, h: number) => void, fail?: () => void) => void };

// While typing, the step's accessory (the amount's quick picks) is docked on the footer when the view has room for it
// and the focused field together; otherwise it stays in the form, under the field.
const ComposerDock = createContext<{ docked: boolean; measure: (height: number) => void }>({ docked: false, measure: () => {} });
/** The accessory's place in the form: empty while it is docked on the footer. */
// While typing without room to dock it, the accessory steps aside (the field comes first); it returns with the keyboard.
export function UndockedAccessory({ children }: { children: React.ReactNode }) {
  const { docked, measure } = useContext(ComposerDock);
  const compact = useContext(ComposerMode).compact;
  return docked || compact ? null : <View onLayout={(event) => measure(event.nativeEvent.layout.height)}>{children}</View>;
}

// Whether the composer is in keyboard (compact) mode, for content that changes with it (a counter out of sight stops
// rolling), and the fold that drives the expanded-only blocks.
const ComposerMode = createContext<{ compact: boolean; expanded: SharedValue<number> | null }>({ compact: false, expanded: null });
export const useComposerCompact = () => useContext(ComposerMode).compact;

/** A block of the step shown only while the keyboard is closed (the amount's pump meter, whose place the strip takes
 *  while typing): it folds away with the hero and takes the step's gap with it. `bleed`: room around it for its shadow,
 *  which the fold would otherwise clip. */
export function ExpandedOnly({ children, gap = 0, bleed = 0, testID }: { children: React.ReactNode; gap?: number; bleed?: number; testID?: string }) {
  const { compact, expanded } = useContext(ComposerMode);
  if (!expanded) return <>{children}</>;
  return <Fold shown={expanded} open={!compact} gap={gap} bleed={bleed} testID={testID}>{children}</Fold>;
}

function focusedInput(): unknown {
  // React Native has currentlyFocusedInput; react-native-web only currentlyFocusedField.
  const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
  return state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.() ?? null;
}

const web = Platform.OS === "web";
/** The browser: both faces of the turn on their own compositor layer while they move, so a frame of the turn is a
 *  transform of a drawn layer rather than a repaint of the composer (the phones' native views already work this way). */
const layer = web ? ({ willChange: "transform, opacity" } as object) : null;

export function ComposerFrame({ visible, origin, onExited, title, hero, heroAway = false, strip, steps, step, children, footer, floatFooter = false, accessory, onClose, onBack, busy, front, handle }: {
  /** Android's Back and the browser's Back: the form steps back first (onClose, the X, always closes). */
  onBack?: () => void;
  visible: boolean; origin: Rect | null; onExited: () => void; title: string; hero: React.ReactNode; steps: string[]; step: number;
  /** The step has no use for the hero (the amount step shows its own meter, the confirm step its summary): it folds away. */
  heroAway?: boolean;
  /** What the slim strip under the title bar shows while the keyboard is open (the hero folds away). `over`: the
   *  request is more than is available (the strip's gauge turns to the attention meaning). */
  strip?: ComposerStripModel & { deposit?: boolean; hidden: boolean; over?: boolean };
  /** A row attached to the top of the footer while the keyboard is open (the amount's quick picks). */
  accessory?: React.ReactNode;
  children: React.ReactNode; footer: React.ReactNode; onClose: () => void; busy: boolean; front: React.ReactNode;
  /** The footer floats over the content without a surface of its own (the confirm step's slide). */
  floatFooter?: boolean;
  handle?: React.Ref<ComposerHandle>;
}) {
  const color = usePalette();
  const styles = useStyles();
  // Text grows with the app's text size and with the system font scale (capped at 1.6 like every Txt).
  const textScale = useTextScale() * Math.min(1.6, Math.max(1, useWindowDimensions().fontScale || 1));
  const [size, setSize] = useState(origin?.root ?? { w: 0, h: 0 });
  // The step shown before this render, to give the next step's entrance its direction.
  const [moved, setMoved] = useState({ step, forward: true });
  if (moved.step !== step) setMoved({ step, forward: step > moved.step });
  const p = useSharedValue(origin?.turned ? 0.5 : 0);
  useEffect(() => {
    if (!size.w) return;
    // From a hand-off the turn is already moving: the second half carries it on at the same speed, without a jolt.
    const handOff = visible && !!origin?.turned;
    const turn = { duration: handOff ? 420 : visible ? 480 : 360, easing: handOff ? HAND_OFF : EASE_IN_OUT, reduceMotion: ReduceMotion.System };
    // Closed, it leaves the wallet to her even if the turn's end is never told: unseen, it would still cover it.
    if (!visible) return landTiming(p, 0, turn, onExited);
    p.set(withTiming(1, turn));
  }, [visible, size.w, p, onExited, origin?.turned]);

  // ---- Keyboard ------------------------------------------------------------------------------------------------
  // With edge-to-edge (SDK 58) the window is not resized for the keyboard, so the composer makes room itself: the
  // keyboard's top is compared with the composer's frame measured at that moment. (A KeyboardAvoidingView froze its
  // height at the first layout, taken while the bottom bar was still on screen, and left an empty band of that height
  // between the footer and the keyboard once the bar went away.) The app's root SafeAreaView already keeps the
  // footer above the navigation bar, so the footer adds no inset of its own.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const content = useRef<React.ComponentRef<typeof View>>(null);
  const viewport = useRef({ height: 0, content: 0, y: 0 });
  const [keyboard, setKeyboard] = useState({ open: false, inset: 0 });
  const [expecting, setExpecting] = useState(false);
  const compact = keyboard.open || expecting;
  // Docking: the scroll view's height as last laid out, and whether the accessory was docked then, so the room the
  // form has without the accessory stays the same whichever way it is drawn (no back and forth).
  const [scrollBox, setScrollBox] = useState({ height: 0, docked: false });
  const [accessoryHeight, setAccessoryHeight] = useState(0);
  const dockCost = (accessoryHeight || Math.round(48 * textScale)) + space.sm;
  const roomWithout = scrollBox.height + (scrollBox.docked ? dockCost : 0);
  // The accessory docks only when the focused field and its label still fit above it.
  const docked = compact && !!accessory && roomWithout - dockCost >= Math.round(21 * textScale) + space.xs + 10 + Math.round(64 * textScale);
  const open = useRef(false);
  const compactRef = useRef(false);
  const simulated = useRef(false);
  const target = useRef<Target | null>(null);
  const placeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const graceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { compactRef.current = compact; }, [compact]);
  // The label above a field's box (one small line and the gap) plus the box's padding above its text.
  const labelSpace = Math.round(21 * textScale) + space.xs + 10;
  // The floating footer covers the foot of the scroll view: what the view really shows is that much shorter.
  const covered = useRef(0);

  // Brings the target into place: a focused field just under the strip while typing (on the amount step the strip is the
  // meter, so the field sits right under what it changes); after the keyboard closes, the smallest scroll that keeps it
  // in view; an opened picker to the top.
  const place = useCallback((after: "focus" | "hide" | "node", delay: number) => {
    clearTimeout(placeTimer.current);
    placeTimer.current = setTimeout(() => {
      if (after === "focus") {
        if (!compactRef.current) return; // nothing to make room for (a closed keyboard, or a computer's keyboard)
        // Read the focus now: react-native-web records the focused input only after its onFocus has run.
        const input = focusedInput();
        if (input) target.current = { node: input, align: "field" };
        else if (target.current?.align !== "field") return;
      }
      const aim = target.current;
      const host = content.current;
      if (!aim || !host) return;
      const node = aim.node as Measurable | null;
      node?.measureLayout?.(host, (_x, y, _w, h) => {
        const { height, content: total, y: at } = viewport.current;
        const maxScroll = total - height;
        const next = aim.align === "top"
          ? focusScrollTarget({ fieldTop: y, labelSpace: 0, margin: space.sm, maxScroll })
          : after === "hide"
            ? keepVisibleTarget({ top: y - labelSpace, bottom: y + h, scroll: at, viewport: height - covered.current, margin: space.md, maxScroll })
            : focusScrollTarget({ fieldTop: y, labelSpace, margin: space.sm, maxScroll });
        if (Math.abs(next - at) > 2) scroll.current?.scrollTo({ y: next, animated: true });
      }, () => {});
    }, delay);
  }, [labelSpace]);

  const shown = useCallback((keyboardTop: number) => {
    clearTimeout(graceTimer.current);
    clearTimeout(hideTimer.current);
    open.current = true;
    setExpecting(false);
    const settle = () => place("focus", compactRef.current ? 40 : FOLD_MS + 30);
    const node = frame.current;
    if (!node) { setKeyboard({ open: true, inset: 0 }); settle(); return; }
    node.measureInWindow((_x, y, _w, h) => {
      setKeyboard({ open: true, inset: keyboardOverlap(y, h, keyboardTop) });
      settle();
    });
  }, [place]);
  const hidden = useCallback(() => {
    open.current = false;
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (open.current) return;
      setExpecting(false);
      setKeyboard({ open: false, inset: 0 });
      place("hide", UNFOLD_MS + 20);
    }, HIDE_SETTLE_MS);
  }, [place]);

  // A field asks for room as soon as it is focused: compact mode starts with the keyboard rather than after it. In the
  // browser only on a touch screen, where the on-screen keyboard follows (the bridged Keyboard events, webKeyboard.ts,
  // then confirm it); a computer's keyboard never comes up, so its composer keeps its hero.
  const reveal = useCallback(() => {
    const input = focusedInput();
    if (input) target.current = { node: input, align: "field" };
    if ((Platform.OS !== "web" || coarsePointer()) && !open.current) {
      clearTimeout(hideTimer.current);
      setExpecting(true);
      clearTimeout(graceTimer.current);
      graceTimer.current = setTimeout(() => { if (!open.current) setExpecting(false); }, KEYBOARD_GRACE_MS);
    }
    place("focus", compactRef.current ? 60 : FOLD_MS + 30);
  }, [place]);


  useEffect(() => {
    const ios = Platform.OS === "ios";
    const animate = (event: KeyboardEvent) => {
      if (ios && event.duration) LayoutAnimation.configureNext({ duration: event.duration, update: { duration: event.duration, type: LayoutAnimation.Types.keyboard } });
    };
    const onShow = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (event) => { animate(event); shown(event.endCoordinates.screenY); });
    const onHide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (event) => { animate(event); hidden(); });
    // Web test hook: see SIMULATED_KEYBOARD_EVENT.
    const page = Platform.OS === "web" && typeof window !== "undefined" ? window : null;
    const simulate = (event: Event) => {
      const height = Number((event as CustomEvent<{ height?: number }>).detail?.height ?? 0);
      simulated.current = height > 0;
      if (height > 0) shown(window.innerHeight - height); else hidden();
    };
    page?.addEventListener(SIMULATED_KEYBOARD_EVENT, simulate);
    return () => {
      onShow.remove(); onHide.remove();
      page?.removeEventListener(SIMULATED_KEYBOARD_EVENT, simulate);
    };
  }, [shown, hidden]);
  useEffect(() => () => { clearTimeout(placeTimer.current); clearTimeout(graceTimer.current); clearTimeout(hideTimer.current); }, []);
  // The web: while the keyboard is up the composer makes room above it and keeps the field in view itself, so Safari's
  // pan, which would only hide the title bar, is put back (webKeyboard.ts, useHoldKeyboardRoom).
  useHoldKeyboardRoom(frame, keyboard.open);
  const hideKeyboard = useCallback(() => {
    Keyboard.dismiss();
    if (simulated.current) { simulated.current = false; hidden(); }
  }, [hidden]);
  useImperativeHandle(handle, () => ({
    reveal: (node) => {
      if (!node) return;
      target.current = { node, align: "top" };
      place("node", (compactRef.current ? UNFOLD_MS : 0) + HIDE_SETTLE_MS + 60);
    },
    hideKeyboard,
  }), [place, hideKeyboard]);

  // 0 expanded → 1 compact. One value drives the hero, the rail, the strip and the folded rail, so reversing midway
  // (the keyboard closed while still opening) carries on from where it is.
  const fold = useSharedValue(0);
  const [footerHeight, setFooterHeight] = useState(0);
  useEffect(() => {
    fold.set(withTiming(compact ? 1 : 0, { duration: compact ? FOLD_MS : UNFOLD_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [compact, fold]);
  // The hero also folds away on a step that shows its own summary (the amount's meter), in the exit time, while the
  // step arrives from its side and the meter rises in a beat later.
  const away = useSharedValue(heroAway ? 1 : 0);
  useEffect(() => {
    away.set(withTiming(heroAway ? 1 : 0, { duration: heroAway ? HERO_AWAY_MS : HERO_BACK_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [heroAway, away]);
  const heroShown = useDerivedValue(() => (1 - fold.get()) * (1 - away.get()));
  // A very short screen while typing (320 × 568 with its keyboard up): the strip folds away too when the room left
  // between the title bar and the footer would be thinner than the focused field and its label (stripFits). The web's
  // only: the phones' composer keeps its strip as it always has.
  const [barHeight, setBarHeight] = useState(0);
  const [stripHeight, setStripHeight] = useState(0);
  const short = !!strip && !stripFits({
    body: size.h - keyboard.inset, bar: barHeight, strip: stripHeight, footer: footerHeight - (docked ? dockCost : 0),
    field: Math.round(21 * textScale) + space.xs + 10 + Math.round(64 * textScale),
  });
  // Pickup keeps its native strip. For either deposit, move the drum into the title if space runs out.
  const tight = Platform.OS === "web" && compact && short;
  const condensed = tight || (!!strip?.deposit && compact && short);
  const squeezed = useSharedValue(0);
  useEffect(() => {
    squeezed.set(withTiming(condensed ? 1 : 0, { duration: condensed ? FOLD_MS : UNFOLD_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [condensed, squeezed]);
  const stripShown = useDerivedValue(() => fold.get() * (1 - squeezed.get()));
  const railShown = useDerivedValue(() => 1 - fold.get());
  const mode = React.useMemo(() => ({ compact, expanded: railShown }), [compact, railShown]);

  // The floating footer (the confirm step's slide): no surface or top line of its own, a fade of the composer's
  // background under it, and room at the foot of the content so its last line is never hidden. The surface of the
  // other steps' footer fades away and back rather than popping. While typing it stays a plain footer on the keyboard.
  const floating = floatFooter && !compact;
  useEffect(() => { covered.current = floating ? footerHeight : 0; }, [floating, footerHeight]);
  // The floating footer grew while it floats (a failure shown above the slide): the content's padding grows with it, and
  // the view scrolls by as much, so what was just above the footer (the confirm step's hold note) stays in view instead
  // of slipping under the banner (QA, 8 December 2026: covered at 375 × 667 until she scrolled).
  const reduceMotion = useReducedMotionSetting();
  const lastFooter = useRef({ floating, height: footerHeight });
  useEffect(() => {
    const before = lastFooter.current;
    lastFooter.current = { floating, height: footerHeight };
    const grew = floating && before.floating ? footerHeight - before.height : 0;
    if (grew <= 2) return;
    const at = viewport.current.y;
    const frame = requestAnimationFrame(() => scroll.current?.scrollTo({ y: at + grew, animated: !reduceMotion }));
    return () => cancelAnimationFrame(frame);
  }, [floating, footerHeight, reduceMotion]);
  const surface = useSharedValue(floating ? 0 : 1);
  useEffect(() => {
    surface.set(withTiming(floating ? 0 : 1, { duration: SURFACE_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [floating, surface]);
  const surfaceFace = useAnimatedStyle(() => ({ opacity: surface.get() }));
  const fadeFace = useAnimatedStyle(() => ({ opacity: 1 - surface.get() }));

  // The title gives way to the step's name while typing (the rail has folded into the strip's progress line).
  const titleFace = useAnimatedStyle(() => ({ opacity: interpolate(fold.get(), [0, 0.5], [1, 0], "clamp"), transform: [{ translateY: -fold.get() * 6 }] }));
  const captionFace = useAnimatedStyle(() => ({ opacity: interpolate(fold.get(), [0.5, 1], [0, 1], "clamp"), transform: [{ translateY: (1 - fold.get()) * 6 }] }));
  const measureAccessory = useCallback((height: number) => setAccessoryHeight((current) => (Math.abs(current - height) < 1 ? current : height)), []);
  const dock = React.useMemo(() => ({ docked, measure: measureAccessory }), [docked, measureAccessory]);

  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => { if (!busy) (onBack ?? onClose)(); return true; });
    return () => handler.remove();
  }, [busy, onBack, onClose]);
  const from = origin ?? { x: size.w * 0.08, y: size.h * 0.25, w: size.w * 0.84, h: 190 };
  // The dim grows from nothing wherever the composer starts (a hand-off starts halfway through the turn).
  const dimFrom = origin?.turned ? 0.5 : 0;
  const backdrop = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [dimFrom, 1], [0, 0.45], "clamp") }));
  // While the face is still squashed into the card's proportions it reads as the green card; the content shows once it
  // is nearly full size.
  const veil = useAnimatedStyle(() => ({ opacity: 1 - interpolate(p.get(), [0.75, 0.95], [0, 1], "clamp") }));
  const frontFace = useAnimatedStyle(() => {
    const a = Math.min(1, p.get() * 2);
    // Turns the same way the finger turns the live card (towards −90°).
    return { opacity: p.get() < 0.5 ? 1 : 0, transform: [{ perspective: 1200 }, { rotateY: `${-a * 90}deg` }, { scale: 1 + a * 0.05 }] };
  });
  const backFace = useAnimatedStyle(() => {
    const q = Math.max(0, Math.min(1, (p.get() - 0.5) * 2));
    const w = Math.max(1, size.w), h = Math.max(1, size.h);
    // The bottom corners square off as it lands on the screen's foot; the top ones stay round under the header. In the
    // browser a radius that changes every frame repaints the whole full-screen face on the main thread (Reanimated
    // runs there on the web), so it stays round through the turn and squares off once, as it lands: the turn itself
    // only moves transform and opacity, which the compositor draws.
    const foot = web ? (q < 1 ? radius.xl : 0) : radius.xl * (1 - q);
    return {
      opacity: p.get() >= 0.5 ? 1 : 0,
      borderBottomLeftRadius: foot,
      borderBottomRightRadius: foot,
      transform: [
        { perspective: 1200 },
        { translateX: interpolate(q, [0, 1], [from.x + from.w / 2 - w / 2, 0]) },
        { translateY: interpolate(q, [0, 1], [from.y + from.h / 2 - h / 2, 0]) },
        { rotateY: `${interpolate(q, [0, 1], [90, 0])}deg` },
        { scaleX: interpolate(q, [0, 1], [from.w / w, 1]) },
        { scaleY: interpolate(q, [0, 1], [from.h / h, 1]) },
      ],
    };
  });
  return (
    <View ref={frame} collapsable={false} style={StyleSheet.absoluteFill} onLayout={(event) => {
      setSize({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height });
    }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]} />
      {!!size.w && <Animated.View pointerEvents="none" style={[styles.front, { left: from.x, top: from.y, width: from.w, height: from.h }, layer, frontFace]}>{front}</Animated.View>}
      {!!size.w && <Animated.View testID="composer-face" accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.back, layer, backFace]}>
        <View testID="composer-body" style={[styles.flex, { paddingBottom: keyboard.inset }]}>
          {/* Only the title bar (with close) and the footer stay fixed. The counter, the amounts and the steps scroll with
              the fields, so on a short screen or with large text the fields never get squeezed out. While typing they
              fold into the strip and the thin rail below the title bar. */}
          <LinearGradient colors={[color.heroFrom, color.heroFrom]} style={styles.bar}
            onLayout={(event) => { const height = Math.round(event.nativeEvent.layout.height); setBarHeight((current) => (current === height ? current : height)); }}>
            <View style={styles.titleRow}>
              {strip?.deposit && condensed ? <View style={styles.flex} testID="deposit-compact" accessible accessibilityLabel={strip.hidden ? strip.lead.label : strip.lead.label + " " + formatMoney(strip.lead.value ?? 0)}>
                <Txt kind="caption" tone="onHero" numberOfLines={1}>{strip.lead.label}</Txt>
                <PumpCounter value={strip.lead.value ?? 0} drum hidden={strip.hidden} color={color.onHero} size={16} shade={color.heroFrom} />
              </View> : <View accessible accessibilityRole="header" accessibilityLabel={compact && steps.length > 1 ? `${title}، ${stepCaption(step, steps)}` : title} style={styles.flex}>
                <Animated.View style={titleFace}><Txt kind="heading" tone="onHero" numberOfLines={1}>{title}</Txt></Animated.View>
                {steps.length > 1 && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.captionFace, captionFace]}>
                  <Txt kind="body" tone="onHero" numberOfLines={1} style={styles.bold}>{stepCaption(step, steps)}</Txt>
                </Animated.View>}
              </View>}
              {compact && <Pressable accessibilityRole="button" accessibilityLabel="إخفاء لوحة المفاتيح" onPress={hideKeyboard} hitSlop={8}
                style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}>
                <ChevronDown size={20} color={color.onHero} aria-hidden />
              </Pressable>}
              <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" disabled={busy} onPress={onClose} hitSlop={8}
                style={({ pressed }) => [styles.close, (pressed || busy) && { opacity: 0.6 }]}>
                <X size={20} color={color.onHero} aria-hidden />
              </Pressable>
            </View>
          </LinearGradient>
          {!!strip && <Fold shown={stripShown} open={compact && !condensed} testID="composer-strip">
            <View onLayout={(event) => { const height = Math.round(event.nativeEvent.layout.height); setStripHeight((current) => (current === height ? current : height)); }}>
              <ComposerStrip strip={strip} labels={steps} current={step} still={!compact || condensed} />
            </View>
          </Fold>}
          <KeyboardFocus.Provider value={reveal}>
          <ComposerMode.Provider value={mode}>
          <ComposerDock.Provider value={dock}>
          <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none" style={styles.flex} scrollEventThrottle={64}
            onLayout={(event) => {
              const height = event.nativeEvent.layout.height;
              viewport.current.height = height;
              setScrollBox((box) => (box.height === height && box.docked === docked ? box : { height, docked }));
            }}
            onContentSizeChange={(_w, h) => { viewport.current.content = h; }}
            onScroll={(event) => { viewport.current.y = event.nativeEvent.contentOffset.y; }}>
            <View ref={content} collapsable={false} style={floating ? { paddingBottom: footerHeight } : undefined}>
              <Fold shown={heroShown} open={!compact && !heroAway} lift testID="composer-hero">
                <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.hero}>
                  <View pointerEvents="none" style={styles.glow} />
                  {hero}
                </LinearGradient>
              </Fold>
              {steps.length > 1 && <Fold shown={railShown} open={!compact}>
                <ComposerSteps labels={steps} current={step} />
              </Fold>}
              <View style={styles.body}>
                {/* Forward steps arrive from the left (the reading direction runs right to left); going back arrives from the right. */}
                <Landing key={step} from={moved.forward ? "left" : "right"} ms={220} style={styles.stepBody}>{children}</Landing>
              </View>
            </View>
          </ScrollView>
          </ComposerDock.Provider>
          </ComposerMode.Provider>
          </KeyboardFocus.Provider>
          {/* Floating, only the footer's own controls take touches: the fade above them lets the content be scrolled. */}
          {!(strip?.deposit && condensed) && <View testID="composer-footer" pointerEvents={floating ? "box-none" : "auto"}
            onLayout={(event) => { const height = Math.round(event.nativeEvent.layout.height); setFooterHeight((current) => (current === height ? current : height)); }}
            style={[styles.footer, compact && styles.footerCompact, floating && styles.footerFloating]}>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.footerSurface, surfaceFace]} />
            <Animated.View pointerEvents="none" style={[styles.footerFade, fadeFace]}>
              <LinearGradient colors={[withAlpha(color.ivory, 0), withAlpha(color.ivory, 0.94), color.ivory]} locations={[0, 0.42, 1]} style={StyleSheet.absoluteFill} />
            </Animated.View>
            {docked && <Animated.View onLayout={(event) => measureAccessory(event.nativeEvent.layout.height)} exiting={FadeOut.duration(100).reduceMotion(ReduceMotion.System)}><Landing {...dockIn} testID="composer-accessory">{accessory}</Landing></Animated.View>}
            {footer}
          </View>}
        </View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, veil]}>
          <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      </Animated.View>}
    </View>
  );
}

/** A block that folds to nothing: its height follows the measured content (text scales, so never a fixed height),
 * while the content itself only fades and slides. What leaves fades in the first half of the fold, what arrives in the
 * second, so the two never overlap as a muddle. Reduced motion: the value jumps, and so does this.
 * The content is measured in an absolute layer inside the shell, so its height is known whatever the shell's height is
 * (a shut shell no longer measures its content as 0), a 0 measurement never replaces a real one, and the shell always
 * gets an explicit height: Reanimated keeps a style key it wrote earlier when a later frame leaves it out, so returning
 * no height once a 0 had been written kept the block shut on Android. A new height measured while open eases in
 * (REMEASURE_MS) instead of jumping. `gap`: the space the parent puts after it, taken back as it folds. */
function Fold({ shown, open, lift = false, gap = 0, bleed = 0, testID, children }: {
  /** 0 folded away, 1 shown. */
  shown: SharedValue<number>; open: boolean; lift?: boolean; gap?: number; bleed?: number; testID?: string; children: React.ReactNode;
}) {
  const height = useSharedValue(0);
  // The bleed is padding inside the clip, given back by negative margins in proportion, so the block takes its own
  // height when shown and nothing when folded.
  const shell = useAnimatedStyle(() => ({
    height: height.get() * shown.get(),
    marginTop: -bleed * shown.get(),
    marginBottom: -bleed * shown.get() - gap * (1 - shown.get()),
  }));
  const inner = useAnimatedStyle(() => {
    const t = shown.get();
    const h = height.get();
    return {
      // The hero (which leaves first, and is large) clears sooner than the slim strip.
      opacity: interpolate(t, [lift ? 0.6 : 0.45, 1], [0, 1], "clamp"),
      // The hero tucks up under the title bar as it folds; the strip drops in from it.
      transform: [{ translateY: lift ? -(1 - t) * h * 0.35 : -(1 - t) * 10 }],
    };
  });
  return (
    <Animated.View testID={testID} pointerEvents={open ? "box-none" : "none"} aria-hidden={!open} accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"} style={[stylesStatic.fold, bleed ? { marginHorizontal: -bleed } : null, shell]}>
      <Animated.View onLayout={(event) => {
        const h = event.nativeEvent.layout.height;
        if (!(h > 0)) return;
        const was = height.get();
        if (open && was > 0 && Math.abs(was - h) > 1) height.set(withTiming(h, { duration: REMEASURE_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
        else height.set(h);
      }}
        pointerEvents={open ? "auto" : "none"} style={[stylesStatic.foldInner, bleed ? { padding: bleed } : null, inner]}>{children}</Animated.View>
    </Animated.View>
  );
}

/** The slim summary under the title bar while typing. The leading figure is the one live counter on screen (a pump
 * drum, small); the side figure stays still. Along its foot runs the step rail, folded into a line, or on the amount
 * step the pump meter's gauge: the strip is the meter while the keyboard is open. `still`: out of sight, no rolling. */
function ComposerStrip({ strip, labels, current, still }: { strip: ComposerStripModel & { hidden: boolean; over?: boolean }; labels: string[]; current: number; still: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const money = (value: number | null) => value == null ? "—" : strip.hidden ? "••••" : formatMoney(value);
  const share = labels.length ? Math.min(1, (current + 1) / labels.length) : 0;
  return (
    <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={styles.strip}>
      <View accessible accessibilityLabel={`${strip.lead.label} ${money(strip.lead.value)}، ${strip.side.label} ${money(strip.side.value)}`} style={styles.stripRow}>
        <View style={styles.stripLead}>
          <Txt kind="caption" tone="onHero" numberOfLines={1} style={styles.stripLabel}>{strip.lead.label}</Txt>
          {strip.lead.value == null ? <Txt kind="body" tone="onHero" style={styles.bold}>—</Txt>
            : <PumpCounter value={Math.max(0, strip.lead.value)} hidden={strip.hidden} color={color.onHero} size={18} drum shade={color.heroFrom}
              accessible={false} still={still} />}
        </View>
        <View style={styles.stripSide}>
          <Txt kind="caption" tone="onHero" numberOfLines={1} style={styles.stripLabel}>{strip.side.label}</Txt>
          <Txt kind="small" tone="onHero" numberOfLines={1} style={styles.bold}>{money(strip.side.value)}</Txt>
        </View>
      </View>
      {strip.gauge ? <StripGauge ratio={strip.gauge.ratio} ticks={strip.gauge.ticks} hidden={strip.hidden} over={!!strip.over} />
        : labels.length > 1 && <View accessible accessibilityRole="progressbar" accessibilityLabel={`الخطوة ${current + 1} من ${labels.length}، ${labels[current]}`}
          accessibilityValue={{ min: 1, max: labels.length, now: current + 1 }} style={styles.stripTrack}>
          <View style={[styles.stripFill, { width: `${share * 100}%` }]} />
        </View>}
    </LinearGradient>
  );
}

/** The pump meter's gauge along the strip's foot: gold anchored on the right, draining as the request grows, with a
 * notch where each quick pick lands. Over the available amount it empties and the track takes the attention colour;
 * a hidden balance shows an empty track. The figures say the same, so it is not read out on its own. */
function StripGauge({ ratio, ticks, hidden, over }: { ratio: number; ticks: number[]; hidden: boolean; over: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const level = useSharedValue(ratio);
  useEffect(() => { level.set(withTiming(ratio, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System })); }, [ratio, level]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, level.get())) * 100}%` }));
  return (
    <View testID="composer-strip-gauge" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={[styles.stripTrack, styles.stripGauge, over && !hidden && { backgroundColor: color.warning }]}>
      {!hidden && !over && <Animated.View style={[styles.stripFill, fill]} />}
      {!hidden && !over && ticks.map((at) => <View key={at} style={[styles.stripTick, { right: `${at * 100}%` }]} />)}
    </View>
  );
}

/** Numbered steps joined by a line that fills as the buyer moves forward; finished steps carry a check. */
function ComposerSteps({ labels, current }: { labels: string[]; current: number }) {
  const color = usePalette();
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const fill = useSharedValue(0);
  useEffect(() => { fill.set(withTiming(labels.length > 1 ? current / (labels.length - 1) : 0, { duration: 320, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System })); }, [current, labels.length, fill]);
  const span = Math.max(0, width - width / labels.length);
  const line = useAnimatedStyle(() => ({ width: span * fill.get() }));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`الخطوة ${current + 1} من ${labels.length}، ${labels[current]}`}
      accessibilityValue={{ min: 1, max: labels.length, now: current + 1 }} style={styles.steps} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.track, { right: width / labels.length / 2, left: width / labels.length / 2 }]} />
      <Animated.View style={[styles.trackFill, { right: width / labels.length / 2 }, line]} />
      {labels.map((label, index) => {
        const done = index < current, active = index === current;
        return (
          <View key={label} style={styles.stepItem}>
            <View style={[styles.dot, (done || active) && styles.dotOn, active && styles.dotActive]}>
              {done ? <Check size={14} color={color.onBrand} aria-hidden /> : <Txt kind="caption" style={[styles.dotText, (done || active) && { color: color.onBrand }]}>{index + 1}</Txt>}
            </View>
            <Txt kind="caption" tone={active ? "brand" : "soft"} numberOfLines={1} style={active ? styles.bold : undefined}>{label}</Txt>
          </View>
        );
      })}
    </View>
  );
}

const stylesStatic = StyleSheet.create({
  fold: { overflow: "hidden" },
  foldInner: { position: "absolute", top: 0, left: 0, right: 0 },
});

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { backgroundColor: "#000" },
  front: { position: "absolute" },
  // Keeps the card's rounded corners as it grows; at rest it reads as a sheet under the header.
  back: { backgroundColor: color.ivory, overflow: "hidden", borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderCurve: "continuous" },
  bar: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  hero: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.lg, gap: space.sm, overflow: "hidden" },
  glow: { position: "absolute", width: 260, height: 260, borderRadius: 130, top: -150, left: -80, backgroundColor: color.gold, opacity: 0.16 },
  titleRow: { ...rtlRow, gap: space.sm },
  close: { width: touch, height: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,250,240,0.12)" },
  strip: { paddingHorizontal: space.lg, paddingTop: 2 },
  stripRow: { ...rtlRow, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", columnGap: space.sm, rowGap: 2 },
  stripLead: { ...rtlRow, alignItems: "center", gap: space.sm, flexShrink: 1, minWidth: 0 },
  stripSide: { ...rtlRow, alignItems: "center", gap: 6, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: "rgba(212,170,92,0.28)" },
  stripLabel: { opacity: 0.85 },
  captionFace: { justifyContent: "center" },
  // The folded rail: a hairline track across the strip's foot, filled from the right as the steps advance.
  stripTrack: { height: 3, marginTop: 6, marginHorizontal: -space.lg, backgroundColor: "rgba(255,250,240,0.16)" },
  stripFill: { position: "absolute", right: 0, top: 0, bottom: 0, backgroundColor: color.gold },
  // The gauge reads a little heavier than the step line it replaces.
  stripGauge: { height: 4 },
  stripTick: { position: "absolute", top: 0, bottom: 0, width: 2, marginRight: -1, backgroundColor: color.onHero, opacity: 0.6 },
  steps: { ...rtlRow, paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.xs },
  track: { position: "absolute", top: space.md + 13, height: 2, backgroundColor: color.line },
  trackFill: { position: "absolute", top: space.md + 13, height: 2, backgroundColor: color.brand },
  stepItem: { flex: 1, alignItems: "center", gap: 4 },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.surface, borderWidth: 2, borderColor: color.line },
  dotOn: { backgroundColor: color.brand, borderColor: color.brand },
  dotActive: { transform: [{ scale: 1.08 }] },
  dotText: { fontFamily: font.bold, color: color.inkSoft },
  bold: { fontFamily: font.bold },
  body: { padding: space.lg, paddingTop: space.md, paddingBottom: space.xl },
  stepBody: { gap: space.md },
  // The surface and its top line are a layer of their own, so they can fade away when the footer floats.
  footer: { padding: space.md, paddingHorizontal: space.lg, gap: space.sm },
  footerSurface: { borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  // Over the content, under the slide: the composer's background fading in from nothing, from a little above the footer.
  footerFloating: { position: "absolute", left: 0, right: 0, bottom: 0 },
  footerFade: { position: "absolute", left: 0, right: 0, top: -space.lg, bottom: 0 },
  // While typing the footer sits on the keyboard: a slimmer padding leaves the field and the meter more room.
  footerCompact: { paddingVertical: 6 },
}));
