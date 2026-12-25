// The pieces of the «add to the home screen» invitation of a web app (the marketer web, 7 December 2026): the app's icon
// landing on a small home screen, its benefits, a step guide with the browsers' real glyphs (Share, «إضافة إلى الشاشة
// الرئيسية», •••, ⋮) whose current step glows in turn, and an arrow toward the browser's own button. The app places them
// in its own sheet and passes its icon, words and lucide icons. Everything rests in place with reduced motion.
// Right to left by hand, as in the rest of the kit.
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Image, Text, View, type ImageSourcePropType } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { useReduceMotion, useUITheme } from "./theme";

export const installGuideTiming = { slots: 40, land: 560, landDelay: 260, glow: 900, step: 1700, benefit: 70 } as const;

/** The app's icon dropping into the first slot (top right) of a small home screen, then one gold glow around it. */
export function InstallHero({ icon, name, testID }: { icon: ImageSourcePropType; name: string; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const slots = useMemo(() => Array.from({ length: 7 }, () => new Animated.Value(reduced ? 1 : 0)), [reduced]);
  const land = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { slots.forEach((s) => s.setValue(1)); land.setValue(1); glow.setValue(0); return; }
    const run = Animated.parallel([
      Animated.stagger(installGuideTiming.slots, slots.map((s) => Animated.timing(s, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }))),
      Animated.sequence([
        Animated.delay(installGuideTiming.landDelay),
        Animated.timing(land, { toValue: 1, duration: installGuideTiming.land, easing: ease.pop, useNativeDriver: native }),
        Animated.timing(glow, { toValue: 1, duration: installGuideTiming.glow, easing: ease.out, useNativeDriver: native }),
      ]),
    ]);
    run.start();
    return () => { run.stop(); land.setValue(1); glow.setValue(0); slots.forEach((s) => s.setValue(1)); };
  }, [reduced, slots, land, glow]);
  // Four tiles a row, never wider than the hero: 54 px where there is room, smaller on the narrowest screens and at the
  // largest text (a 412 px phone at 150 % lays out 275 CSS px).
  const [tile, setTile] = useState(54);
  const measure = (width: number) => setTile(Math.max(36, Math.min(54, Math.floor((width - 32 - 3 * 10) / 4))));
  const cell = { width: tile, alignItems: "center" as const, gap: 6 };
  const placeholder = (i: number) => (
    <Animated.View key={i} style={[cell, { opacity: slots[i].interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
      transform: [{ scale: slots[i].interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}>
      <View style={{ width: tile, height: tile, borderRadius: Math.round(tile * 0.26), backgroundColor: theme.line }} />
      <View style={{ width: Math.round(tile * 0.56), height: 6, borderRadius: 3, backgroundColor: theme.line }} />
    </Animated.View>
  );
  return (
    <View testID={testID} accessible accessibilityLabel={`أيقونة ${name} على الشاشة الرئيسية`} onLayout={(e) => measure(e.nativeEvent.layout.width)}
      style={{ alignSelf: "center", width: "100%", maxWidth: 340, paddingVertical: 18, paddingHorizontal: 16, borderRadius: theme.radius.lg,
        backgroundColor: theme.surfaceAlt, borderWidth: 1, borderColor: theme.line, overflow: "hidden" }}>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", marginBottom: 14 }}>
        <View style={cell}>
          {/* The glow breathes out once from the icon after it lands. */}
          <Animated.View pointerEvents="none" style={{ position: "absolute", top: -8, width: tile + 16, height: tile + 16, borderRadius: 22,
            borderWidth: 2, borderColor: theme.gold, opacity: glow.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.9, 0] }),
            transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.2] }) }] }} />
          <Animated.View style={{ opacity: land.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
            transform: [{ translateY: land.interpolate({ inputRange: [0, 1], outputRange: [-46, 0] }) }, { scale: land.interpolate({ inputRange: [0, 1], outputRange: [1.18, 1] }) }] }}>
            <Image source={icon} accessibilityIgnoresInvertColors style={{ width: tile, height: tile, borderRadius: Math.round(tile * 0.26) }} />
          </Animated.View>
          {/* Wider than its tile, as on a real home screen (a one-line Text is never wider than its parent on the web). */}
          <View style={{ width: tile + 32, marginHorizontal: -16 }}>
            <Animated.Text numberOfLines={1} style={{ opacity: land, textAlign: "center", fontFamily: theme.font.bold,
              fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 11, color: theme.ink }}>{name}</Animated.Text>
          </View>
        </View>
        {[0, 1, 2].map(placeholder)}
      </View>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>{[3, 4, 5, 6].map(placeholder)}</View>
    </View>
  );
}

