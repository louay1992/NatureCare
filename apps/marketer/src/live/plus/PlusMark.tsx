// The NatureCare Plus mark: the original NatureCare logo exactly as the home header shows it (the marketer's gold bag,
// live from the console through useBrandLogo with the bundled mark as fallback, and the «NatureCare» wordmark in its own
// face), with the word «Plus» smaller above the wordmark. The logo is never redrawn and «Plus» is never a «+» sign.
// It is the title of the Plus screen (one header for screen readers: «NatureCare Plus»).
//
// Motion (plus/motion.ts, row 1): on the first Plus visit of the app session the word «Plus» fades in (300 ms, ease-out,
// from 120 ms, so it lands as the screen slide settles). It is decoration: it fades only, and the bag and the wordmark
// stay still. A layout entrance (not a shared value set in an effect) so it is painted from its first frame on every
// platform. Later visits, and reduced motion, show it settled at once.
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { LiveBrandMark } from "../BrandLogo";
import { usePalette } from "../../design/Theme";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { font, space } from "../../design/tokens";
import { PLUS_MOTION } from "./motion";

/** The entrance has played in this app session (the process): it is never stored, so a new launch greets her again. */
let playedThisSession = false;
const wordEntrance = FadeIn.delay(PLUS_MOTION.markDelay).duration(PLUS_MOTION.mark).easing(EASE_OUT).reduceMotion(ReduceMotion.System);

export function PlusMark({ compact = false }: { compact?: boolean }) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  // Decided once for this mount: a re-render never replays it.
  const [play] = useState(() => !reduced && !playedThisSession);
  useEffect(() => { if (play) playedThisSession = true; }, [play]);
  const wordmark = compact ? 17 : 19;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="NatureCare Plus" testID="plus-mark"
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, flexShrink: 1, minWidth: 0 }}>
      <LiveBrandMark size={compact ? 36 : 40} />
      <View style={{ alignItems: "flex-end", flexShrink: 1, minWidth: 0 }}>
        <Animated.View entering={play ? wordEntrance : undefined} testID="plus-word">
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
