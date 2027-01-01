// How one page gives its place to another (the leaf design). Between the places of the bottom bar the leaf stays where it is: the words cross
// over, and the white paper of the one becomes that of the other: one edge, that rises or sinks to its new place. A page opened from another
// comes in from the left over it, and going back uncovers the one before it, which was waiting a little to the side. Pressing again on the way
// turns the same motion round from where the eye sees it. The page that leaves is kept for the length of the motion and no longer.
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, AppState, StyleSheet, View, useWindowDimensions, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { useLeaf } from "./colors";
import { PageFrameProvider, type Frame } from "./frame";
import { PageMoveProvider, PaperSpotProvider, newPaperSpot, paperEdge, standsNow, type PageMove, type PaperSpot } from "./pageMove";
import { settled } from "./spring";
import { moveOf, type Move } from "./turn";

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
type State = { now: Layer; leaving: Layer | null; move: Move; turn: number; road: Road; /** How far the motion before this one had come. */ cut: number; two: boolean };
/** The one edge of the two papers in a turn: from where to where, and where each paper has it at rest. */
type Edge = { turn: number; from: number; to: number; rest: Record<string, number> };

const MS = 360, MELT = 150;
const road = (start: number): Road => ({ at: new Animated.Value(start), start, began: Date.now() });
const reached = ({ start, began }: Road, ms: number) => start + (1 - start) * settled((Date.now() - began) / ms);

class Layers extends React.Component<Props & { still: boolean }, State> {
  state: State = { now: { id: this.props.id, node: this.props.children, frame: this.props.frame }, leaving: null, move: "over", turn: 0, road: road(1), cut: 1, two: !!this.props.inPlace };
  static getDerivedStateFromProps(props: Props & { still: boolean }, state: State): Partial<State> {
    const now: Layer = { id: props.id, node: props.children, frame: props.frame }, two = !!props.inPlace;
    // The phone was turned or opened: every page stands where it belongs from now on, and none is on its way.
    if (two !== state.two) return { now, leaving: null, two };
    if (props.id === state.now.id) return props.still && state.leaving ? { now, leaving: null } : { now };
    if (props.still) return { now, leaving: null };
    // Turned round on the way: the same road back, from the place where the pages are now. The value is there from the first frame.
    const back = state.leaving?.id === props.id, cut = state.leaving ? reached(state.road, props.inPlace ? MELT : MS) : 1;
    return { now, leaving: state.now, turn: state.turn + 1, cut, road: road(back ? Math.max(0, 1 - cut) : 0),
      move: moveOf(props.kind, { id: state.now.id, root: state.now.frame.root }, { id: props.id, root: props.frame.root }, props.order) };
  }
  gone = (turn: number) => this.setState((was) => (was.turn === turn && was.leaving ? { leaving: null } : null));
  render() {
    return <Turn {...this.state} gone={this.gone} testID={this.props.testID} inPlace={!!this.props.inPlace} />;
  }
}

