// The approved Plus header pairs the company lotus with a two-line wordmark. Keep one spoken title and
// measure only the four capitals as the landing point for the matching letters in the floating portal.
//
// Motion (plus/motion.ts, row 1): on the first Plus visit of the app session the word «PLUS» fades in (300 ms, ease-out,
// from 120 ms, so it lands as the screen slide settles). It is decoration: it fades only, and the flower stays still. A
// layout entrance (not a shared value set in an effect) so it is painted from its first frame on every platform. Later
// visits, and reduced motion, show it settled at once.
//
// Arriving from the floating portal (portal/PortalFlight.tsx), the mark is veiled while the portal's flower flies into its
// place: it reports where its flower and word sit (window coordinates) so the flight lands exactly there, then shows the
// flower and the word at once under the flight's last frame (the flying ones land exactly on them and leave two frames
// later), with no entrance of its own, so «PLUS» never dips at the hand-off.
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { NatureCareFlower, PlusWord, type Rect } from "@naturecare/ui";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { Txt } from "../../design/kit";
import { usePalette, useThemeName } from "../../design/Theme";
import { font } from "../../design/tokens";
import { PLUS_MOTION } from "./motion";
import { usePlusRelief } from "./portal/usePlusRelief";

/** The entrance has played in this app session (the process): it is never stored, so a new launch greets her again. */
let playedThisSession = false;
const wordEntrance = FadeIn.delay(PLUS_MOTION.markDelay).duration(PLUS_MOTION.mark).easing(EASE_OUT).reduceMotion(ReduceMotion.System);

// Shared with Shell’s first-flight estimate, before the measured rectangles are available.
export const plusMarkMetrics = (compact: boolean) => ({
  cap: compact ? 7.5 : 8.5, logoSize: compact ? 36 : 37, gap: compact ? 5 : 8, nameWidth: compact ? 92 : 108,
  nameSize: compact ? 18 : 21, lineHeight: compact ? 22 : 26, top: 8,
});

export function PlusMark({ compact = false, veiled = false, onPlaced }: {
  compact?: boolean;
  /** Hidden while the portal's flight brings the logo here. */
  veiled?: boolean;
  /** Where the flower and the word «PLUS» sit in the window, once laid out (and again after any layout change). */
  onPlaced?: (logo: Rect, word: Rect) => void;
}) {
  const reduced = useReducedMotionSetting();
  // Decided once for this mount: a re-render never replays it (and a flight is the entrance when it arrives veiled).
  const [play] = useState(() => !reduced && !playedThisSession && !veiled);
  useEffect(() => { if (play || veiled) playedThisSession = true; }, [play]); // eslint-disable-line react-hooks/exhaustive-deps
  const logoRef = useRef<React.ComponentRef<typeof View>>(null);
  const wordRef = useRef<React.ComponentRef<typeof View>>(null);
  const word = useSharedValue(veiled ? 0 : 1);
  useEffect(() => { word.set(veiled ? 0 : 1); }, [veiled, word]);
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.get() }));
  const measure = () => {
    if (!onPlaced) return;
    logoRef.current?.measureInWindow((x, y, width, height) => {
      wordRef.current?.measureInWindow((wx, wy, ww, wh) => onPlaced({ x, y, width, height }, { x: wx, y: wy, width: ww, height: wh }));
    });
  };
  const { cap, logoSize, gap, nameWidth, nameSize, lineHeight, top } = plusMarkMetrics(compact);
  const relief = usePlusRelief();
  const palette = usePalette();
  const standard = useThemeName() === "nature";
  const gold = standard ? "#976b2f" : palette.goldInk;
  const accent = { crest: palette.gold, body: gold, edge: gold, side: gold, rim: gold };
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="NatureCare Plus" testID="plus-mark"
      style={{ flexDirection: "row-reverse", alignItems: "center", gap, flexShrink: 1, minWidth: 0 }}>
      <View ref={logoRef} collapsable={false} onLayout={measure} style={{ opacity: veiled ? 0 : 1 }}>
        <NatureCareFlower size={logoSize} backing={null} relief={relief.flower} />
      </View>
      <Animated.View entering={play ? wordEntrance : undefined} testID="plus-word"
        style={[{ alignItems: "center", paddingTop: top, width: nameWidth, flexShrink: 1, minWidth: 0 }, wordStyle]}>
        <View ref={wordRef} collapsable={false} onLayout={measure} testID="plus-capitals">
          <PlusWord cap={cap} halo={null} relief={accent} />
        </View>
        <Txt allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} accessible={false}
          style={{ fontFamily: font.wordmark, fontSize: nameSize, lineHeight, letterSpacing: -0.7, includeFontPadding: false,
            textAlign: "center", writingDirection: "ltr", color: standard ? "#073f32" : palette.brand }}>NatureCare</Txt>
      </Animated.View>
    </View>
  );
}
