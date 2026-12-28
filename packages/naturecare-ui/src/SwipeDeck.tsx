// The swipe-cards deck (owner's brief, 7 December 2026, after the «Swipe Cards» example of the reel «10 Claude Image
// sliders»): the product's pictures as a small stack of cards in one frame. The front card follows the finger and leans
// with it; the card behind rises into the frame as the drag goes on; past the threshold (or on a flick) the front card
// is thrown out in the gesture's direction and the next picture settles where it was. A short drag returns the card.
// A drag the other way brings the previous picture back from where the thrown cards went. In Arabic the next picture
// comes with a drag to the right, as every gallery of both apps (gallery.ts, deck.ts).
//
// Motion: the drag and the settle run on the UI thread (a Reanimated shared value; PanResponder only writes it, as in
// CardGallery; it predates the apps' react-native-gesture-handler and works as it is). Every card's pose comes from one fractional
// `position`, so the index can change under the cards without a jump. The settle is a 260 ms ease-out (a thrown card
// leaves quickly; a returned one lands softly). Reduced motion: no lean, no scale, no lift; the card still moves with
// her finger (it is her own drag), the buttons and the dots change the picture at once.
//
// The horizontal axis is taken only on a clearly sideways move (deck.ts axisLock), so the page scrolls freely under
// the deck. Needs react-native-reanimated and react-native-worklets; imported from its own path
// (`@naturecare/ui/src/SwipeDeck`), like CardGallery, so the kit's index keeps to core Animated.
import React, { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PanResponder, Pressable, StyleSheet, View, type AccessibilityActionEvent } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { landTiming } from "./landTiming";
import { useReduceMotion, useUITheme } from "./theme";
import { PageDots } from "./PageDots";
import { swipeSurface } from "./webTouch";
import { axisLock, deckDrag, deckPose, deckRelease, deckStep, releaseSpeed, DECK_THROW } from "./deck";
import { EASE_IN_OUT, EASE_OUT } from "./curves";

/** The first-visit hint: the front card leans 14pt the way the next picture comes, then springs home. */
const NUDGE = 14, NUDGE_DELAY = 600;
const SETTLE = { duration: 260, easing: EASE_OUT, reduceMotion: ReduceMotion.Never } as const;
const SETTLE_REDUCED = { duration: 160, easing: EASE_OUT, reduceMotion: ReduceMotion.Never } as const;
/** Room under the front card for the cards behind it, and at the sides for a leaning card. */
const BELOW = 14, SIDE = 10;
const cardShadow = { shadowColor: "#1a2c21", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 } as const;

export type SwipeDeckProps = {
  count: number;
  /** The picture in front (kept by the screen, so the viewer and Back return to it). */
  index: number;
  /** Each picture the deck settles on (after the settle). */
  onIndex: (index: number) => void;
  /** A card's content (its picture, contained in the frame). `active`: the front card. */
  renderItem: (index: number, active: boolean) => ReactNode;
  /** The tap on the front card (the full-screen viewer). */
  onOpen: (index: number) => void;
  /** What a screen reader says for the front card, e.g. «صورة 2 من 4». */
  labelOf: (index: number) => string;
  /** What a double tap does («يفتح المعاينة»). */
  hint: string;
  height: number;
  /** Inside a clipped picture frame the front card occupies the whole viewport. */
  flush?: boolean;
  /** The app's own reduced-motion setting; the kit's (the system's) when omitted. */
  reduced?: boolean;
  /** Feedback as another picture comes to the front from her own drag (the app's tick and sound), with its index. */
  onStep?: (index: number) => void;
  /** A drag thrown past the first or the last picture: nothing turns (the app's soft «end» sound). */
  onEdge?: () => void;
  /** Drawn over the frame (counters, buttons, dots): it never moves with the cards. A function receives the deck's
   *  fractional position, so page dots can follow the drag. */
  overlay?: ReactNode | ((position: SharedValue<number>) => ReactNode);
  /** Once, 600 ms after the deck has its width: the front card leans 14pt toward the next picture and springs back,
   *  so she sees the cards move with a drag. Skipped with reduced motion and for a single picture; her touch stops it. */
  nudge?: boolean;
  testID?: string;
};

