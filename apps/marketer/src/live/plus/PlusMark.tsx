// The NatureCare Plus mark (owner, 3 December 2026: «لوغو الشركة + PLUS، بدون اضافات»): the company's flower exactly as
// its logo draws it (eight connected leaves, without the circle; @naturecare/ui NatureCareFlower) and the word «PLUS» in
// the wordmark's face beside it. Nothing else: no bag, no ring, no crown, and «PLUS» is never a «+» sign. It is the title
// of the Plus screen (one header for screen readers: «NatureCare Plus»).
//
// Motion (plus/motion.ts, row 1): on the first Plus visit of the app session the word «PLUS» fades in (300 ms, ease-out,
// from 120 ms, so it lands as the screen slide settles). It is decoration: it fades only, and the flower stays still. A
// layout entrance (not a shared value set in an effect) so it is painted from its first frame on every platform. Later
// visits, and reduced motion, show it settled at once.
//
// Arriving from the floating portal (portal/PortalFlight.tsx), the mark is veiled while the portal's flower flies into its
// place: it reports where its flower and word sit (window coordinates) so the flight lands exactly there, then shows the
// flower at once (the flying one hands over in the same frame) and fades the word in (140 ms), with no entrance of its own.
import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { NatureCareFlower, type Rect } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { font, space } from "../../design/tokens";
import { PLUS_MOTION } from "./motion";

/** The entrance has played in this app session (the process): it is never stored, so a new launch greets her again. */
let playedThisSession = false;
const wordEntrance = FadeIn.delay(PLUS_MOTION.markDelay).duration(PLUS_MOTION.mark).easing(EASE_OUT).reduceMotion(ReduceMotion.System);

export function PlusMark({ compact = false, veiled = false, onPlaced }: {
  compact?: boolean;
  /** Hidden while the portal's flight brings the logo here. */
  veiled?: boolean;
  /** Where the flower and the word «PLUS» sit in the window, once laid out (and again after any layout change). */
  onPlaced?: (logo: Rect, word: Rect) => void;
}) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  // Decided once for this mount: a re-render never replays it (and a flight is the entrance when it arrives veiled).
  const [play] = useState(() => !reduced && !playedThisSession && !veiled);
  useEffect(() => { if (play || veiled) playedThisSession = true; }, [play]); // eslint-disable-line react-hooks/exhaustive-deps
  const logoRef = useRef<React.ComponentRef<typeof View>>(null);
  const wordRef = useRef<React.ComponentRef<typeof Animated.View>>(null);
  const word = useSharedValue(veiled ? 0 : 1);
  useEffect(() => { word.set(veiled ? 0 : reduced ? 1 : withTiming(1, { duration: 140, easing: EASE_OUT })); }, [veiled, reduced, word]);
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.get() }));
  const measure = () => {
    if (!onPlaced) return;
    logoRef.current?.measureInWindow((x, y, width, height) => {
      wordRef.current?.measureInWindow((wx, wy, ww, wh) => onPlaced({ x, y, width, height }, { x: wx, y: wy, width: ww, height: wh }));
    });
  };
  const wordSize = compact ? 18 : 20;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="NatureCare Plus" testID="plus-mark"
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, flexShrink: 1, minWidth: 0 }}>
      <View ref={logoRef} collapsable={false} onLayout={measure} style={{ opacity: veiled ? 0 : 1 }}>
        <NatureCareFlower size={compact ? 36 : 40} backing={null} />
      </View>
      <Animated.View ref={wordRef} collapsable={false} entering={play ? wordEntrance : undefined} testID="plus-word" style={[{ flexShrink: 1, minWidth: 0 }, wordStyle]}>
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1}
          style={{ fontFamily: font.wordmark, fontSize: wordSize, lineHeight: Math.round(wordSize * 1.3), letterSpacing: 2.4, color: c.brand, writingDirection: "ltr" }}>
          PLUS
        </Text>
      </Animated.View>
    </View>
  );
}
