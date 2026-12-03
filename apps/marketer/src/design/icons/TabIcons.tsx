// The bottom tab bar in «متحرّك وتفاعلي» (owner's brief §10). A tab is chosen hundreds of times a day, so choosing one
// moves parts only, once, in about 300 ms, and only that tab (tabReducer, products.ts): the bar never replays, tapping
// the tab she is on plays nothing (the screen keeps its place), and the launch plays the current tab only.
//   Home      chosen → the roof draws from its apex, then the house body settles.
//   Products  chosen → the basket's handles tip and settle, the body answers.
//   My orders chosen → the clip lifts and the lines are written in turn, each from the reading start (right).
//   Account   chosen → the person forms: the head, then the shoulders from the centre outward.
//   (While a part draws on, its whole shape shows faintly beneath it, so the tab she chose never goes blank.)
//   Active (any)     → a calm highlight: a deeper tint and the tab's gold detail (door, leaf, clip, head) fade in.
//   New order press  → the button gives and rebounds a little while its plus turns a quarter; the route opens at once.
// Reduced motion: the active state shows by colour, weight and label only; nothing moves.
import React, { useEffect, useReducer, useRef, useState } from "react";
import { Circle, Path, Rect } from "react-native-svg";
import Animated, { ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { bags, familyStroke, tintOpacity, weightOpacity } from "./glyphs";
import { clipboard, house, orderPlus, person } from "./glyphs-products";
import { initialTabs, tabReducer, productTiming } from "./products";
import { IconFrame, Part, ease, halt, later, sequence } from "./parts";
import { useEntrance, useIconMotion, useVisit } from "./runtime";
import { useChange } from "./ProductIcons";

const APath = Animated.createAnimatedComponent(Path);
/** Each tab's motion starts this long after the bar's marker reaches it (`wait`, BottomNav's markerArrival). Until it
 *  starts, the icon keeps its whole drawing (a part is undrawn only as its own motion begins, on the marker). */
const W = productTiming.selectDelay;
/** A part's start pose, taken at once when its motion begins. */
const jump = (to: number) => withTiming(to, { duration: 0, reduceMotion: ReduceMotion.System });
const ARect = Animated.createAnimatedComponent(Rect);
const ACircle = Animated.createAnimatedComponent(Circle);
/** How strongly a part's whole shape shows beneath it while it draws on (and each draw starts part-way, below), so
 *  the tab she chose keeps most of its ink in every frame. */
const traceOpacity = 0.55;

/** The faint whole shape under a part that draws on (`drawn` < 1): the icon stays readable while it forms; at rest
 *  (`drawn` = 1) it is not drawn, so the resting icon is unchanged. */
function Trace({ d, drawn, color, width }: { d: string; drawn: SharedValue<number>; color: string; width: number }) {
  const props = useAnimatedProps(() => ({ opacity: drawn.get() < 1 ? traceOpacity : 0 }));
  return <APath d={d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" opacity={0} animatedProps={props} />;
}

export type TabName = "home" | "products" | "orders" | "account";

/** The bar's selection motion: which tab plays, and when. The launch (a real visit) plays the current tab once. */
export function useTabMotion(selected: TabName | null) {
  const [state, dispatch] = useReducer(tabReducer, selected, initialTabs);
  useEffect(() => { dispatch({ type: "select", tab: selected }); }, [selected]);
  const visit = useVisit("tabs", true);
  useEntrance(visit ? `tabs:${visit}` : undefined, "tab", () => dispatch({ type: "enter" }));
  return state;
}

type GlyphProps = { size?: number; color: string; strokeWidth?: number; active: boolean; play: number; fresh?: boolean; wait?: number; testID?: string };

export function TabGlyph({ name, ...props }: GlyphProps & { name: TabName }) {
  if (name === "home") return <HomeGlyph {...props} />;
  if (name === "products") return <BasketGlyph {...props} />;
  if (name === "orders") return <OrdersGlyph {...props} />;
  return <AccountGlyph {...props} />;
}

/** The calm highlight of the active tab: 0 → 1 over 220 ms once the marker has reached it (still under reduced motion). */
function useHighlight(active: boolean, reduced: boolean, wait = 0) {
  const on = useSharedValue(active ? 1 : 0);
  const arrival = useRef(wait);
  useEffect(() => { arrival.current = wait; });
  useEffect(() => { on.set(reduced ? (active ? 1 : 0) : active ? later(arrival.current + productTiming.highlightDelay, ease(1, 220)) : ease(0, 160)); }, [active, reduced, on]);
  useEffect(() => () => halt(on), [on]);
  return on;
}
/** Plays `motion` for each new play number (never on mount), and settles in the background. */
function usePlay(play: number, fresh: boolean | undefined, motion: () => void, settle: () => void, values: SharedValue<number>[]) {
  const { reduced, active } = useIconMotion();
  const latestSettle = useRef(settle);
  useEffect(() => { latestSettle.current = settle; });
  useChange(play, () => { if (play && !reduced && active) { halt(...values); motion(); } });
  // The floating marker mounts its new tab's glyph because that tab was just chosen.
  const mountPlay = useRef(fresh && play > 0 && !reduced && active ? motion : null);
  useEffect(() => { mountPlay.current?.(); mountPlay.current = null; }, []);
  useEffect(() => { if (!active) latestSettle.current(); }, [active]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => halt(...values), []);
  return reduced;
}
/** First paint of a value the animated props own afterwards (never re-sent on a re-render). */
const useFirst = <T,>(value: T) => useState(value)[0];

function HomeGlyph({ size = 21, color, strokeWidth = familyStroke, active, play, fresh, wait = 0, testID }: GlyphProps) {
  const w = wait + W;
  const palette = usePalette();
  const unit = size / 24;
  const roof = useSharedValue(1), lift = useSharedValue(0);
  const reduced = usePlay(play, fresh, () => {
    roof.set(later(w, sequence(jump(0.3), ease(1, 200))));
    lift.set(later(w, sequence(ease(-1.1, 100), ease(0, 200))));
  }, () => { halt(roof, lift); roof.set(1); lift.set(0); }, [roof, lift]);
  const on = useHighlight(active, reduced, wait);
  const half = house.roofHalf;
  // One animated-props object per drawn element (Reanimated drives one view per object).
  const roofLeft = useAnimatedProps(() => ({ strokeDashoffset: (half + 1.5) * (1 - roof.get()) }));
  const roofRight = useAnimatedProps(() => ({ strokeDashoffset: (half + 1.5) * (1 - roof.get()) }));
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() * unit }, { scaleY: 1 - lift.get() * 0.025 }] }));
  const wallProps = useAnimatedProps(() => ({ fillOpacity: tintOpacity + (weightOpacity - tintOpacity) * on.get() }));
  const doorProps = useAnimatedProps(() => ({ fillOpacity: on.get() }));
  const lit = useFirst(active ? 1 : 0);
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin="50% 85%" style={body}>
        <APath d={house.walls} stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity + (weightOpacity - tintOpacity) * lit} animatedProps={wallProps} />
        <APath d={house.door} stroke={color} strokeWidth={strokeWidth * 0.8} strokeLinejoin="round" fill={palette.gold} fillOpacity={lit} animatedProps={doorProps} />
      </Part>
      <Part size={size}>
        {[house.roofLeft, house.roofRight].map((d) => <Trace key={`trace-${d}`} d={d} drawn={roof} color={color} width={strokeWidth} />)}
        {([[house.roofLeft, roofLeft], [house.roofRight, roofRight]] as const).map(([d, props]) => <APath key={d} d={d} stroke={color} strokeWidth={strokeWidth}
          strokeLinecap="round" strokeDasharray={`${half} ${half + 3}`} strokeDashoffset={0} animatedProps={props} />)}
      </Part>
    </IconFrame>
  );
}

