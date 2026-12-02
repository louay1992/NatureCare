import React, { createContext, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { BackHandler, Keyboard, LayoutAnimation, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions, type KeyboardEvent } from "react-native";
import { KeyboardFocus } from "../../../design/KeyboardFocus";
import Animated, { Easing, FadeInLeft, FadeInRight, FadeOut, ReduceMotion, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { LinearGradient } from "expo-linear-gradient";
import { Check, ChevronDown, X } from "lucide-react-native";
import { Txt } from "../../../design/kit";
import { formatMoney } from "../../../design/format";
import { font, radius, space, touch } from "../../../design/tokens";
import { themedStyles, usePalette, useTextScale } from "../../../design/Theme";
import { rtlRow } from "../../storefront/controls";
import { PumpCounter } from "./PumpCounter";
import { SIMULATED_KEYBOARD_EVENT, focusScrollTarget, keepVisibleTarget, keyboardOverlap, stepCaption, type ComposerStripModel } from "./composerKeyboard";

// The balance card turns over and grows into the pickup composer: the front (the card as it was) rotates away to 90°,
// the composer arrives from 90° while scaling from the card's frame to the full screen. Closing plays it backwards and
// lands on the card again. Reduced motion: the composer simply appears and disappears.
// root: the screen's size, measured with the card, so the first frame is drawn at once; turned: the live card already
// turned to edge-on under the finger, so the composer starts at the hand-off instead of turning a copy first.
export type Rect = { x: number; y: number; w: number; h: number; root?: { w: number; h: number }; turned?: boolean };
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
// Picks up the live card's turn at the speed the finger left it (initial slope 2 ≈ 430°/s), then settles.
const HAND_OFF = Easing.bezier(0.25, 0.5, 0.25, 1);
// Keyboard (compact) mode: the hero folds away quickly as the keyboard comes up, and returns a little slower.
const FOLD_MS = 200;
const UNFOLD_MS = 240;
// A focus that is not followed by a keyboard (a hardware keyboard) leaves compact mode after this long.
const KEYBOARD_GRACE_MS = 900;
// The keyboard briefly hides while focus moves between steps (the note's «تم» opening the amount): wait this long
// before unfolding, so the hero does not bounce.
const HIDE_SETTLE_MS = 90;

// The docked quick picks rise 8dp onto the footer once the hero has mostly folded (never a bare fade from nowhere).
function dockIn() {
  "worklet";
  const timing = { duration: 160, easing: EASE_OUT, reduceMotion: ReduceMotion.System };
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 8 }] },
    animations: { opacity: withDelay(80, withTiming(1, timing)), transform: [{ translateY: withDelay(80, withTiming(0, timing)) }] },
  };
}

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
export function UndockedAccessory({ children }: { children: React.ReactNode }) {
  const { docked, measure } = useContext(ComposerDock);
  return docked ? null : <View onLayout={(event) => measure(event.nativeEvent.layout.height)}>{children}</View>;
}

function focusedInput(): unknown {
  // React Native has currentlyFocusedInput; react-native-web only currentlyFocusedField.
  const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
  return state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.() ?? null;
}

