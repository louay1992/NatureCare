// An offer that waits for an answer while the app is open: the phone rings, and its card stands in the app near the thumb (or at the top,
// where a sheet has the bottom). It is always NatureCare's green and gold, whatever the theme, so the captain knows it among the other cards.
//
// The card keeps one body for its whole life: only its words, its line of time and its buttons change. Pushed outward it becomes a small leaf
// that goes on counting, and a touch brings it back. It is never thrown away without an answer.
//
// Motion: it comes from its edge in 320 ms and leaves in 200; new words fade in (180) and the card moves its edge to them (200). It follows the
// finger outward and gives a little inward; let go, it springs home or folds, with the finger's own speed. The line of time runs without a step.
// Reduced motion: fades only, and the line steps with the seconds.
// Needs react-native-gesture-handler and react-native-reanimated; imported from its own path, like SwipeConfirm.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated as Core, Pressable, View, useWindowDimensions, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Path } from "react-native-svg";
import { EASE_IN_OUT, EASE_OUT } from "./curves";
import type { HapticHandler } from "./haptics";
import { T, rtlRow, useType } from "./internal";
import { Landing } from "./Landing";
import { landTiming } from "./landTiming";
import { evenShare } from "./leaf/frame";
import { duration, native, pressTo } from "./motion";
import { RingLeaf } from "./RingLeaf";
import { useReduceMotion } from "./theme";

const look = { ground: "#0D4A27", edge: "rgba(239,198,108,0.9)", gold: "#FFE3A1", ivory: "#FFFEF7", ink: "#0A3F1F", quiet: "rgba(255,255,255,0.17)",
  calm: "#EFC66C", soon: "#FFA04A", late: "#FF7F6B" } as const;
const frame = LinearTransition.duration(duration.exit).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.Never);

export type RingCardAction = { id: string; label: string; main?: boolean; onPress: () => void };
export type RingCardOffer = {
  /** Which offer it is: another one brings its own buttons. */
  id: string;
  /** Its words change with this: the new ones fade in. */
  step: string;
  title: string; text: string;
  /** Beside the time while there is any: when it ends and how long all of it is, both on `performance.now()`. */
  time?: { end: number; span: number };
  /** In the place of the buttons while an answer is on its way. */
  sending?: string;
  actions: RingCardAction[];
};
export type RingCardProps = {
  /** Null: nothing waits. The card then leaves with the words it had. */
  offer: RingCardOffer | null;
  /** The app's mark and its name, as the phone's own card shows them. */
  mark: ReactNode; name: string;
  edge: "top" | "bottom";
  /** From that edge of the screen. */
  inset: number;
  small: boolean;
  /** Null where it may not become small: a question stands, or an answer is on its way. */
  onSmall: (() => void) | null;
  onGrow: () => void;
  /** A touch on its words. */
  onOpen?: () => void;
  /** An ended offer pushed away. */
  onAway?: () => void;
  labels: { small: string; pill: string; grow: string; open: string; away: string; left: (ms: number) => string };
  clock: (ms: number) => string;
  tone: (ms: number) => "calm" | "soon" | "late";
  onHaptic?: HapticHandler;
};

/** Whether a push of `out` px outward, let go at `speed` px a second, folds the card. */
export function ringFolds(out: number, speed: number) {
  "worklet";
  return out > 46 || (out > 12 && speed > 300);
}
const bandOf = (over: number) => {
  "worklet";
  return Math.sign(over) * (1 - 1 / ((Math.abs(over) * 0.55) / 90 + 1)) * 90;
};

export function RingCard(props: RingCardProps) {
  const { offer, small, edge } = props;
  // What leaves keeps its words until it is gone.
  const [last, setLast] = useState(offer);
  if (offer && offer !== last) setLast(offer);
  if (!last) return null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 95, elevation: 95 }}>
      <Layer key={"card" + edge} show={!!offer && !small} from={edge === "bottom" ? 260 : -260} style={{ [edge]: props.inset, left: 10, right: 10 }}>
        <Card {...props} offer={last} />
      </Layer>
      <Layer key={"pill" + edge} show={!!offer && small} from={edge === "bottom" ? 60 : -60} style={{ [edge]: props.inset, left: 0, right: 0 }}>
        <Pill {...props} offer={last} />
      </Layer>
    </View>
  );
}

/** Comes from `from` px away and leaves the same way. Turned round half way, it goes on from where it is. */
function Layer({ show, from, style, children }: { show: boolean; from: number; style: ViewStyle; children: ReactNode }) {
  const reduced = useReduceMotion();
  const [there, setThere] = useState(show);
  if (show && !there) setThere(true);
  const p = useSharedValue(0);
  useEffect(() => {
    if (!there) return;
    const ms = reduced ? (show ? duration.feedback : duration.press) : show ? duration.screen : duration.exit;
    return landTiming(p, show ? 1 : 0, { duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }, () => { if (!show) setThere(false); });
  }, [show, there, reduced, p]);
  const moving = useAnimatedStyle(() => ({
    opacity: reduced ? p.get() : Math.min(1, p.get() * 2.5),
    transform: [{ translateY: reduced ? 0 : (1 - p.get()) * from }],
  }), [reduced, from]);
  if (!there) return null;
  return <Animated.View pointerEvents={show ? "box-none" : "none"} accessibilityElementsHidden={!show} importantForAccessibility={show ? "auto" : "no-hide-descendants"}
    style={[{ position: "absolute" }, style, moving]}>{children}</Animated.View>;
}

