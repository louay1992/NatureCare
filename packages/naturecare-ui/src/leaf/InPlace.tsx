// Something on the page gives its place to another: the next customer after a delivery, another part of his day, the other face of an order.
// The new one stands in its place from the first frame, and what is below it finds its own; the old one lies over it while it goes, quickly,
// and the new one comes up as it leaves, so the place is never empty and two texts are never read over each other.
import React, { createContext, useContext, useEffect, useMemo } from "react";
import { Animated, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { own } from "./flow";
import { settled } from "./spring";

const MS = 300, STILL = 140, ASIDE = 380;
/** On the way from 0 to 1: how strong the old one still is, and the new one already. */
const GOES = { inputRange: [0, 0.28, 1], outputRange: [1, 0, 0] }, COMES = { inputRange: [0, 0.22, 0.76, 1], outputRange: [0, 0, 1, 1] };
/** A button that gives its place to another: the ground of the old one stays until that of the new one is whole under it. Only the words change. */
const LEAVES = { inputRange: [0, 0.3, 0.6, 1], outputRange: [1, 1, 0, 0] }, ARRIVES = { inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] };
type Strength = Animated.AnimatedInterpolation<number> | number;
const Words = createContext<Strength | null>(null);
/** How strong the words of a button are while it takes another one's place; null where no button ever does. */
export const useWords = () => useContext(Words);

type Layer<T> = { id: string; what: T };
/** Parts that lie beside each other, counted from the right: the next one comes in from its side (1: the right), from where the one before it
 *  stood in that moment, in widths of the page. */
type Way = { from: 1 | -1; start: number; began: number };
type State<T> = { now: Layer<T>; old: Layer<T> | null; turn: number; at: Animated.Value; side?: number; way: Way | null; began: number; /** How strong the one that leaves was when it began to. */ full: number };
export type Crossed<T> = { now: Layer<T>; comes: Animated.AnimatedInterpolation<number> | null; old: Layer<T> | null; goes: Animated.AnimatedInterpolation<number>; /** The grounds of two buttons. */ leaves: Animated.AnimatedInterpolation<number>; arrives: Animated.AnimatedInterpolation<number>; way: Way | null; at: Animated.Value };

/** Keeps what stood here, as it was drawn last, for the moment in which it leaves. */
export class Crossing<T> extends React.Component<{ id: string; what: T; side?: number; children: (crossed: Crossed<T>) => React.ReactNode }, State<T>> {
  state: State<T> = { now: { id: this.props.id, what: this.props.what }, old: null, turn: 0, at: new Animated.Value(1), side: this.props.side, way: null, began: 0, full: 1 };
  static getDerivedStateFromProps<T>({ id, what, side }: { id: string; what: T; side?: number }, state: State<T>): Partial<State<T>> {
    if (id === state.now.id) return { now: { id, what }, side };
    const { way, old, side: was } = state, now = Date.now(), gone = old && !way ? (now - state.began) / MS : 1, beside = side !== undefined && was !== undefined && side !== was;
    // Another one before this one has come up: it was hardly seen, and takes no turn of its own.
    if (!beside && gone < 0.3) return { now: { id, what }, side };
    const left = way && old ? way.from * (1 - settled(Math.min(1, (now - way.began) / ASIDE))) : 0;
    return { now: { id, what }, old: state.now, turn: state.turn + 1, at: new Animated.Value(0), side, began: now, full: Math.min(1, (gone - 0.22) / 0.54), way: beside ? { from: side < was ? 1 : -1, start: left, began: now } : null };
  }
  gone = (turn: number) => this.setState((was) => (was.turn === turn && was.old ? { old: null } : null));
  render() { return <Cross {...this.state} gone={this.gone} draw={this.props.children as never} />; }
}
function Cross({ now, old, turn, at, way, full, gone, draw }: State<unknown> & { gone: (turn: number) => void; draw: (crossed: Crossed<unknown>) => React.ReactNode }) {
  const still = useReduceMotion(), ms = still ? STILL : way ? ASIDE : MS, on = !!old, goes = useMemo(() => at.interpolate({ ...GOES, outputRange: [full, 0, 0] }), [at, full]), leaves = useMemo(() => at.interpolate(LEAVES), [at]), arrives = useMemo(() => at.interpolate(ARRIVES), [at]), comes = useMemo(() => at.interpolate(still ? { inputRange: [0, 1], outputRange: [0.3, 1] } : COMES), [at, still]);
  useEffect(() => {
    if (!on) return;
    return landRun(Animated.timing(at, { toValue: 1, duration: ms, easing: (t) => t, useNativeDriver: native, isInteraction: false }), () => { at.setValue(1); gone(turn); }, ms);
  }, [on, turn, at, ms, gone]);
  // Without motion nothing lies over anything: the new one is there, and comes up in its place.
  return <>{draw({ now, old: still ? null : old, goes, leaves, arrives, comes: on ? comes : null, way: still ? null : way, at })}</>;
}

export function InPlace({ id, side, children, rise = 10, atFoot, button, style, testID }: { /** What stands here; the same one only redraws. */ id: string; /** It lies beside the others, and comes in from its side: which one, from the right. */ side?: number; children: React.ReactNode; rise?: number; /** It is held at its lower end. */ atFoot?: boolean; /** It is one button: where another button follows it, the body stays and the words change. */ button?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const reduced = useReduceMotion(), { width } = useWindowDimensions(), around = useWords() ?? 1, what = useMemo(() => ({ node: children, button: !!button }), [children, button]);
  return (
    <Crossing id={id} what={what} side={side}>{({ now, comes, old, goes, leaves, arrives, way, at }) => { const one = now.what.button && (reduced || !!old?.what.button), go = (from: number, to: number) => at.interpolate({ inputRange: [0, 1], outputRange: [from * width, to * width], easing: settled }); return (
      <View testID={testID} style={style} {...(old ? own : null)}>
        {[now, ...(old ? [old] : [])].sort((a, b) => (a.id < b.id ? -1 : 1)).map((layer) => layer === now
          ? <Animated.View key={layer.id} style={comes && way ? { transform: [{ translateX: go(way.start + way.from, 0) }] } : comes && one ? !reduced && { opacity: arrives } : comes && { opacity: comes, transform: reduced ? undefined : [{ translateY: comes.interpolate({ inputRange: [0, 1], outputRange: [rise, 0], easing: settled }) }] }}><Words.Provider value={one && comes ? comes : around}>{layer.what.node}</Words.Provider></Animated.View>
          : <Animated.View key={layer.id} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ position: "absolute", left: 0, right: 0, zIndex: 1 }, way ? { transform: [{ translateX: go(way.start, -way.from) }] } : { opacity: one ? leaves : goes }, atFoot ? { bottom: 0 } : { top: 0 }]}><Words.Provider value={one ? goes : around}>{layer.what.node}</Words.Provider></Animated.View>)}
      </View>
    ); }}</Crossing>
  );
}