export function ComposerFrame({ visible, origin, onExited, title, hero, strip, steps, step, children, footer, accessory, onClose, busy, front, handle }: {
  visible: boolean; origin: Rect | null; onExited: () => void; title: string; hero: React.ReactNode; steps: string[]; step: number;
  /** What the slim strip under the title bar shows while the keyboard is open (the hero folds away). */
  strip?: ComposerStripModel & { hidden: boolean };
  /** A row attached to the top of the footer while the keyboard is open (the amount's quick picks). */
  accessory?: React.ReactNode;
  children: React.ReactNode; footer: React.ReactNode; onClose: () => void; busy: boolean; front: React.ReactNode;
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
    p.set(withTiming(visible ? 1 : 0, { duration: handOff ? 420 : visible ? 480 : 360, easing: handOff ? HAND_OFF : EASE_IN_OUT, reduceMotion: ReduceMotion.System }, (finished) => {
      if (finished && !visible) scheduleOnRN(onExited);
    }));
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

  // Brings the target into place: a focused field just under the strip while typing; after the keyboard closes, the
  // smallest scroll that keeps it in view; an opened picker to the top.
  const place = useCallback((after: "focus" | "hide" | "node", delay: number) => {
    clearTimeout(placeTimer.current);
    placeTimer.current = setTimeout(() => {
      if (after === "focus") {
        if (!compactRef.current) return; // nothing to make room for (the web, or a closed keyboard)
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
            ? keepVisibleTarget({ top: y - labelSpace, bottom: y + h, scroll: at, viewport: height, margin: space.md, maxScroll })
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

  // A field asks for room as soon as it is focused: compact mode starts with the keyboard rather than after it.
  const reveal = useCallback(() => {
    const input = focusedInput();
    if (input) target.current = { node: input, align: "field" };
    if (Platform.OS !== "web" && !open.current) {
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
  useEffect(() => {
    fold.set(withTiming(compact ? 1 : 0, { duration: compact ? FOLD_MS : UNFOLD_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [compact, fold]);

  // The title gives way to the step's name while typing (the rail has folded into the strip's progress line).
  const titleFace = useAnimatedStyle(() => ({ opacity: interpolate(fold.get(), [0, 0.5], [1, 0], "clamp"), transform: [{ translateY: -fold.get() * 6 }] }));
  const captionFace = useAnimatedStyle(() => ({ opacity: interpolate(fold.get(), [0.5, 1], [0, 1], "clamp"), transform: [{ translateY: (1 - fold.get()) * 6 }] }));
  const measureAccessory = useCallback((height: number) => setAccessoryHeight((current) => (Math.abs(current - height) < 1 ? current : height)), []);
  const dock = React.useMemo(() => ({ docked, measure: measureAccessory }), [docked, measureAccessory]);

  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => { if (!busy) onClose(); return true; });
    return () => handler.remove();
  }, [busy, onClose]);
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
    // The bottom corners square off as it lands on the screen's foot; the top ones stay round under the header.
    const foot = radius.xl * (1 - q);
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
      {!!size.w && <Animated.View pointerEvents="none" style={[styles.front, { left: from.x, top: from.y, width: from.w, height: from.h }, frontFace]}>{front}</Animated.View>}
      {!!size.w && <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.back, backFace]}>
        <View testID="composer-body" style={[styles.flex, { paddingBottom: keyboard.inset }]}>
          {/* Only the title bar (with close) and the footer stay fixed. The counter, the amounts and the steps scroll with
              the fields, so on a short screen or with large text the fields never get squeezed out. While typing they
              fold into the strip and the thin rail below the title bar. */}
          <LinearGradient colors={[color.heroFrom, color.heroFrom]} style={styles.bar}>
            <View style={styles.titleRow}>
              <View accessible accessibilityRole="header" accessibilityLabel={compact && steps.length > 1 ? `${title}، ${stepCaption(step, steps)}` : title} style={styles.flex}>
                <Animated.View style={titleFace}><Txt kind="heading" tone="onHero" numberOfLines={1}>{title}</Txt></Animated.View>
                {steps.length > 1 && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.captionFace, captionFace]}>
                  <Txt kind="body" tone="onHero" numberOfLines={1} style={styles.bold}>{stepCaption(step, steps)}</Txt>
                </Animated.View>}
              </View>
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
          {!!strip && <Fold progress={fold} when="compact" open={compact} testID="composer-strip">
            <ComposerStrip strip={strip} labels={steps} current={step} />
          </Fold>}
          <KeyboardFocus.Provider value={reveal}>
          <ComposerDock.Provider value={dock}>
          <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none" style={styles.flex} scrollEventThrottle={64}
            onLayout={(event) => {
              const height = event.nativeEvent.layout.height;
              viewport.current.height = height;
              setScrollBox((box) => (box.height === height && box.docked === docked ? box : { height, docked }));
            }}
            onContentSizeChange={(_w, h) => { viewport.current.content = h; }}
            onScroll={(event) => { viewport.current.y = event.nativeEvent.contentOffset.y; }}>
            <View ref={content} collapsable={false}>
              <Fold progress={fold} when="expanded" open={!compact} lift>
                <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.hero}>
                  <View pointerEvents="none" style={styles.glow} />
                  {hero}
                </LinearGradient>
              </Fold>
              {steps.length > 1 && <Fold progress={fold} when="expanded" open={!compact}>
                <ComposerSteps labels={steps} current={step} />
              </Fold>}
              <View style={styles.body}>
                {/* Forward steps arrive from the left (the reading direction runs right to left); going back arrives from the right. */}
                <Animated.View key={step} entering={(moved.forward ? FadeInLeft : FadeInRight).duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.System)} style={styles.stepBody}>{children}</Animated.View>
              </View>
            </View>
          </ScrollView>
          </ComposerDock.Provider>
          </KeyboardFocus.Provider>
          <View testID="composer-footer" style={[styles.footer, compact && styles.footerCompact]}>
            {docked && <Animated.View testID="composer-accessory" onLayout={(event) => measureAccessory(event.nativeEvent.layout.height)}
              entering={dockIn}
              exiting={FadeOut.duration(100).reduceMotion(ReduceMotion.System)}>{accessory}</Animated.View>}
            {footer}
          </View>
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
 * second, so the two never overlap as a muddle. Reduced motion: the fold value jumps, and so does this. */
function Fold({ progress, when, open, lift = false, testID, children }: {
  progress: SharedValue<number>; when: "expanded" | "compact"; open: boolean; lift?: boolean; testID?: string; children: React.ReactNode;
}) {
  const height = useSharedValue(0);
  const shell = useAnimatedStyle(() => {
    const t = when === "compact" ? progress.get() : 1 - progress.get();
    const h = height.get();
    if (!h) return t > 0 ? {} : { height: 0 };
    return { height: h * t };
  });
  const inner = useAnimatedStyle(() => {
    const t = when === "compact" ? progress.get() : 1 - progress.get();
    const h = height.get();
    return {
      // The hero (which leaves first, and is large) clears sooner than the slim strip.
      opacity: interpolate(t, [lift ? 0.6 : 0.45, 1], [0, 1], "clamp"),
      // The hero tucks up under the title bar as it folds; the strip drops in from it.
      transform: [{ translateY: lift ? -(1 - t) * h * 0.35 : -(1 - t) * 10 }],
    };
  });
  return (
    <Animated.View testID={testID} pointerEvents={open ? "auto" : "none"} aria-hidden={!open} accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"} style={[stylesStatic.fold, shell]}>
      <Animated.View onLayout={(event) => height.set(event.nativeEvent.layout.height)} style={inner}>{children}</Animated.View>
    </Animated.View>
  );
}

/** The slim summary under the title bar while typing: the leading figure keeps its pump counter, small, and the step
 * rail has become the thin line along its foot. */
function ComposerStrip({ strip, labels, current }: { strip: ComposerStripModel & { hidden: boolean }; labels: string[]; current: number }) {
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
            : <PumpCounter value={strip.lead.value} hidden={strip.hidden} color={color.onHero} size={18} />}
        </View>
        <View style={styles.stripSide}>
          <Txt kind="caption" tone="onHero" numberOfLines={1} style={styles.stripLabel}>{strip.side.short ?? strip.side.label}</Txt>
          <Txt kind="small" tone="onHero" numberOfLines={1} style={styles.bold}>{money(strip.side.value)}</Txt>
        </View>
      </View>
      {labels.length > 1 && <View accessible accessibilityRole="progressbar" accessibilityLabel={`الخطوة ${current + 1} من ${labels.length}، ${labels[current]}`}
        accessibilityValue={{ min: 1, max: labels.length, now: current + 1 }} style={styles.stripTrack}>
        <View style={[styles.stripFill, { width: `${share * 100}%` }]} />
      </View>}
    </LinearGradient>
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

const stylesStatic = StyleSheet.create({ fold: { overflow: "hidden" } });

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { backgroundColor: "#000" },
  front: { position: "absolute" },
  // Keeps the card's rounded corners as it grows; at rest it reads as a sheet under the header.
  back: { backgroundColor: color.ivory, overflow: "hidden", borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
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
  footer: { padding: space.md, paddingHorizontal: space.lg, gap: space.sm, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  footerCompact: { paddingVertical: space.sm },
}));