/** The time that is left, drawn again as each second begins. */
function useLeft(end: number) {
  const [left, setLeft] = useState(() => end - performance.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = end - performance.now();
      setLeft(now);
      if (now > 0) timer = setTimeout(tick, (now % 1000 || 1000) + 8);
    };
    tick();
    return () => clearTimeout(timer);
  }, [end]);
  return Math.max(0, left);
}

function Card({ offer, mark, name, edge, small, onSmall, onOpen, onAway, labels, clock, tone, onHaptic }: RingCardProps & { offer: RingCardOffer }) {
  const { px } = useType();
  const window = useWindowDimensions();
  const reduced = useReduceMotion();
  const stacked = px(16) * Math.min(window.fontScale, 1.25) > 20 || window.width < 330;
  const y = useSharedValue(0);
  const way = edge === "bottom" ? 1 : -1;
  const fold = onSmall ?? (offer.time || offer.sending || offer.actions.length ? null : onAway ?? null);
  const folds = !!fold;
  const let_go = () => { onHaptic?.("selection"); fold?.(); };
  // An offer that has ended goes away with a touch too.
  const touched = onOpen ?? (!onSmall && fold ? let_go : undefined);
  // The end of a push is not a touch.
  const pushed = useSharedValue(0);
  const press = touched && (() => { if (!pushed.get()) touched(); });
  // Asked for again while it was still leaving under his finger: it comes back to its own place.
  useEffect(() => { if (!small) y.set(withTiming(0, { duration: duration.exit, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })); }, [small, y]);
  const pan = Gesture.Pan().activeOffsetY([-8, 8]).failOffsetX([-24, 24])
    .onStart(() => { cancelAnimation(y); pushed.set(1); })
    .onUpdate((e) => {
      const out = e.translationY * way;
      y.set(out > 0 && folds ? e.translationY : bandOf(e.translationY));
    })
    .onEnd((e) => {
      if (folds && ringFolds(e.translationY * way, e.velocityY * way)) { scheduleOnRN(let_go); return; }
      y.set(reduced ? withTiming(0, { duration: duration.feedback, easing: Easing.linear, reduceMotion: ReduceMotion.Never })
        : withSpring(0, { duration: 420, dampingRatio: 0.86, velocity: e.velocityY, reduceMotion: ReduceMotion.Never }));
    })
    .onFinalize(() => { pushed.set(withDelay(60, withTiming(0, { duration: 0, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never)); });
  const held = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ width: "100%", maxWidth: 460, alignSelf: "center" }, held]}>
        <Animated.View layout={reduced ? undefined : frame} testID="ring-card"
          style={{ backgroundColor: look.ground, borderRadius: 28, borderCurve: "continuous", borderWidth: 1.5, borderColor: look.edge, paddingVertical: 13, paddingHorizontal: 15, gap: 12,
            overflow: "hidden", boxShadow: "0 10px 44px rgba(0,22,9,0.62)" }}>
          <View style={[rtlRow, { gap: 9 }]}>
            {mark}
            <T size={13} color="rgba(255,255,255,0.86)" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{name}</T>
            {offer.time && <Clock end={offer.time.end} clock={clock} label={labels.left} />}
            {onSmall && (
              <Pressable testID="ring-small" accessibilityRole="button" accessibilityLabel={labels.small} onPress={let_go}
                style={({ pressed }) => ({ width: 48, height: 48, marginVertical: -13, marginLeft: -13, marginRight: -4, borderRadius: 24, alignItems: "center", justifyContent: "center",
                  backgroundColor: pressed ? look.quiet : "transparent" })}>
                <Svg width={22} height={22} viewBox="0 0 24 24"><Path d={edge === "bottom" ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"} stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
              </Pressable>
            )}
          </View>
          <Pressable disabled={!press} onPress={press} accessibilityRole={press ? "button" : undefined} accessibilityHint={press ? (onOpen ? labels.open : labels.away) : undefined} testID="ring-words"
            style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}>
            <Landing key={offer.step} gentle accessibilityRole="alert" accessibilityLiveRegion="assertive">
              <T size={20} bold color="#fff" style={{ lineHeight: Math.round(px(20) * 1.45) }}>{offer.title}</T>
              {!!offer.text && <T size={15} color="rgba(255,255,255,0.94)" style={{ fontVariant: ["tabular-nums"] }}>{offer.text}</T>}
            </Landing>
          </Pressable>
          {offer.time && <Line {...offer.time} tone={tone} />}
          {offer.sending ? <Sending text={offer.sending} /> : offer.actions.length ? (
            <Landing key={offer.id + offer.actions.map((a) => a.id).join()} gentle style={{ flexDirection: stacked ? "column" : "row-reverse", gap: 8 }}>
              {offer.actions.map((a) => <Choice key={a.id} {...a} stacked={stacked} />)}
            </Landing>
          ) : null}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