export function SwipeDeck({ count, index, onIndex, renderItem, onOpen, labelOf, hint, height, flush = false, reduced: reducedProp, onStep, onEdge, overlay, nudge = false, testID }: SwipeDeckProps) {
  const theme = useUITheme();
  const kitReduced = useReduceMotion();
  const reduced = reducedProp ?? kitReduced;
  const [width, setWidth] = useState(0);
  const side = flush ? 0 : SIDE, below = flush ? 0 : BELOW;
  const cardWidth = Math.max(0, width - side * 2);
  const position = useSharedValue(index);
  const heading = useSharedValue(index), anchor = useSharedValue(index);

  const report = useCallback((target: number) => { if (target !== index) onIndex(target); }, [index, onIndex]);
  // The settle in progress: whatever takes the deck from it (a grab, another settle, an index from outside) stops its
  // landing too. When its end is never told, the picture is put in front and reported all the same.
  const landing = useRef<(() => void) | null>(null);
  useEffect(() => () => landing.current?.(), []);
  const settleOn = useCallback((target: number, instant = false) => {
    landing.current?.();
    heading.set(target);
    if (target !== index) onStep?.(target);
    cancelAnimation(position);
    if (instant) { position.set(target); report(target); return; }
    landing.current = landTiming(position, target, reduced ? SETTLE_REDUCED : SETTLE, () => report(target));
  }, [heading, index, onStep, position, reduced, report]);

  // A new index from outside (a dot, a button, the viewer closed on another picture): the deck moves there, at once
  // with reduced motion.
  useEffect(() => {
    if (heading.get() === index) return;
    landing.current?.();
    heading.set(index);
    cancelAnimation(position);
    position.set(reduced ? index : withTiming(index, SETTLE));
  }, [index, heading, position, reduced]);

  // The first-visit hint (plan 011). It moves `position` only, so a drag that starts during it catches the card where
  // it is (the grant cancels the animation and rounds to the nearest picture) and the index never changes.
  const nudged = useRef(false);
  useEffect(() => {
    if (!nudge || nudged.current || reduced || count < 2 || !(cardWidth > 0)) return;
    nudged.current = true;
    const at = index;
    const timer = setTimeout(() => {
      if (heading.get() !== at) return;
      position.set(withSequence(
        withTiming(at + NUDGE / (cardWidth * DECK_THROW), { duration: 340, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.Never }),
        withSpring(at, { duration: 400, dampingRatio: 0.8, reduceMotion: ReduceMotion.Never }),
      ));
    }, NUDGE_DELAY);
    return () => clearTimeout(timer);
  }, [nudge, reduced, count, cardWidth, index, heading, position]);

  const live = useRef({ count, cardWidth, settleOn, index, onEdge });
  const draggedAt = useRef(0);
  // When the finger last moved: a release after a still hold is judged without the stale speed (see releaseSpeed).
  const movedAt = useRef(0);
  useEffect(() => { live.current = { count, cardWidth, settleOn, index, onEdge }; });
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => live.current.count > 1 && axisLock(g.dx, g.dy) === "x",
    onPanResponderGrant: () => {
      landing.current?.();
      cancelAnimation(position);
      // The finger catches a settle where it is: the drag continues from the nearest picture.
      const at = Math.round(position.get());
      anchor.set(at);
      heading.set(at);
    },
    onPanResponderMove: (_, g) => {
      const { count: n, cardWidth: w } = live.current;
      if (!(w > 0)) return;
      const at = anchor.get();
      position.set(at + deckDrag(g.dx, w, at, n) / (w * DECK_THROW));
      movedAt.current = Date.now();
    },
    onPanResponderRelease: (_, g) => {
      draggedAt.current = Date.now();
      const { count: n, cardWidth: w, settleOn: settle, onEdge: edge } = live.current;
      const at = anchor.get();
      const speed = releaseSpeed(g.vx, Date.now() - movedAt.current);
      const action = deckRelease(g.dx, speed, w, at, n);
      // What the throw meant away from the ends: a turn asked past the first or the last picture is the edge.
      const meant = n > 1 ? deckRelease(g.dx, speed, w, 1, 3) : "stay";
      if ((meant === "next" && at === n - 1) || (meant === "previous" && at === 0)) edge?.();
      settle(action === "next" ? at + 1 : action === "previous" ? at - 1 : at);
    },
    onPanResponderTerminate: () => { draggedAt.current = Date.now(); live.current.settleOn(anchor.get()); },
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }));

  if (count <= 0) return null;
  // The cards drawn: the one before (to come back), the front and two behind it.
  const from = Math.max(0, index - 1), to = Math.min(count - 1, index + 2);
  const cards: number[] = [];
  for (let at = from; at <= to; at++) cards.push(at);
  const act = (event: AccessibilityActionEvent) => {
    const name = event.nativeEvent.actionName;
    if (name === "increment") settleOn(deckStep(index, 1, count), reduced);
    else if (name === "decrement") settleOn(deckStep(index, -1, count), reduced);
    else if (name === "activate") onOpen(index);
  };
  return (
    // On the web the browser keeps the vertical scroll and leaves the horizontal throw to the deck (webTouch).
    <View testID={testID} style={[{ height }, swipeSurface]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...drag.panHandlers}
      accessible accessibilityRole="adjustable" accessibilityLabel={labelOf(index)} accessibilityHint={hint}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }, { name: "activate" }]} onAccessibilityAction={act}>
      {cardWidth > 0 && cards.map((at) => (
        <DeckCard key={at} at={at} count={count} position={position} reduced={reduced} width={cardWidth} height={height - below} side={side}
          surface={theme.surfaceAlt} radius={theme.radius.xl ?? theme.radius.lg} edge={theme.line}
          onPress={at === index ? () => { if (Date.now() - draggedAt.current > 250) onOpen(at); } : undefined}>
          {renderItem(at, at === index)}
        </DeckCard>
      ))}
      {/* Above every card (each carries its own zIndex for the stack order). */}
      {overlay && <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { left: side, right: side, bottom: below, zIndex: count + 10, elevation: 6 }]}>{typeof overlay === "function" ? overlay(position) : overlay}</View>}
    </View>
  );
}

