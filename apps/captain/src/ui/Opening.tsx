// The day opens: once in every start of the app the flower of the logo opens from its heart, leaf by leaf, on white paper. Then the paper goes
// down to its place on the first page, and the flower drops into the bar. It hides nothing that is ready from his finger: any touch, a fast
// order that rings, or a screen reader ends it at once, and with reduced motion it is not played at all.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import { DayFlower, WIDE, WordMark, flowerPlace, landRun, marksOnPaper, railFlower, springOf, usePhoneBars, type BarStyle } from "@naturecare/ui";
import { native } from "@naturecare/ui/src/motion";
import { useAnimatedValue } from "./animation";
import { useMotion, useTheme } from "./base";

/** Leaf by leaf, then a breath with the whole flower open. The phone's own first window (app.config.js) shows it closed, as wide and in the same place. */
const BLOOM = 1650, LAND = 640, SIZE = 190, RISE = 30;
let played = false;

export function Opening({ bar, tabs, lit, hurry, top, bottom }: {
  /** The bar the flower drops into, with so many places; none while there is no page of the bar yet. */ bar: BarStyle | null; tabs: number;
  /** How much of it is open today. */ lit: number;
  /** Something of his own comes first. */ hurry: boolean;
  /** The phone's own edges. */ top: number; bottom: number;
}) {
  const motion = useMotion(), { colors } = useTheme(), { width, height } = useWindowDimensions();
  const [tall, setTall] = useState(height), rise = useAnimatedValue(0);
  const [stage, setStage] = useState<"bloom" | "land" | "gone">(() => (played ? "gone" : "bloom")), [open, setOpen] = useState(0);
  const at = useAnimatedValue(0), name = useAnimatedValue(0), target = useRef(lit);
  const shown = stage !== "gone" && motion;
  const paper = shown && stage === "bloom" ? marksOnPaper(colors.dark) : undefined;
  usePhoneBars(paper, paper);
  useEffect(() => { played = true; }, []);
  useEffect(() => { target.current = lit; }, [lit]);
  // It rises a little as it opens, and leaves room for the name under it.
  useEffect(() => {
    if (!shown) return;
    return landRun(Animated.spring(rise, { toValue: 1, ...springOf("fold"), delay: 120, useNativeDriver: native, isInteraction: false }), () => rise.setValue(1), 720);
  }, [shown, rise]);
  useEffect(() => {
    if (!shown || stage !== "bloom") return;
    const land = () => setStage("land");
    if (hurry) { land(); return; }
    const first = requestAnimationFrame(() => setOpen(24));
    const written = landRun(Animated.timing(name, { toValue: 1, duration: 360, delay: 520, easing: Easing.out(Easing.cubic), useNativeDriver: native, isInteraction: false }), () => name.setValue(1), 880);
    const timer = setTimeout(land, BLOOM);
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (on && alive) land(); }).catch(() => {});
    return () => { alive = false; cancelAnimationFrame(first); clearTimeout(timer); written(); };
  }, [shown, stage, hurry, name]);
  useEffect(() => {
    if (!shown || stage !== "land") return;
    setOpen(target.current);
    const { stiffness, damping, mass } = springOf("fold");
    return landRun(Animated.spring(at, { toValue: 1, stiffness: stiffness * 0.5, damping: damping * 0.68, mass, useNativeDriver: native, isInteraction: false }), () => setStage("gone"), LAND);
  }, [shown, stage, at]);
  if (!shown) return null;
  const foot = bar && width < WIDE ? flowerPlace(bar, width) : null, place = foot ? { size: foot.size, x: width / 2, y: tall - bottom - foot.up } : bar ? railFlower(bar, tabs, { width, height: tall, top, bottom }) : null;
  // The flower comes to stand a little over the middle, with the name under it.
  const middle = tall / 2 - RISE, down = place ? place.y - middle : 0, across = place ? place.x - width / 2 : 0;
  const part = (from: number, to: number) => at.interpolate({ inputRange: [0, from, to, 1], outputRange: [1, 1, 0, 0], extrapolate: "clamp" });
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={[StyleSheet.absoluteFill, { zIndex: 90, elevation: 90, overflow: "hidden" }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { top: -40, paddingTop: 40, backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, opacity: part(place ? 0.62 : 0, place ? 0.95 : 0.6),
        transform: [{ translateY: place ? at.interpolate({ inputRange: [0, 1], outputRange: [0, tall * 0.46] }) : 0 }] }]}>
        <Animated.View style={{ position: "absolute", left: 0, right: 0, top: 40 + middle + SIZE / 2 + 18, alignItems: "center", opacity: stage === "land" ? part(0, 0.18) : name, transform: [{ translateY: name.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
          <WordMark size={32} />
        </Animated.View>
      </Animated.View>
      <Animated.View style={{ position: "absolute", left: width / 2 - SIZE / 2, top: middle - SIZE / 2, opacity: place ? part(0.9, 1) : part(0, 0.6),
        transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, across] }) }, { translateY: Animated.add(rise.interpolate({ inputRange: [0, 1], outputRange: [RISE, 0] }), at.interpolate({ inputRange: [0, 1], outputRange: [0, down] })) }, { scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, place ? place.size / SIZE : 1] }) }] }}>
        <DayFlower lit={open} size={SIZE} />
      </Animated.View>
    </View>
  );
}