/** A button that has just come under a finger was not what it reached for: a touch that began within this time of its coming is not taken. */
const SETTLES = 600;
function Choice({ id, label, main, onPress, stacked }: RingCardAction & { stacked: boolean }) {
  const reduced = useReduceMotion();
  const [came] = useState(() => performance.now());
  // A screen reader presses without a finger that goes down first.
  const down = useRef<number | null>(null);
  const press = () => { const at = down.current ?? performance.now(); down.current = null; if (at - came >= SETTLES) onPress(); };
  const [dip] = useState(() => new Core.Value(1));
  return (
    <Core.View style={[{ transform: [{ scale: dip }] }, !stacked && evenShare(main ? 1.25 : 1)]}>
      <Pressable accessibilityRole="button" testID={"ring-" + id} onPress={press} onPressIn={() => { down.current = performance.now(); pressTo(dip, 0.97, duration.press, reduced); }} onPressOut={() => pressTo(dip, 1, duration.feedback, reduced)}
        style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: 10, borderRadius: 26, borderCurve: "continuous", alignItems: "center", justifyContent: "center",
          backgroundColor: main ? look.ivory : look.quiet, opacity: pressed && reduced ? 0.8 : 1 })}>
        <T size={16} bold center color={main ? look.ink : "#fff"}>{label}</T>
      </Pressable>
    </Core.View>
  );
}

function Clock({ end, clock, label, size = 15 }: { end: number; clock: (ms: number) => string; label?: (ms: number) => string; size?: number }) {
  const left = useLeft(end);
  return <T size={size} bold color={look.gold} accessibilityLabel={label?.(left)} testID="ring-time" style={{ fontVariant: ["tabular-nums"], textAlign: "center" }}>{clock(left)}</T>;
}

/** What is left of the time, from the right. */
function Line({ end, span, tone }: { end: number; span: number; tone: RingCardProps["tone"] }) {
  const reduced = useReduceMotion();
  const left = useLeft(end);
  const part = useSharedValue(1);
  const step = reduced ? left : 0;
  useEffect(() => {
    const now = Math.max(0, end - performance.now());
    cancelAnimation(part);
    part.set(Math.min(1, now / Math.max(1, span)));
    if (!step && now) part.set(withTiming(0, { duration: now, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    return () => cancelAnimation(part);
  }, [end, span, step, part]);
  const run = useAnimatedStyle(() => ({ transform: [{ scaleX: part.get() }] }));
  return (
    <View importantForAccessibility="no" style={{ height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)", overflow: "hidden" }}>
      <Animated.View style={[{ height: 4, borderRadius: 2, backgroundColor: look[tone(left)], transformOrigin: "right" }, run]} />
    </View>
  );
}

/** His answer is on its way: its words where the buttons stood, and three dots that breathe. */
function Sending({ text }: { text: string }) {
  const reduced = useReduceMotion();
  const [t] = useState(() => new Core.Value(0));
  useEffect(() => {
    if (reduced) return;
    const run = Core.loop(Core.timing(t, { toValue: 1, duration: 1100, useNativeDriver: native }));
    run.start();
    return () => run.stop();
  }, [reduced, t]);
  return (
    <Landing gentle accessibilityLiveRegion="polite" style={[rtlRow, { minHeight: 52, justifyContent: "center", gap: 6 }]}>
      <T size={16} bold color="#fff">{text}</T>
      {[0, 1, 2].map((i) => <Core.View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: look.gold,
        opacity: reduced ? 1 : t.interpolate({ inputRange: [0, 0.15 + i * 0.15, 0.4 + i * 0.15, 1], outputRange: [0.3, 1, 0.3, 0.3] }) }} />)}
    </Landing>
  );
}

function Pill({ offer, labels, clock, onGrow, onHaptic }: RingCardProps & { offer: RingCardOffer }) {
  const reduced = useReduceMotion();
  const dip = useRef(new Core.Value(1)).current;
  return (
    <Core.View style={{ alignSelf: "center", transform: [{ scale: dip }] }}>
      <Pressable testID="ring-pill" accessibilityRole="button" accessibilityLabel={labels.pill} hitSlop={6}
        onPress={() => { onHaptic?.("selection"); onGrow(); }} onPressIn={() => pressTo(dip, 0.96, duration.press, reduced)} onPressOut={() => pressTo(dip, 1, duration.feedback, reduced)}
        style={[rtlRow, { gap: 9, minHeight: 50, paddingLeft: 20, paddingRight: 18, backgroundColor: look.ground, borderWidth: 1.5, borderColor: look.edge,
          borderTopLeftRadius: 25, borderTopRightRadius: 25, borderBottomRightRadius: 25, borderBottomLeftRadius: 9, boxShadow: "0 14px 30px rgba(0,30,12,0.4)" }]}>
        <RingLeaf height={26} still />
        <T size={15} bold color="#fff">{labels.grow}</T>
        {offer.time && <Clock end={offer.time.end} clock={clock} />}
      </Pressable>
    </Core.View>
  );
}
