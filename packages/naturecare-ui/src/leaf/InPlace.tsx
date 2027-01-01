// Something on the page gives its place to another: the next customer after a delivery, another part of his day, the other face of an order.
// The new one stands in its place from the first frame, and what is below it finds its own; the old one lies over it while it goes, quickly,
// and the new one comes up as it leaves, so the place is never empty and two texts are never read over each other.
import React, { useEffect, useMemo } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { settled } from "./spring";

const MS = 300, STILL = 140;
/** On the way from 0 to 1: how strong the old one still is, and the new one already. */
const GOES = { inputRange: [0, 0.28, 1], outputRange: [1, 0, 0] }, COMES = { inputRange: [0, 0.22, 0.76, 1], outputRange: [0, 0, 1, 1] };

type Layer<T> = { id: string; what: T };
type State<T> = { now: Layer<T>; old: Layer<T> | null; turn: number; at: Animated.Value };
export type Crossed<T> = { now: Layer<T>; comes: Animated.AnimatedInterpolation<number> | null; old: Layer<T> | null; goes: Animated.AnimatedInterpolation<number> };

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
  const still = useReduceMotion(), ms = still ? STILL : MS, on = !!old, goes = useMemo(() => at.interpolate(GOES), [at]), comes = useMemo(() => at.interpolate(still ? { inputRange: [0, 1], outputRange: [0.3, 1] } : COMES), [at, still]);
  useEffect(() => {
    if (!on) return;
    return landRun(Animated.timing(at, { toValue: 1, duration: ms, easing: (t) => t, useNativeDriver: native, isInteraction: false }), () => { at.setValue(1); gone(turn); }, ms);
  }, [on, turn, at, ms, gone]);
  // Without motion nothing lies over anything: the new one is there, and comes up in its place.
  return <>{draw({ now, old: still ? null : old, goes, comes: on ? comes : null })}</>;
}

export function InPlace({ id, children, rise = 10, atFoot, style, testID }: { /** What stands here; the same one only redraws. */ id: string; children: React.ReactNode; rise?: number; /** It is held at its lower end. */ atFoot?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const reduced = useReduceMotion();
  return (
    <Crossing id={id} what={children}>{({ now, comes, old, goes }) => (
      <View testID={testID} style={style}>
        {[now, ...(old ? [old] : [])].sort((a, b) => (a.id < b.id ? -1 : 1)).map((layer) => layer === now
          ? <Animated.View key={layer.id} style={comes && { opacity: comes, transform: reduced ? undefined : [{ translateY: comes.interpolate({ inputRange: [0, 1], outputRange: [rise, 0], easing: settled }) }] }}>{layer.what}</Animated.View>
          : <Animated.View key={layer.id} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ position: "absolute", left: 0, right: 0, zIndex: 1, opacity: goes }, atFoot ? { bottom: 0 } : { top: 0 }]}>{layer.what}</Animated.View>)}
      </View>
    )}</Crossing>
  );
}