/**
 * The guides' header (iPhone and iPad, the browser menu, in-app browsers): the steps are what she must see first, so the
 * app's icon lands in a compact row beside its name and one line, then a gold glow once. Rests in place with reduced motion.
 */
export function InstallBanner({ icon, name, subtitle, testID }: { icon: ImageSourcePropType; name: string; subtitle: string; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const land = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { land.setValue(1); glow.setValue(0); return; }
    const run = Animated.sequence([
      Animated.delay(installGuideTiming.landDelay / 2),
      Animated.timing(land, { toValue: 1, duration: installGuideTiming.land, easing: ease.pop, useNativeDriver: native }),
      Animated.timing(glow, { toValue: 1, duration: installGuideTiming.glow, easing: ease.out, useNativeDriver: native }),
    ]);
    run.start();
    return () => { run.stop(); land.setValue(1); glow.setValue(0); };
  }, [reduced, land, glow]);
  const tile = 48;
  const scale = theme.textScale ?? 1;
  return (
    <View testID={testID} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12,
      borderRadius: theme.radius.lg, backgroundColor: theme.surfaceAlt, borderWidth: 1, borderColor: theme.line }}>
      <View accessible accessibilityLabel={`أيقونة ${name}`} style={{ width: tile, height: tile, alignItems: "center", justifyContent: "center" }}>
        <Animated.View pointerEvents="none" style={{ position: "absolute", width: tile + 14, height: tile + 14, borderRadius: 19,
          borderWidth: 2, borderColor: theme.gold, opacity: glow.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.9, 0] }),
          transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.18] }) }] }} />
        <Animated.View style={{ opacity: land.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
          transform: [{ translateY: land.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }, { scale: land.interpolate({ inputRange: [0, 1], outputRange: [1.16, 1] }) }] }}>
          <Image source={icon} accessibilityIgnoresInvertColors style={{ width: tile, height: tile, borderRadius: 13 }} />
        </Animated.View>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700",
          fontSize: Math.round(16 * scale), lineHeight: Math.round(24 * scale), textAlign: "right", writingDirection: "ltr" }}>{name}</Text>
        <Text maxFontSizeMultiplier={1.4} style={{ color: theme.inkSoft, fontFamily: theme.font.regular, fontSize: Math.round(13 * scale),
          lineHeight: Math.round(20 * scale), textAlign: "right", writingDirection: "rtl" }}>{subtitle}</Text>
      </View>
    </View>
  );
}

