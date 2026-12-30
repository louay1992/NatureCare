// The celebration window: the rare moment something big is earned (a new club tier for the marketer; later a captain
// milestone). A centred card over the dimmed scrim, with a hero for the app's own art (the marketer's plant replaying
// its growth), a soft gold glow behind it and a gold ring that breathes out once on each `pulse`, then an eyebrow, the
// title, one line of what it brings, a next step, and two actions. Close (X), Android Back and a scrim tap close it.
// On a short landscape screen the hero stands beside the words (on the reading side), so the title never scrolls away.
//
// Motion (development plan §8; delight budget, a few times a month at most):
//  - scrim fades in (280ms, ease out); the card rises 28 → 0 and scales 0.94 → 1 on a gentle spring (≈480ms, bounce
//    ≈0.2) while its opacity comes up in 200ms. One entrance for the card: its words and actions ride in with it (no
//    second wave inside a moving card), and the actions work from the first frame.
//  - the art is the lead inside the card: it starts when the card has nearly landed (`entered`), and the ring breathes
//    once on each `pulse` (900ms), landing with the art's own moment (the marketer's pollen burst).
//  - exit: everything leaves together in 200ms (ease out, 16px drop): faster than the entrance.
//  - reduced motion (app or system): no spring, no ring, the art is told so; the scrim and card fade in 200ms.
// Haptics stay with the app (its preference): `onShown` fires once per opening, as the window starts to open.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { landRun } from "./readableFade";
import { useLayerBack } from "./layerBack";
import { ease, native } from "./motion";
import { T, touch, useType } from "./internal";
import { useReduceMotion, useUITheme } from "./theme";
import { ToastLayer } from "./Toast";
import { kitShadow } from "./shadow";

export type CelebrationAction = {
  label: string;
  onPress: () => void;
  /** Shows the waiting state (its own label and three breathing dots) and blocks a second press. */
  busy?: boolean;
  busyLabel?: string;
  hint?: string;
  testID?: string;
};
export type CelebrationArtState = { entered: boolean; reduced: boolean; heroHeight: number; width: number };
export type CelebrationProps = {
  visible: boolean;
  eyebrow: string;
  title: string;
  body?: string;
  note?: string;
  /** Spoken once when the window opens. */
  label?: string;
  art: ReactNode | ((state: CelebrationArtState) => ReactNode);
  /** Each change breathes the gold ring out once behind the art (the marketer passes each pollen burst). */
  pulse?: number;
  primary: CelebrationAction;
  secondary?: CelebrationAction;
  /** A problem with the last action, shown above the actions until the next try. The window stays open. */
  problem?: string;
  onClose: () => void;
  onShown?: () => void;
  onHidden?: () => void;
  closeLabel?: string;
  testID?: string;
};

export const celebrationTiming = {
  scrim: 280, cardOpacity: 200, spring: { stiffness: 170, damping: 21, mass: 1 }, rise: 28,
  artAfter: 160, ring: 900, exit: 200, still: 200,
} as const;

/** By when the card's spring has long come to rest: past it, an entrance that never reported is taken as over. */
const CARD_SETTLED = 1200;

export function Celebration(props: CelebrationProps) {
  const { visible, onHidden } = props;
  const [rendered, setRendered] = useState(visible);
  const hidden = useRef(onHidden);
  hidden.current = onHidden;
  useEffect(() => { if (visible) setRendered(true); }, [visible]);
  if (!rendered) return null;
  return <CelebrationWindow {...props} onGone={() => { setRendered(false); hidden.current?.(); }} />;
}