function Turn({ now, leaving, move, turn, cut, road: { at, start, began }, gone, testID, inPlace }: Omit<State, "two"> & { gone: (turn: number) => void; testID?: string; inPlace: boolean }) {
  const { width } = useWindowDimensions(), c = useLeaf(), moving = !!leaving, ms = inPlace ? MELT : MS;
  const spots = useRef(new Map<string, PaperSpot>()).current, [edge, setEdge] = useState<Edge | null>(null), last = useRef<Edge | null>(null), beside = moving && !inPlace && (move === "left" || move === "right"), from = leaving?.id;
  // Measured in the frame in which the new page is there and before it is seen: both papers stand where they belong, the value moves neither yet.
  useLayoutEffect(() => {
    standsNow(spots.get(now.id) ?? null);
    for (const id of spots.keys()) if (id !== now.id && id !== from) spots.delete(id);
    if (!beside || !from) { last.current = null; return; }
    const here = paperEdge(spots.get(now.id)), there = paperEdge(spots.get(from)), before = last.current;
    if (here === null || there === null) { last.current = null; setEdge(null); return; }
    const seen = before && cut < 1 ? before.from + (before.to - before.from) * cut : there;
    last.current = { turn, from: start < 1 ? (seen - here * start) / (1 - start) : here, to: here, rest: { [now.id]: here, [from]: there } };
    setEdge(last.current);
    // The part over the new paper finds its height a moment later (a word more, an amount that came): the edge goes where it belongs now,
    // from where it is seen, and both papers stay one.
    const spot = spots.get(now.id);
    if (!spot) return;
    const moved = spot.moved = () => {
      const was = last.current, stands = spot.belongs?.() ?? null;
      if (!was || stands === null || Math.abs(stands - was.to) < 1) return;
      const done = Math.min(0.98, reached({ at, start, began }, MS)), sees = was.from + (was.to - was.from) * done;
      last.current = { ...was, from: (sees - stands * done) / (1 - done), to: stands, rest: { ...was.rest, [now.id]: stands } };
      setEdge(last.current);
    };
    return () => { if (spot.moved === moved) spot.moved = undefined; };
  }, [turn, beside, now.id, from, cut, start, spots, at, began]);
  const spotOf = (id: string) => { const known = spots.get(id) ?? newPaperSpot(); spots.set(id, known); return known; };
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
        return <Sheet key={layer.id} layer={layer} leaves={leaves} move={moving ? move : null} edge={edge?.turn === turn ? edge : null} spot={spotOf(layer.id)} at={at} width={width} shade={c.dark ? "#000000" : c.navy} testID={leaves ? undefined : testID} />;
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

function Sheet({ layer, leaves, move, edge, spot, at, width, shade, testID }: { layer: Layer; leaves: boolean; move: Move | null; edge: Edge | null; spot: PaperSpot; at: Animated.Value; width: number; shade: string; testID?: string }) {
  const beside = move === "left" || move === "right";
  const part = useMemo<PageMove | null>(() => {
    if (!beside) return null;
    const rest = edge?.rest[layer.id], paper = edge && rest !== undefined ? at.interpolate({ inputRange: [0, 1], outputRange: [edge.from - rest, edge.to - rest] }) : undefined;
    // The next place stands to the left in a bar that runs from the right: its words come from there, a little.
    return leaves ? { words: at.interpolate({ inputRange: [0, 0.3, 1], outputRange: [1, 0, 0] }), paper } : { aside: at.interpolate({ inputRange: [0, 1], outputRange: [move === "left" ? -20 : 20, 0] }), paper };
  }, [beside, move, leaves, at, edge, layer.id]);
  const top = move === "over" ? !leaves : move === "away" ? leaves : false, under = !!move && !beside && !top;
  const x = !move || beside ? null : top
    ? at.interpolate({ inputRange: [0, 1], outputRange: move === "over" ? [-width, 0] : [0, -width] })
    : at.interpolate({ inputRange: [0, 1], outputRange: move === "over" ? [0, width * ASIDE] : [width * ASIDE, 0] });
  const lies: ViewStyle | null = top ? { boxShadow: "8px 0px 30px rgba(0,26,10,0.22)" } : null;
  return (
    <Animated.View testID={testID} pointerEvents={leaves ? "none" : "auto"} aria-hidden={leaves || undefined} importantForAccessibility={leaves ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={leaves}
      style={[StyleSheet.absoluteFill, { zIndex: top || (beside && !leaves) ? 2 : 1 }, lies, x && { transform: [{ translateX: x }] }, beside && !leaves && { opacity: at.interpolate({ inputRange: [0, 0.04, 0.38, 1], outputRange: [0, 0, 1, 1] }) }]}>
      <PageFrameProvider value={layer.frame}><PaperSpotProvider value={spot}><PageMoveProvider value={part}>{layer.node}</PageMoveProvider></PaperSpotProvider></PageFrameProvider>
      {under && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 3, backgroundColor: shade, opacity: at.interpolate({ inputRange: [0, 1], outputRange: move === "over" ? [0, 0.16] : [0.16, 0] }) }]} />}
    </Animated.View>
  );
}

export function PageStack(props: Props) {
  return <Layers {...props} still={useReduceMotion()} />;
}
