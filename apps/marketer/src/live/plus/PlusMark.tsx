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
// flower and the word at once under the flight's last frame (the flying ones land exactly on them and leave two frames
// later), with no entrance of its own, so «PLUS» never dips at the hand-off.
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { NatureCareFlower, PlusWord, type Rect } from "@naturecare/ui";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { space } from "../../design/tokens";
import { PLUS_MOTION } from "./motion";
import { usePlusRelief } from "./portal/usePlusRelief";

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
  const reduced = useReducedMotionSetting();
  // Decided once for this mount: a re-render never replays it (and a flight is the entrance when it arrives veiled).
  const [play] = useState(() => !reduced && !playedThisSession && !veiled);
  useEffect(() => { if (play || veiled) playedThisSession = true; }, [play]); // eslint-disable-line react-hooks/exhaustive-deps
  const logoRef = useRef<React.ComponentRef<typeof View>>(null);
  const wordRef = useRef<React.ComponentRef<typeof Animated.View>>(null);
  const word = useSharedValue(veiled ? 0 : 1);
  useEffect(() => { word.set(veiled ? 0 : 1); }, [veiled, word]);
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.get() }));
  const measure = () => {
    if (!onPlaced) return;
    logoRef.current?.measureInWindow((x, y, width, height) => {
      wordRef.current?.measureInWindow((wx, wy, ww, wh) => onPlaced({ x, y, width, height }, { x: wx, y: wy, width: ww, height: wh }));
    });
  };
  // The same «PLUS» the floating mark carries (Cinzel capitals in relief), straight here and at the header's size; it never
  // scales with the text size, like the flower beside it.
  const cap = compact ? 13 : 14;
  const relief = usePlusRelief();
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="NatureCare Plus" testID="plus-mark"
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, flexShrink: 1, minWidth: 0 }}>
      <View ref={logoRef} collapsable={false} onLayout={measure} style={{ opacity: veiled ? 0 : 1 }}>
        <NatureCareFlower size={compact ? 36 : 40} backing={null} relief={relief.flower} />
      </View>
      <Animated.View ref={wordRef} collapsable={false} entering={play ? wordEntrance : undefined} testID="plus-word" style={[{ flexShrink: 1, minWidth: 0 }, wordStyle]}>
        <PlusWord cap={cap} halo={null} relief={relief.word} />
      </Animated.View>
    </View>
  );
}