/** The three benefits as short chips under a guide's steps, rising in one after the other. */
export function InstallChips({ chips, testID }: { chips: { icon: ReactNode; label: string }[]; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const enter = useMemo(() => chips.map(() => new Animated.Value(reduced ? 1 : 0)), [chips.length, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reduced) { enter.forEach((v) => v.setValue(1)); return; }
    const run = Animated.sequence([
      Animated.delay(installGuideTiming.landDelay * 2),
      Animated.stagger(installGuideTiming.benefit, enter.map((v) => Animated.timing(v, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }))),
    ]);
    const land = () => enter.forEach((v) => v.setValue(1));
    const stop = landRun(run, land, installGuideTiming.landDelay * 2 + installGuideTiming.benefit * enter.length + duration.enter);
    return () => { stop(); land(); };
  }, [reduced, enter]);
  const scale = theme.textScale ?? 1;
  return (
    <View testID={testID} accessibilityRole="list" style={{ flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
      {chips.map((chip, i) => (
        <Animated.View key={chip.label} accessibilityRole={"listitem" as never} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 5,
          paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, backgroundColor: theme.brandSoft, opacity: enter[i],
          transform: [{ translateY: enter[i].interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
          <View accessible={false} importantForAccessibility="no-hide-descendants">{chip.icon}</View>
          <Text maxFontSizeMultiplier={1.4} style={{ color: theme.brand, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700",
            fontSize: Math.round(12 * scale), lineHeight: Math.round(18 * scale), writingDirection: "rtl" }}>{chip.label}</Text>
        </Animated.View>
      ))}
    </View>
  );
}

/** Each benefit on its own row (an icon tile, a title and one line), rising in one after the other. */
export function InstallBenefits({ items }: { items: { icon: ReactNode; title: string; body: string }[] }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const enter = useMemo(() => items.map(() => new Animated.Value(reduced ? 1 : 0)), [items.length, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reduced) return;
    const run = Animated.sequence([Animated.delay(installGuideTiming.landDelay), Animated.stagger(installGuideTiming.benefit, enter.map((v) =>
      Animated.timing(v, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native })))]);
    const land = () => enter.forEach((v) => v.setValue(1));
    const stop = landRun(run, land, installGuideTiming.landDelay + installGuideTiming.benefit * enter.length + duration.enter);
    return () => { stop(); land(); };
  }, [enter, reduced]);
  const scale = theme.textScale ?? 1;
  return (
    <View style={{ gap: 12 }}>
      {items.map((item, i) => (
        <Animated.View key={item.title} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, opacity: enter[i],
          transform: [{ translateY: enter[i].interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 42, height: 42, borderRadius: theme.radius.sm + 2,
            backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>{item.icon}</View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text maxFontSizeMultiplier={1.6} style={{ color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700",
              fontSize: Math.round(15 * scale), lineHeight: Math.round(24 * scale), textAlign: "right", writingDirection: "rtl" }}>{item.title}</Text>
            <Text maxFontSizeMultiplier={1.6} style={{ color: theme.inkSoft, fontFamily: theme.font.regular, fontSize: Math.round(13 * scale),
              lineHeight: Math.round(21 * scale), textAlign: "right", writingDirection: "rtl" }}>{item.body}</Text>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

export type InstallStep = { text: string; glyph?: ReactNode; testID?: string };

/** Numbered steps; the current one glows in turn (1 › 2 › 3 › 1…), as if her finger went through them. */
export function InstallSteps({ steps, testID }: { steps: InstallStep[]; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [current, setCurrent] = useState(0);
  const pulse = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced || steps.length < 2) return;
    const timer = setInterval(() => setCurrent((c) => (c + 1) % steps.length), installGuideTiming.step);
    return () => clearInterval(timer);
  }, [reduced, steps.length]);
  useEffect(() => {
    if (reduced) { pulse.setValue(1); return; }
    pulse.setValue(0);
    const run = Animated.timing(pulse, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [current, reduced, pulse]);
  const scale = theme.textScale ?? 1;
  return (
    <View testID={testID} accessibilityRole="list" style={{ gap: 10 }}>
      {steps.map((step, i) => {
        const on = !reduced && i === current;
        return (
          <View key={step.text} testID={step.testID} accessibilityRole={"listitem" as never}
            style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12,
              borderRadius: theme.radius.md, borderWidth: 1, borderColor: on ? theme.brand : theme.line,
              backgroundColor: on ? theme.brandSoft : theme.surface }}>
            <Animated.View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center",
              backgroundColor: on ? theme.brandFill ?? theme.brand : theme.surfaceAlt,
              transform: [{ scale: on ? pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.14, 1] }) : 1 }] }}>
              <Text style={{ color: on ? theme.onBrand : theme.inkSoft, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 14 }}>
                {(i + 1).toLocaleString("ar-EG")}
              </Text>
            </Animated.View>
            <Text maxFontSizeMultiplier={1.6} style={{ flex: 1, color: theme.ink, fontFamily: theme.font.regular, fontSize: Math.round(15 * scale),
              lineHeight: Math.round(24 * scale), textAlign: "right", writingDirection: "rtl" }}>{step.text}</Text>
            {!!step.glyph && <View accessible={false} importantForAccessibility="no-hide-descendants"
              style={{ minWidth: 40, height: 40, paddingHorizontal: 6, borderRadius: 10, backgroundColor: theme.surfaceAlt, alignItems: "center", justifyContent: "center" }}>{step.glyph}</View>}
          </View>
        );
      })}
    </View>
  );
}

/** A gold arrow nudging toward the browser's own button (below the page on iPhone Safari, above it elsewhere). */
export function PointerArrow({ direction, label, testID }: { direction: "up" | "down"; label: string; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const nudge = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { nudge.setValue(0); return; }
    const run = Animated.loop(Animated.sequence([
      Animated.timing(nudge, { toValue: 1, duration: 520, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(nudge, { toValue: 0, duration: 520, easing: ease.inOut, useNativeDriver: native }),
      Animated.delay(500),
    ]));
    run.start();
    return () => { run.stop(); nudge.setValue(0); };
  }, [reduced, nudge]);
  const travel = direction === "down" ? 7 : -7;
  const arrow = (
    <Animated.View style={{ transform: [{ translateY: nudge.interpolate({ inputRange: [0, 1], outputRange: [0, travel] }) }] }}>
      <Svg width={26} height={26} viewBox="0 0 24 24" style={{ transform: [{ rotate: direction === "up" ? "180deg" : "0deg" }] }}>
        <Path d="M12 3v15M5 12l7 7 7-7" stroke={theme.gold} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    </Animated.View>
  );
  return (
    <View testID={testID} accessible accessibilityLabel={label} style={{ alignItems: "center", gap: 4 }}>
      {direction === "up" && arrow}
      <Text style={{ color: theme.goldInk, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 13,
        textAlign: "center", writingDirection: "rtl" }}>{label}</Text>
      {direction === "down" && arrow}
    </View>
  );
}

// The browsers' own glyphs, drawn as they look (iOS Share, iOS «إضافة إلى الشاشة الرئيسية», •••, ⋮).
export function ShareGlyph({ size = 24, color }: { size?: number; color?: string }) {
  const theme = useUITheme();
  const c = color ?? theme.info;
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M8 9H6.5A1.5 1.5 0 0 0 5 10.5v9A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17.5 9H16" stroke={c} strokeWidth={1.8} strokeLinecap="round" />
    <Path d="M12 14V3M8.5 6.5 12 3l3.5 3.5" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
export function AddToHomeGlyph({ size = 24, color }: { size?: number; color?: string }) {
  const theme = useUITheme();
  const c = color ?? theme.ink;
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={3.5} y={3.5} width={17} height={17} rx={4} stroke={c} strokeWidth={1.8} />
    <Path d="M12 8v8M8 12h8" stroke={c} strokeWidth={1.8} strokeLinecap="round" />
  </Svg>;
}
export function MoreGlyph({ size = 24, color }: { size?: number; color?: string }) {
  const theme = useUITheme();
  const c = color ?? theme.ink;
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={5} cy={12} r={2} fill={c} /><Circle cx={12} cy={12} r={2} fill={c} /><Circle cx={19} cy={12} r={2} fill={c} />
  </Svg>;
}
export function MenuGlyph({ size = 24, color }: { size?: number; color?: string }) {
  const theme = useUITheme();
  const c = color ?? theme.ink;
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={12} cy={5} r={2} fill={c} /><Circle cx={12} cy={12} r={2} fill={c} /><Circle cx={12} cy={19} r={2} fill={c} />
  </Svg>;
}
/** iOS's «إضافة» button: a word, shown as the system shows it. */
export function WordGlyph({ word, color }: { word: string; color?: string }) {
  const theme = useUITheme();
  return <Text style={{ color: color ?? theme.info, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 14, writingDirection: "rtl" }}>{word}</Text>;
}
