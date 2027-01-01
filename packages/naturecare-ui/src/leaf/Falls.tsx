// The moment an order is handed over (falls.ts). The page of the order stands as it was while the paper of the receipt rises over it; its leaf
// falls into the flower that stands on the receipt, which opens by that petal when it lands.
import React, { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion, useUITheme } from "../theme";
import { fallOf, petalIn, type Fall } from "./falls";
import { LeafGround, type GroundTone } from "./Ground";
import { paperEdge, usePaperSpot } from "./pageMove";
import { PAPER } from "./shape";
import { springOf } from "./spring";
import { L } from "./text";
import { numberOn } from "./Travel";

type Node = React.ComponentRef<typeof View>;
/** `waits`: a leaf is on its way to this flower. `petal`: it has landed as that one. */
type Landing = { waits: boolean; petal: number; flower: (node: Node | null, to: number) => void };
const Where = createContext<Landing | null>(null);
/** What the flower on the receipt asks: undefined when nothing falls. `lit`: how many petals will be lit. */
export const useLanding = () => useContext(Where);

const LANDS = 560;
type Falling = { edge: number; fall: Fall; image: { source: number; box: readonly [number, number, number, number]; flower: { x: number; y: number; width: number; height: number } }; number: { x: number; y: number; px: number; high: number } | null; width: number };
type Layer = { id: string; what: React.ReactNode };
type Props = { id: string; /** The order is still his to hand over: the page that comes after this one comes with the fall. */ open: boolean; order: string; number: string; tone?: GroundTone; onLand?: () => void; children: React.ReactNode };
type State = { now: Layer; old: Layer | null; turn: number; open: boolean; /** The colour of the leaf that falls: the one he was looking at. */ tone: GroundTone };

/** Keeps the page that was handed over as it was drawn last, until its leaf has landed. */
export class LeafFalls extends React.Component<Props, State> {
  state: State = { now: { id: this.props.id, what: this.props.children }, old: null, turn: 0, open: this.props.open, tone: this.props.tone ?? "" };
  static getDerivedStateFromProps({ id, open, tone = "", children }: Props, state: State): Partial<State> {
    if (id === state.now.id) return { now: { id, what: children }, open, tone: open ? tone : state.tone };
    return { now: { id, what: children }, old: state.open && !open ? state.now : null, turn: state.turn + 1, open };
  }
  over = (turn: number) => this.setState((was) => (was.turn === turn && was.old ? { old: null } : null));
  render() { const { order, number, onLand } = this.props; return <Stage {...this.state} {...{ order, number, onLand }} over={this.over} />; }
}

