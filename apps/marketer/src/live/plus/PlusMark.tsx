// The NatureCare Plus mark: the original NatureCare logo exactly as the home header shows it (the marketer's gold bag,
// live from the console through useBrandLogo with the bundled mark as fallback, and the «NatureCare» wordmark in its own
// face), with the word «Plus» smaller above the wordmark. The logo is never redrawn and «Plus» is never a «+» sign.
// It is the title of the Plus screen (one header for screen readers: «NatureCare Plus»).
//
// Motion (plus/motion.ts, row 1): on the first Plus visit of the app session the word «Plus» fades in (300 ms, ease-out,
// from 120 ms, so it lands as the screen slide settles). It is decoration: it fades only, and the bag and the wordmark
// stay still. A layout entrance (not a shared value set in an effect) so it is painted from its first frame on every
// platform. Later visits, and reduced motion, show it settled at once.
//
// Arriving from the floating portal (portal/PortalFlight.tsx), the mark is veiled while the portal's logo flies into its
// place: it reports where its logo and word sit (window coordinates) so the flight lands exactly there, then shows the
// logo at once (the flying one hands over in the same frame) and fades the word in (140 ms), with no entrance of its own.
import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { Rect } from "@naturecare/ui";
import { LiveBrandMark } from "../BrandLogo";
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
  /** Where the logo and the word «Plus» sit in the window, once laid out (and again after any layout change). */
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
  const wordmark = compact ? 17 : 19;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="NatureCare Plus" testID="plus-mark"
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, flexShrink: 1, minWidth: 0 }}>
      <View ref={logoRef} collapsable={false} onLayout={measure} style={{ opacity: veiled ? 0 : 1 }}>
        <LiveBrandMark size={compact ? 36 : 40} />
      </View>
      <View style={{ alignItems: "flex-end", flexShrink: 1, minWidth: 0 }}>
        <Animated.View ref={wordRef} collapsable={false} entering={play ? wordEntrance : undefined} testID="plus-word" style={wordStyle}>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1}
            style={{ fontFamily: font.wordmark, fontSize: compact ? 11 : 12, lineHeight: compact ? 13 : 15, letterSpacing: 1.6, color: c.goldInk, writingDirection: "ltr" }}>
            Plus
          </Text>
        </Animated.View>
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1}
          style={{ fontFamily: font.wordmark, fontSize: wordmark, lineHeight: Math.round(wordmark * 1.3), letterSpacing: 0.2, color: c.ink, writingDirection: "ltr" }}>
          NatureCare
        </Text>
      </View>
    </View>
  );
}
