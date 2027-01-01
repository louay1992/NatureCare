// How one page gives its place to another (the leaf design). Between the places of the bottom bar the leaf stays where it is: the words cross
// over, and only the white papers move, as neighbours in the order the captain gave his bar. A page opened from another comes in from the
// left over it, and going back uncovers the one before it, which was waiting a little to the side. Pressing again on the way turns the same
// motion round from where the eye sees it. The page that leaves is kept for the length of the motion and no longer.
import React, { createContext, useContext, useLayoutEffect, useMemo } from "react";
import { Animated, AppState, StyleSheet, View, useWindowDimensions, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { useLeaf } from "./colors";
import { PageFrameProvider, type Frame } from "./frame";
import { settled } from "./spring";
import { moveOf, type Move } from "./turn";

/** What a page of the bar draws of the move between two places: the strength of its words on the leaf, and how far its paper is. */
export type PageMove = { words: Animated.AnimatedInterpolation<number>; paper: Animated.AnimatedInterpolation<number> };
const Moving = createContext<PageMove | null>(null);
export const usePageMove = () => useContext(Moving);

type Layer = { id: string; node: React.ReactNode; frame: Frame };
type Props = {
  id: string; children: React.ReactNode; frame: Frame;
  /** What the caller asked for; the places themselves decide the rest (turn.ts). */
  kind: "fade" | "forward" | "back";
  /** The places from the right, as they stand in the bar. */
  order: readonly string[];
  /** Two pages lie side by side: each one gives its place to the next where it stands, and nothing moves over the other. */ inPlace?: boolean;
  testID?: string;
};
/** The road from the one page to the other, from 0 to 1: where on it the motion began, and when. */
type Road = { at: Animated.Value; start: number; began: number };
type State = { now: Layer; leaving: Layer | null; move: Move; turn: number; road: Road; two: boolean };

const MS = 360, MELT = 150;
const road = (start: number): Road => ({ at: new Animated.Value(start), start, began: Date.now() });
const reached = ({ start, began }: Road, ms: number) => start + (1 - start) * settled((Date.now() - began) / ms);

class Layers extends React.Component<Props & { still: boolean }, State> {
  state: State = { now: { id: this.props.id, node: this.props.children, frame: this.props.frame }, leaving: null, move: "over", turn: 0, road: road(1), two: !!this.props.inPlace };
  static getDerivedStateFromProps(props: Props & { still: boolean }, state: State): Partial<State> {
    const now: Layer = { id: props.id, node: props.children, frame: props.frame }, two = !!props.inPlace;
    // The phone was turned or opened: every page stands where it belongs from now on, and none is on its way.
    if (two !== state.two) return { now, leaving: null, two };
    if (props.id === state.now.id) return props.still && state.leaving ? { now, leaving: null } : { now };
    if (props.still) return { now, leaving: null };
    // Turned round on the way: the same road back, from the place where the pages are now. The value is there from the first frame.
    const back = state.leaving?.id === props.id;
    return { now, leaving: state.now, turn: state.turn + 1, road: road(back ? Math.max(0, 1 - reached(state.road, props.inPlace ? MELT : MS)) : 0),
      move: moveOf(props.kind, { id: state.now.id, root: state.now.frame.root }, { id: props.id, root: props.frame.root }, props.order) };
  }
  gone = (turn: number) => this.setState((was) => (was.turn === turn && was.leaving ? { leaving: null } : null));
  render() {
    return <Turn {...this.state} gone={this.gone} testID={this.props.testID} inPlace={!!this.props.inPlace} />;
  }
}

function Turn({ now, leaving, move, turn, road: { at }, gone, testID, inPlace }: Omit<State, "two"> & { gone: (turn: number) => void; testID?: string; inPlace: boolean }) {
  const { width } = useWindowDimensions(), c = useLeaf(), moving = !!leaving, ms = inPlace ? MELT : MS;
  useLayoutEffect(() => {
    if (!moving) return;
    const land = () => gone(turn);
    const stop = landRun(Animated.timing(at, { toValue: 1, duration: ms, easing: settled, useNativeDriver: native, isInteraction: false }), land, ms);
    const app = AppState.addEventListener("change", land);
    return () => { app.remove(); stop(); };
  }, [moving, turn, at, gone, ms]);
  const layers = (leaving ? [now, leaving] : [now]).sort((a, b) => (a.id < b.id ? -1 : 1));
  return (
    <View style={{ flex: 1, overflow: "hidden" }}>
      {layers.map((layer) => {
        const leaves = layer !== now;
        if (inPlace) return <Melting key={layer.id} layer={layer} leaves={leaves} at={at} testID={leaves ? undefined : testID} />;
        return <Sheet key={layer.id} layer={layer} leaves={leaves} move={moving ? move : null} at={at} width={width} shade={c.dark ? "#000000" : c.navy} testID={leaves ? undefined : testID} />;
      })}
    </View>
  );
}

/** One of two pages side by side: the one that leaves melts away over the new one. */
function Melting({ layer, leaves, at, testID }: { layer: Layer; leaves: boolean; at: Animated.Value; testID?: string }) {
  const away = useMemo(() => at.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), [at]);
  return (
    <Animated.View testID={testID} pointerEvents={leaves ? "none" : "auto"} aria-hidden={leaves || undefined} importantForAccessibility={leaves ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={leaves} style={[StyleSheet.absoluteFill, { zIndex: leaves ? 2 : 1, opacity: leaves ? away : 1 }]}>
      <PageFrameProvider value={layer.frame}>{layer.node}</PageFrameProvider>
    </Animated.View>
  );
}

/** How far the page underneath stands aside while the other one lies over it. */
const ASIDE = 0.24;

function Sheet({ layer, leaves, move, at, width, shade, testID }: { layer: Layer; leaves: boolean; move: Move | null; at: Animated.Value; width: number; shade: string; testID?: string }) {
  const beside = move === "left" || move === "right";
  const part = useMemo<PageMove | null>(() => {
    if (!beside) return null;
    // The next place stands to the left in a bar that runs from the right: its paper comes from there.
    const from = move === "left" ? -width : width;
    return leaves
      ? { words: at.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 0, 0] }), paper: at.interpolate({ inputRange: [0, 1], outputRange: [0, -from] }) }
      : { words: at.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 1] }), paper: at.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) };
  }, [beside, move, leaves, at, width]);
  const top = move === "over" ? !leaves : move === "away" ? leaves : false, under = !!move && !beside && !top;
  const x = !move || beside ? null : top
    ? at.interpolate({ inputRange: [0, 1], outputRange: move === "over" ? [-width, 0] : [0, -width] })
    : at.interpolate({ inputRange: [0, 1], outputRange: move === "over" ? [0, width * ASIDE] : [width * ASIDE, 0] });
  const lies: ViewStyle | null = top ? { boxShadow: "8px 0px 30px rgba(0,26,10,0.22)" } : null;
  return (
    <Animated.View testID={testID} pointerEvents={leaves ? "none" : "auto"} aria-hidden={leaves || undefined} importantForAccessibility={leaves ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={leaves}
      style={[StyleSheet.absoluteFill, { zIndex: top ? 2 : 1 }, lies, x && { transform: [{ translateX: x }] }]}>
      <PageFrameProvider value={layer.frame}><Moving.Provider value={part}>{layer.node}</Moving.Provider></PageFrameProvider>
      {under && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 3, backgroundColor: shade, opacity: at.interpolate({ inputRange: [0, 1], outputRange: move === "over" ? [0, 0.16] : [0.16, 0] }) }]} />}
    </Animated.View>
  );
}

export function PageStack(props: Props) {
  return <Layers {...props} still={useReduceMotion()} />;
}