function Stage({ now, old: kept, turn, order, number, tone, onLand, over }: Omit<State, "open"> & Pick<Props, "order" | "number" | "onLand"> & { over: (turn: number) => void }) {
  const { leafArt } = useUITheme(), still = useReduceMotion(), spot = usePaperSpot(), old = still ? null : kept, box = useRef<Node>(null), flower = useRef<{ node: Node | null; to: number }>({ node: null, to: -1 });
  const [at] = useState(() => new Animated.Value(0)), [way, setWay] = useState<Falling | null>(null), [petal, setPetal] = useState(-1), tell = useRef(onLand);
  useLayoutEffect(() => { tell.current = onLand; });
  const falls = !!old;
  useLayoutEffect(() => {
    if (!falls) { if (kept) over(turn); return; }
    const end = (landed: number) => { setPetal(landed); setWay(null); over(turn); if (landed >= 0) tell.current?.(); };
    const room = box.current?.getBoundingClientRect?.(), bloom = flower.current.node?.getBoundingClientRect?.(), edge = paperEdge(spot), to = flower.current.to, one = leafArt?.petals[to];
    if (!room?.width || !bloom?.width || edge === null || !one) { end(to); return; }
    const inside = { x: bloom.x - room.x, y: bloom.y - room.y, width: bloom.width, height: bloom.height }, top = Math.max(0, edge - room.y), no = numberOn(order), high = top + PAPER;
    setWay({ edge: top, width: room.width, fall: fallOf({ x: 0, y: 0, width: room.width, height: high }, petalIn(inside, one.box)), image: { source: one.image as number, box: one.box, flower: inside }, number: no && no.box.y > room.y ? { x: no.box.x - room.x, y: no.box.y - room.y, px: no.px, high: no.box.height } : null });
    at.setValue(0);
    return landRun(Animated.spring(at, { toValue: 1, ...springOf("fall"), useNativeDriver: native, isInteraction: false }), () => end(to), LANDS);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one fall for one delivery
  }, [falls, turn]);
  const landing = useMemo<Landing>(() => ({ waits: falls, petal, flower: (node, to) => { flower.current = { node, to }; } }), [falls, petal]);
  // The new paper rises from where the old one began, and shows what stands on it where it stands.
  const rise = way && at.interpolate({ inputRange: [0, 1], outputRange: [way.edge, -PAPER] }), back = way && at.interpolate({ inputRange: [0, 1], outputRange: [-way.edge, PAPER] }), seen = at.interpolate({ inputRange: [0, 0.16, 1], outputRange: [0, 1, 1] });
  return (
    <View ref={box} collapsable={false} style={{ flex: 1 }}>
      {[now, ...(old ? [old] : [])].sort((a, b) => (a.id < b.id ? -1 : 1)).map((layer) => {
        const gone = layer !== now, rising = !gone && falls;
        return (
          <Animated.View key={layer.id} pointerEvents={gone ? "none" : "auto"} aria-hidden={gone || undefined} importantForAccessibility={gone ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={gone}
            style={[gone ? StyleSheet.absoluteFill : { flex: 1 }, { zIndex: gone ? 0 : 1 }, rising && { overflow: "hidden", borderTopLeftRadius: PAPER, borderTopRightRadius: PAPER, marginBottom: -PAPER, opacity: way ? seen : 0 }, rising && rise && { transform: [{ translateY: rise }] }]}>
            <Animated.View style={[{ flex: 1 }, rising && { marginBottom: PAPER }, rising && back && { transform: [{ translateY: back }] }]}><Where.Provider value={landing}>{layer.what}</Where.Provider></Animated.View>
          </Animated.View>
        );
      })}
      {falls && way && <View testID="leaf-falls" pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[StyleSheet.absoluteFill, { zIndex: 2 }]}>
        <Animated.View style={{ position: "absolute", left: 0, top: 0, width: way.width, height: way.edge + PAPER, opacity: at.interpolate(way.fall.leaf.seen), transform: [
          { translateX: at.interpolate(way.fall.leaf.x) }, { translateY: at.interpolate(way.fall.leaf.y) }, { rotate: at.interpolate(way.fall.leaf.turn) }, { scaleX: at.interpolate(way.fall.leaf.wide) }, { scaleY: at.interpolate(way.fall.leaf.high) }] }}>
          <View style={[StyleSheet.absoluteFill, { overflow: "hidden", borderTopLeftRadius: "100%", borderBottomRightRadius: "100%" }]}><LeafGround tone={tone} /></View>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: at.interpolate(way.fall.square) }]}><LeafGround tone={tone} /></Animated.View>
          {!!way.number && <Animated.View style={{ position: "absolute", left: way.number.x, top: way.number.y, opacity: at.interpolate(way.fall.number) }}><L allowFontScaling={false} weight={800} color="#FFFFFF" numberOfLines={1} style={{ fontSize: way.number.px, lineHeight: way.number.high, writingDirection: "ltr" }}>{number}</L></Animated.View>}
        </Animated.View>
        <Animated.View style={{ position: "absolute", left: way.image.flower.x + way.image.box[0] * way.image.flower.width, top: way.image.flower.y + way.image.box[1] * way.image.flower.height, width: way.image.box[2] * way.image.flower.width, height: way.image.box[3] * way.image.flower.height, opacity: at.interpolate(way.fall.petal.seen), transform: [
          { translateX: at.interpolate(way.fall.petal.x) }, { translateY: at.interpolate(way.fall.petal.y) }, { rotate: at.interpolate(way.fall.petal.turn) }, { scale: at.interpolate(way.fall.petal.size) }] }}>
          <Image source={way.image.source} fadeDuration={0} style={{ width: "100%", height: "100%" }} />
        </Animated.View>
      </View>}
    </View>
  );
}
