// Something on the page gives its place to another: the next customer after a delivery, another part of his day, the other face of an order.
// The new one stands in its place from the first frame, and what is below it finds its own; the old one lies over it while it goes, quickly,
// and the new one comes up as it leaves, so the place is never empty and two texts are never read over each other.
import React, { createContext, useContext, useEffect, useMemo } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { own } from "./flow";
import { settled } from "./spring";

const MS = 300, STILL = 140;
/** On the way from 0 to 1: how strong the old one still is, and the new one already. */
const GOES = { inputRange: [0, 0.28, 1], outputRange: [1, 0, 0] }, COMES = { inputRange: [0, 0.22, 0.76, 1], outputRange: [0, 0, 1, 1] };
/** A button that gives its place to another: the ground of the old one stays until that of the new one is whole under it. Only the words change. */
const LEAVES = { inputRange: [0, 0.3, 0.6, 1], outputRange: [1, 1, 0, 0] }, ARRIVES = { inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] };
type Strength = Animated.AnimatedInterpolation<number> | number;
const Words = createContext<Strength | null>(null);
/** How strong the words of a button are while it takes another one's place; null where no button ever does. */
export const useWords = () => useContext(Words);

type Layer<T> = { id: string; what: T };
type State<T> = { now: Layer<T>; old: Layer<T> | null; turn: number; at: Animated.Value };
export type Crossed<T> = { now: Layer<T>; comes: Animated.AnimatedInterpolation<number> | null; old: Layer<T> | null; goes: Animated.AnimatedInterpolation<number>; /** The grounds of two buttons. */ leaves: Animated.AnimatedInterpolation<number>; arrives: Animated.AnimatedInterpolation<number> };

/** Keeps what stood here, as it was drawn last, for the moment in which it leaves. */
export class Crossing<T> extends React.Component<{ id: string; what: T; children: (crossed: Crossed<T>) => React.ReactNode }, State<T>> {
  state: State<T> = { now: { id: this.props.id, what: this.props.what }, old: null, turn: 0, at: new Animated.Value(1) };
  static getDerivedStateFromProps<T>({ id, what }: { id: string; what: T }, state: State<T>): Partial<State<T>> {
    return id === state.now.id ? { now: { id, what } } : { now: { id, what }, old: state.now, turn: state.turn + 1, at: new Animated.Value(0) };
  }
  gone = (turn: number) => this.setState((was) => (was.turn === turn && was.old ? { old: null } : null));
  render() { return <Cross {...this.state} gone={this.gone} draw={this.props.children as never} />; }
}
function Cross({ now, old, turn, at, gone, draw }: State<unknown> & { gone: (turn: number) => void; draw: (crossed: Crossed<unknown>) => React.ReactNode }) {
  const still = useReduceMotion(), ms = still ? STILL : MS, on = !!old, goes = useMemo(() => at.interpolate(GOES), [at]), leaves = useMemo(() => at.interpolate(LEAVES), [at]), arrives = useMemo(() => at.interpolate(ARRIVES), [at]), comes = useMemo(() => at.interpolate(still ? { inputRange: [0, 1], outputRange: [0.3, 1] } : COMES), [at, still]);
  useEffect(() => {
    if (!on) return;
    return landRun(Animated.timing(at, { toValue: 1, duration: ms, easing: (t) => t, useNativeDriver: native, isInteraction: false }), () => { at.setValue(1); gone(turn); }, ms);
  }, [on, turn, at, ms, gone]);
  // Without motion nothing lies over anything: the new one is there, and comes up in its place.
  return <>{draw({ now, old: still ? null : old, goes, leaves, arrives, comes: on ? comes : null })}</>;
}

export function InPlace({ id, children, rise = 10, atFoot, button, style, testID }: { /** What stands here; the same one only redraws. */ id: string; children: React.ReactNode; rise?: number; /** It is held at its lower end. */ atFoot?: boolean; /** It is one button: where another button follows it, the body stays and the words change. */ button?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const reduced = useReduceMotion(), around = useWords() ?? 1, what = useMemo(() => ({ node: children, button: !!button }), [children, button]);
  return (
    <Crossing id={id} what={what}>{({ now, comes, old, goes, leaves, arrives }) => { const one = now.what.button && (reduced || !!old?.what.button); return (
      <View testID={testID} style={style} {...(old ? own : null)}>
        {[now, ...(old ? [old] : [])].sort((a, b) => (a.id < b.id ? -1 : 1)).map((layer) => layer === now
          ? <Animated.View key={layer.id} style={comes && one ? !reduced && { opacity: arrives } : comes && { opacity: comes, transform: reduced ? undefined : [{ translateY: comes.interpolate({ inputRange: [0, 1], outputRange: [rise, 0], easing: settled }) }] }}><Words.Provider value={one && comes ? comes : around}>{layer.what.node}</Words.Provider></Animated.View>
          : <Animated.View key={layer.id} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ position: "absolute", left: 0, right: 0, zIndex: 1, opacity: one ? leaves : goes }, atFoot ? { bottom: 0 } : { top: 0 }]}><Words.Provider value={one ? goes : around}>{layer.what.node}</Words.Provider></Animated.View>)}
      </View>
    ); }}</Crossing>
  );
}