/** One card. `d` (its index minus the deck's position): 0 in front, 1 and 2 behind, between -1 and 0 on its way out to
 *  the right (thrown, or coming back). */
const DeckCard = memo(function DeckCard({ at, count, position, reduced, width, height, side, surface, radius, edge, onPress, children }: {
  at: number; count: number; position: SharedValue<number>; reduced: boolean; width: number; height: number;
  side: number; surface: string; radius: number; edge: string; onPress?: () => void; children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const d = at - position.get();
    if (d < 0) {
      // Leaving to the right one to one with the finger (the drag is scaled by DECK_THROW in the position), leaning
      // as it goes.
      const out = Math.min(1, -d);
      const pose = deckPose(0, Math.min(1, out * DECK_THROW), reduced);
      return { opacity: 1, zIndex: count + 2, transform: [{ translateX: out * width * DECK_THROW }, { translateY: 0 }, { rotate: `${pose.rotate}deg` }, { scale: 1 }] };
    }
    // In the deck: `depth` places in, risen by how far the card in front of it has gone.
    const depth = Math.ceil(Math.min(2.6, d) - 1e-6);
    const pose = deckPose(depth, depth - d, reduced);
    return { opacity: pose.fade, zIndex: count - at, transform: [{ translateX: 0 }, { translateY: pose.lift }, { rotate: "0deg" }, { scale: pose.scale }] };
  });
  return (
    <Animated.View pointerEvents={onPress ? "auto" : "none"} style={[styles.card, cardShadow, { width, height, left: side, backgroundColor: surface, borderRadius: radius, borderColor: edge }, style]}>
      <Pressable disabled={!onPress} onPress={onPress} accessible={false} style={({ pressed }) => [styles.fill, pressed && styles.pressed]}>
        <View style={[styles.fill, { borderRadius: radius, overflow: "hidden" }]}>{children}</View>
      </Pressable>
    </Animated.View>
  );
});

/** The deck's dots: the kit's PageDots (the front picture's dot stretches into a bar and follows the drag when given the
 *  deck's position; first dot on the right; each dot a target of its own; a window and «3 من 12» past seven pictures). */
export function DeckDots({ count, index, onPick, color, idle, labelOf, position }: {
  count: number; index: number; onPick: (index: number) => void; color: string; idle: string; labelOf: (index: number) => string; position?: SharedValue<number>;
}) {
  return <PageDots count={count} index={index} position={position} onPick={onPick} color={color} idle={idle} labelOf={labelOf} testID="deck-dots" />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.92 },
  card: { position: "absolute", top: 0, borderWidth: StyleSheet.hairlineWidth },
});