function BasketGlyph({ size = 21, color, strokeWidth = familyStroke, active, play, fresh, wait = 0, testID }: GlyphProps) {
  const w = wait + W;
  const palette = usePalette();
  const unit = size / 24;
  const b = bags.basket;
  const handle = useSharedValue(0), dip = useSharedValue(0);
  const reduced = usePlay(play, fresh, () => {
    handle.set(later(w, sequence(ease(-12, 110), ease(0, 190))));
    dip.set(later(w + 40, sequence(ease(0.8, 90), ease(0, 170))));
  }, () => { halt(handle, dip); handle.set(0); dip.set(0); }, [handle, dip]);
  const on = useHighlight(active, reduced, wait);
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${handle.get()}deg` }] }));
  const bodyStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dip.get() * unit }] }));
  const bodyProps = useAnimatedProps(() => ({ fillOpacity: tintOpacity + (weightOpacity - tintOpacity) * on.get() }));
  const leafProps = useAnimatedProps(() => ({ opacity: on.get() }));
  const lit = useFirst(active ? 1 : 0);
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin={b.origin} style={handleStyle}>
        <Path d={b.handle} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      </Part>
      <Part size={size} style={bodyStyle}>
        <APath d={b.body} stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity + (weightOpacity - tintOpacity) * lit} animatedProps={bodyProps} />
        {b.details && <Path d={b.details} stroke={color} strokeWidth={strokeWidth - 0.3} strokeLinecap="round" />}
        <APath d={b.leaf} fill={palette.gold} stroke={color} strokeWidth={1} strokeLinejoin="round" opacity={lit} animatedProps={leafProps} />
      </Part>
    </IconFrame>
  );
}

function OrdersGlyph({ size = 21, color, strokeWidth = familyStroke, active, play, fresh, wait = 0, testID }: GlyphProps) {
  const w = wait + W;
  const palette = usePalette();
  const clip = useSharedValue(0);
  const l0 = useSharedValue(1), l1 = useSharedValue(1), l2 = useSharedValue(1);
  const lines = [l0, l1, l2];
  const reduced = usePlay(play, fresh, () => {
    clip.set(later(w, sequence(ease(0.7, 70), ease(0, 130))));
    lines.forEach((l, i) => l.set(later(w, sequence(jump(0.15), later(40 + i * 50, ease(1, 150))))));
  }, () => { halt(clip, ...lines); clip.set(0); lines.forEach((l) => l.set(1)); }, [clip, ...lines]);
  const on = useHighlight(active, reduced, wait);
  const clipY = clipboard.clip.y;
  const clipProps = useAnimatedProps(() => ({ y: clipY - clip.get(), fillOpacity: on.get() }));
  const boardProps = useAnimatedProps(() => ({ fillOpacity: tintOpacity + (weightOpacity - tintOpacity) * on.get() }));
  const line = strokeWidth * 0.85;
  const lit = useFirst(active ? 1 : 0);
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        <ARect {...clipboard.board} stroke={color} strokeWidth={strokeWidth} fill={color} fillOpacity={tintOpacity + (weightOpacity - tintOpacity) * lit} animatedProps={boardProps} />
        {lines.map((l, i) => <ClipLine key={i} index={i} written={l} color={color} width={line} />)}
        <ARect {...clipboard.clip} stroke={color} strokeWidth={line} fill={palette.gold} fillOpacity={lit} animatedProps={clipProps} />
      </Part>
    </IconFrame>
  );
}

/** One line of the clipboard, written from the reading start after its bullet. */
function ClipLine({ index, written, color, width }: { index: number; written: SharedValue<number>; color: string; width: number }) {
  const length = clipboard.lineLengths[index];
  const props = useAnimatedProps(() => ({ strokeDashoffset: (length + 1.5) * (1 - written.get()), opacity: Math.min(1, written.get() * 8) }));
  return <>
    <Circle cx={clipboard.bulletX} cy={clipboard.bullets[index]} r={1} fill={color} />
    <Trace d={clipboard.lines[index]} drawn={written} color={color} width={width} />
    <APath d={clipboard.lines[index]} stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={`${length} ${length + 3}`}
      strokeDashoffset={0} animatedProps={props} />
  </>;
}

function AccountGlyph({ size = 21, color, strokeWidth = familyStroke, active, play, fresh, wait = 0, testID }: GlyphProps) {
  const w = wait + W;
  const palette = usePalette();
  const head = useSharedValue(1), shoulders = useSharedValue(1);
  const reduced = usePlay(play, fresh, () => {
    head.set(later(w, sequence(jump(0.35), ease(1, 200))));
    shoulders.set(later(w, sequence(jump(0.2), later(60, ease(1, 200)))));
  }, () => { halt(head, shoulders); head.set(1); shoulders.set(1); }, [head, shoulders]);
  const on = useHighlight(active, reduced, wait);
  const headLength = person.headLength, half = person.shoulderHalf;
  const headProps = useAnimatedProps(() => ({ strokeDashoffset: (headLength + 1.5) * (1 - head.get()) }));
  const leftShoulder = useAnimatedProps(() => ({ strokeDashoffset: (half + 1.5) * (1 - shoulders.get()), opacity: Math.min(1, shoulders.get() * 8) }));
  const rightShoulder = useAnimatedProps(() => ({ strokeDashoffset: (half + 1.5) * (1 - shoulders.get()), opacity: Math.min(1, shoulders.get() * 8) }));
  // The body's tint stays (half of it) while the shoulders form, then fills in with them.
  const bodyProps = useAnimatedProps(() => ({ fillOpacity: (tintOpacity + (weightOpacity - tintOpacity) * on.get()) * (0.5 + 0.5 * shoulders.get()) }));
  const faceProps = useAnimatedProps(() => ({ fillOpacity: 0.9 * on.get() }));
  const lit = useFirst(active ? 1 : 0);
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        <APath d={person.body} fill={color} fillOpacity={tintOpacity + (weightOpacity - tintOpacity) * lit} animatedProps={bodyProps} />
        {[person.shoulderLeft, person.shoulderRight].map((d) => <Trace key={`trace-${d}`} d={d} drawn={shoulders} color={color} width={strokeWidth} />)}
        {([[person.shoulderLeft, leftShoulder], [person.shoulderRight, rightShoulder]] as const).map(([d, props]) => <APath key={d} d={d} stroke={color}
          strokeWidth={strokeWidth} strokeLinecap="round" strokeDasharray={`${half} ${half + 3}`} strokeDashoffset={0} animatedProps={props} />)}
        <Circle {...person.headCircle} fill={color} fillOpacity={tintOpacity} />
        <ACircle {...person.headCircle} fill={palette.gold} fillOpacity={0.9 * lit} animatedProps={faceProps} />
        <Trace d={person.head} drawn={head} color={color} width={strokeWidth} />
        <APath d={person.head} stroke={color} strokeWidth={strokeWidth} strokeDasharray={`${headLength} ${headLength + 3}`} strokeDashoffset={0} animatedProps={headProps} />
      </Part>
    </IconFrame>
  );
}

/** The new-order button's plus: it turns a quarter each time the button is released (the same after the turn). */
export function OrderPlusGlyph({ size = 28, color, turn, strokeWidth = 2.35 }: { size?: number; color: string; turn: SharedValue<number>; strokeWidth?: number }) {
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <IconFrame size={size}>
      <Part size={size} style={style}><Path d={orderPlus} stroke={color} strokeWidth={strokeWidth * (24 / 28)} strokeLinecap="round" /></Part>
    </IconFrame>
  );
}
/** The press of the new-order button in the animated family: give, then a small rebound, the plus turning. */
export const orderPress = {
  down: (press: SharedValue<number>) => press.set(ease(1, productTiming.press)),
  up: (press: SharedValue<number>, rebound: SharedValue<number>, turn: SharedValue<number>) => {
    press.set(ease(0, productTiming.release));
    rebound.set(sequence(ease(1, 120), ease(0, 150)));
    turn.set(ease(Math.round(turn.get() / 90) * 90 + 90, 270));
  },
};