function CelebrationWindow({ visible, eyebrow, title, body, note, label, art, pulse = 0, primary, secondary, problem, onClose, onShown, onGone,
  closeLabel = "إغلاق", testID }: CelebrationProps & { onGone: () => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { px } = useType();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const compact = theme.density === "compact";
  const small = screenH < 700 || screenW < 370;
  // A short landscape screen puts the hero beside the text (on the reading side) so the title is never scrolled away.
  const wide = screenW > screenH && screenH < 520;
  const cardW = wide ? Math.min(640, screenW - 32) : Math.min(400, screenW - 32);
  const heroW = wide ? Math.round(cardW * 0.42) : cardW;
  const heroH = wide ? Math.min(screenH - 48, 300) : small ? 172 : 212;
  const pad = compact ? 16 : 20;
  const busy = !!primary.busy;

  const scrim = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const [entered, setEntered] = useState(false);
  const shown = useRef(onShown);
  shown.current = onShown;
  const gone = useRef(onGone);
  gone.current = onGone;

  // Entrance on open, exit on close; each stops whatever was running, so a quick close mid-entrance leaves cleanly.
  useEffect(() => {
    let finished = false;
    if (visible) {
      shown.current?.();
      if (label) AccessibilityInfo.announceForAccessibility?.(label);
      if (reduced) {
        lift.setValue(1); setEntered(true);
        const run = Animated.parallel([scrim, fade].map((v) => Animated.timing(v, { toValue: 1, duration: celebrationTiming.still, easing: ease.out, useNativeDriver: native })));
        return landRun(run, () => { scrim.setValue(1); fade.setValue(1); }, celebrationTiming.still);
      }
      const timer = setTimeout(() => setEntered(true), celebrationTiming.artAfter);
      const run = Animated.parallel([
        Animated.timing(scrim, { toValue: 1, duration: celebrationTiming.scrim, easing: ease.out, useNativeDriver: native }),
        Animated.timing(fade, { toValue: 1, duration: celebrationTiming.cardOpacity, easing: ease.out, useNativeDriver: native }),
        Animated.spring(lift, { toValue: 1, ...celebrationTiming.spring, useNativeDriver: native }),
      ]);
      const stop = landRun(run, () => { scrim.setValue(1); fade.setValue(1); lift.setValue(1); }, CARD_SETTLED);
      return () => { clearTimeout(timer); stop(); };
    }
    const done = () => { if (!finished) { finished = true; gone.current(); } };
    // A cancelled animation still closes; the timer also covers a missing completion callback.
    const safety = setTimeout(done, celebrationTiming.exit + 120);
    const run = Animated.parallel([scrim, fade].map((v) => Animated.timing(v, { toValue: 0, duration: celebrationTiming.exit, easing: ease.out, useNativeDriver: native })));
    ring.stopAnimation(); ring.setValue(0);
    run.start(() => done());
    return () => { clearTimeout(safety); run.stop(); };
    // The entrance plays once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // The gold ring breathes out once per pulse (never on its own, never with reduced motion).
  useEffect(() => {
    if (!pulse || reduced || !visible) return;
    ring.setValue(0);
    const run = Animated.sequence([
      Animated.timing(ring, { toValue: 1, duration: celebrationTiming.ring * 0.3, easing: ease.out, useNativeDriver: native }),
      Animated.timing(ring, { toValue: 2, duration: celebrationTiming.ring * 0.7, easing: ease.out, useNativeDriver: native }),
    ]);
    run.start();
    return () => run.stop();
  }, [pulse, reduced, visible, ring]);

  const leaving = !visible;
  const close = () => { if (!busy && !leaving) onClose(); };
  // The browser's Back closes it like Android's Back (stays while busy or already leaving).
  useLayerBack(!leaving, close);
  const fill = theme.brandFill ?? theme.brand;
  const ground = theme.window ?? theme.surface;
  const ringSize = Math.min(heroH, heroW) * 0.82;
  const artState: CelebrationArtState = { entered: entered && visible, reduced, heroHeight: heroH, width: heroW };

  const hero = (
    <View style={{ width: heroW, height: heroH, alignItems: "center", justifyContent: "flex-end", overflow: "hidden" }}>
      <Svg width={heroW} height={heroH} style={{ position: "absolute", top: 0, left: 0 }} accessible={false} aria-hidden>
        <Defs>
          <RadialGradient id="ncCelebrationGlow" cx="50%" cy="58%" rx="58%" ry="62%">
            <Stop offset="0" stopColor={theme.goldSoft} stopOpacity={1} />
            <Stop offset="0.55" stopColor={theme.brandSoft} stopOpacity={0.9} />
            <Stop offset="1" stopColor={ground} stopOpacity={1} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={heroW} height={heroH} fill="url(#ncCelebrationGlow)" />
        {/* A low hill under the art, in the brand tone, so the art stands on something. */}
        <Path d={`M0 ${heroH} L0 ${heroH - 18} Q${heroW / 2} ${heroH - 40} ${heroW} ${heroH - 18} L${heroW} ${heroH}Z`} fill={ground} />
      </Svg>
      <Animated.View pointerEvents="none" accessible={false} style={{
        position: "absolute", width: ringSize, height: ringSize, borderRadius: ringSize / 2, borderWidth: 2.5, borderColor: theme.gold,
        top: (heroH - ringSize) / 2 - 6, left: (heroW - ringSize) / 2,
        opacity: ring.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 0.85, 0] }),
        transform: [{ scale: ring.interpolate({ inputRange: [0, 1, 2], outputRange: [0.88, 1, 1.16] }) }],
      }} />
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ alignItems: "center", justifyContent: "flex-end" }}>
        {typeof art === "function" ? art(artState) : art}
      </View>
    </View>
  );
  const words = (
    // Beside the hero, the text clears the X in the corner above it.
    <View style={{ paddingHorizontal: pad, paddingTop: wide ? touch + 8 : compact ? 4 : 8, gap: compact ? 6 : 8, alignItems: "center" }}>
      <View style={{ paddingHorizontal: 12, paddingVertical: 3, borderRadius: 999, backgroundColor: theme.goldSoft }}>
        <T size={13} bold center color={theme.goldInk} numberOfLines={1}>{eyebrow}</T>
      </View>
      <View style={{ alignSelf: "stretch" }}>
        <T accessibilityRole="header" size={small ? 24 : 27} bold center numberOfLines={2} style={{ lineHeight: Math.round(px(small ? 24 : 27) * 1.35) }}>{title}</T>
      </View>
      {/* What it brings is content, read in full: up to four lines at a small width or a large text size (the words scroll
          inside the card; the actions stay below them). */}
      {!!body && <View style={{ alignSelf: "stretch" }}>
        <T size={15} center color={theme.inkSoft} numberOfLines={4} ellipsizeMode="tail">{body}</T>
      </View>}
      {!!note && <View style={{ alignSelf: "stretch", paddingTop: 2 }}>
        <T size={13} bold center color={theme.brand} numberOfLines={2}>{note}</T>
      </View>}
    </View>
  );
  const actions = (
    <View style={{ paddingHorizontal: pad, paddingTop: compact ? 12 : 16, paddingBottom: compact ? 12 : 16, gap: 6 }}>
      {!!problem && (
        <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ borderRadius: theme.radius.sm, backgroundColor: theme.dangerSoft, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 4 }}>
          <T size={13} center color={theme.danger}>{problem}</T>
        </View>
      )}
      <Pressable testID={primary.testID} accessibilityRole="button" accessibilityLabel={busy ? primary.busyLabel ?? primary.label : primary.label}
        accessibilityHint={primary.hint} accessibilityState={{ busy, disabled: busy }} aria-busy={busy} disabled={busy || leaving} onPress={primary.onPress}
        style={({ pressed }) => ({ minHeight: 52, borderRadius: theme.radius.md, backgroundColor: fill, alignItems: "center", justifyContent: "center",
          flexDirection: "row-reverse", gap: 8, paddingHorizontal: 16, opacity: pressed ? 0.92 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <T size={16} bold center color={theme.onBrand} numberOfLines={1}>{busy ? primary.busyLabel ?? primary.label : primary.label}</T>
        {busy && <WaitingDots color={theme.onBrand} reduced={reduced} />}
      </Pressable>
      {secondary && (
        <Pressable testID={secondary.testID} accessibilityRole="button" accessibilityLabel={secondary.label} accessibilityHint={secondary.hint}
          disabled={busy || leaving} onPress={secondary.onPress}
          style={({ pressed }) => ({ minHeight: touch, borderRadius: theme.radius.md, alignItems: "center", justifyContent: "center",
            backgroundColor: pressed ? theme.surfaceAlt : "transparent", opacity: busy ? 0.5 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
          <T size={15} bold center color={theme.brand} numberOfLines={1}>{secondary.label}</T>
        </Pressable>
      )}
    </View>
  );
  const scroll = (children: React.ReactNode) => (
    <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1 }} style={{ flexShrink: 1 }}>{children}</ScrollView>
  );

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={close}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }} pointerEvents={leaving ? "none" : "box-none"}>
        <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.scrim, opacity: scrim }}>
          {/* A tap outside closes; screen readers get the X and Back instead of a second «إغلاق» covering the screen. */}
          <Pressable style={{ flex: 1 }} accessible={false} importantForAccessibility="no" aria-hidden disabled={busy || leaving} onPress={close} />
        </Animated.View>
        <Animated.View testID={testID} accessibilityViewIsModal aria-modal style={{
          width: cardW, maxHeight: screenH - 48, borderRadius: theme.radius.lg, borderCurve: "continuous", backgroundColor: ground, overflow: "hidden",
          boxShadow: kitShadow.modal,
          opacity: fade,
          transform: [
            { translateY: leaving ? fade.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) : lift.interpolate({ inputRange: [0, 1], outputRange: [celebrationTiming.rise, 0] }) },
            { scale: leaving ? fade.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) : lift.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
          ],
        }}>
          {/* The X sits in the card's top-left corner: over the hero in portrait, above the words beside it in landscape. */}
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} disabled={busy || leaving} onPress={close} hitSlop={4}
            style={({ pressed }) => ({ position: "absolute", top: 8, left: 8, zIndex: 2, width: touch, height: touch, borderRadius: touch / 2, alignItems: "center",
              justifyContent: "center", backgroundColor: pressed ? theme.surfaceAlt : "transparent", opacity: busy ? 0.4 : 1,
              transform: [{ scale: pressed ? 0.94 : 1 }] })}>
            <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false} aria-hidden>
              <Path d="M6 6 L18 18 M18 6 L6 18" stroke={theme.inkSoft} strokeWidth={2.2} strokeLinecap="round" />
            </Svg>
          </Pressable>
          {wide ? (
            // The hero on the reading side (right), the words and actions beside it.
            <View style={{ flexDirection: "row-reverse", flexShrink: 1 }}>
              {hero}
              <View style={{ flex: 1, flexShrink: 1 }}>{scroll(words)}{actions}</View>
            </View>
          ) : (
            <>{scroll(<>{hero}{words}</>)}{actions}</>
          )}
        </Animated.View>
      </View>
      {/* A toast fired while the celebration is open (its action failing, say) shows above it, not behind its window. */}
      <ToastLayer />
    </Modal>
  );
}

/** Three dots breathing in turn while an action prepares (a real wait, so it loops); still with reduced motion. */
export function WaitingDots({ color, reduced }: { color: string; reduced: boolean }) {
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(reduced ? 1 : 0.35))).current;
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.stagger(120, dots.map((d) => Animated.sequence([
      Animated.timing(d, { toValue: 1, duration: 260, easing: ease.out, useNativeDriver: native }),
      Animated.timing(d, { toValue: 0.35, duration: 360, easing: ease.out, useNativeDriver: native }),
    ]))));
    loop.start();
    return () => loop.stop();
  }, [dots, reduced]);
  return (
    <View accessible={false} style={{ flexDirection: "row-reverse", gap: 4 }}>
      {dots.map((d, i) => <Animated.View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, opacity: d }} />)}
    </View>
  );
}
