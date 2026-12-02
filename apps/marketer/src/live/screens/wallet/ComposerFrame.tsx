import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardFocus } from "../../../design/KeyboardFocus";
import Animated, { Easing, FadeInLeft, FadeInRight, ReduceMotion, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { LinearGradient } from "expo-linear-gradient";
import { Check, ChevronDown, X } from "lucide-react-native";
import { Txt } from "../../../design/kit";
import { font, radius, space, touch } from "../../../design/tokens";
import { themedStyles, usePalette } from "../../../design/Theme";
import { rtlRow } from "../../storefront/controls";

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

export function ComposerFrame({ visible, origin, onExited, title, hero, steps, step, children, footer, onClose, busy, front, revealEnd = false }: {
  revealEnd?: boolean; visible: boolean; origin: Rect | null; onExited: () => void; title: string; hero: React.ReactNode; steps: string[]; step: number;
  children: React.ReactNode; footer: React.ReactNode; onClose: () => void; busy: boolean; front: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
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
  // Same keyboard behaviour as the app's sheets: the focused field is scrolled above the keyboard, and the keyboard can
  // be put away from the header.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // The composer sits under the app header, not at the top of the window. KeyboardAvoidingView measures the keyboard
  // against its own frame, so it is told how far down the window the composer starts.
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reveal = useCallback(() => {
    clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => {
      if (Platform.OS === "web" || !Keyboard.isVisible()) return;
      // A step whose summary sits under its field (the amount and its net) scrolls to its end, so the field and what
      // it changes are both in view above the keyboard; other steps bring the focused field into view.
      if (revealEnd) { scroll.current?.scrollToEnd({ animated: true }); return; }
      const input = TextInput.State.currentlyFocusedInput();
      if (input) scroll.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, true);
    }, 160);
  }, [revealEnd]);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => { setKeyboardOpen(true); reveal(); });
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboardOpen(false));
    return () => { shown.remove(); hidden.remove(); clearTimeout(revealTimer.current); };
  }, [reveal]);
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
      frame.current?.measureInWindow((_x, y) => setKeyboardOffset(Math.max(0, Math.round(y))));
    }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]} />
      {!!size.w && <Animated.View pointerEvents="none" style={[styles.front, { left: from.x, top: from.y, width: from.w, height: from.h }, frontFace]}>{front}</Animated.View>}
      {!!size.w && <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.back, backFace]}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={keyboardOffset} style={styles.flex}>
          {/* Only the title bar (with close) and the footer stay fixed. The counter, the amounts and the steps scroll with
              the fields, so on a short screen or with large text the fields never get squeezed out. */}
          <LinearGradient colors={[color.heroFrom, color.heroFrom]} style={styles.bar}>
            <View style={styles.titleRow}>
              <Txt kind="heading" tone="onHero" accessibilityRole="header" style={styles.flex}>{title}</Txt>
              {keyboardOpen && <Pressable accessibilityRole="button" accessibilityLabel="إخفاء لوحة المفاتيح" onPress={() => Keyboard.dismiss()} hitSlop={8}
                style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}>
                <ChevronDown size={20} color={color.onHero} aria-hidden />
              </Pressable>}
              <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" disabled={busy} onPress={onClose} hitSlop={8}
                style={({ pressed }) => [styles.close, (pressed || busy) && { opacity: 0.6 }]}>
                <X size={20} color={color.onHero} aria-hidden />
              </Pressable>
            </View>
          </LinearGradient>
          <KeyboardFocus.Provider value={reveal}>
          <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none" style={styles.flex}>
            <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.hero}>
              <View pointerEvents="none" style={styles.glow} />
              {hero}
            </LinearGradient>
            {steps.length > 1 && <ComposerSteps labels={steps} current={step} />}
            <View style={styles.body}>
              {/* Forward steps arrive from the left (the reading direction runs right to left); going back arrives from the right. */}
              <Animated.View key={step} entering={(moved.forward ? FadeInLeft : FadeInRight).duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.System)} style={styles.stepBody}>{children}</Animated.View>
            </View>
          </ScrollView>
          </KeyboardFocus.Provider>
          {/* The bottom safe area matters only without the keyboard; with it open the footer sits right on the keyboard. */}
          <SafeAreaView edges={keyboardOpen ? [] : ["bottom"]} style={styles.footer}>{footer}</SafeAreaView>
        </KeyboardAvoidingView>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, veil]}>
          <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      </Animated.View>}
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
}));
