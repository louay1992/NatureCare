// The order he is going to, between the two ways to see his round: large on the leaf, or a line of the statement. Its number, its name and its
// amount walk from the one place to the other over everything, and take the ink of the place they come to where they pass the paper's edge.
import React from "react";
import { Animated, StyleSheet, View } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { OnLeafProvider } from "./onLeaf";
import { usePaperSpot, type PaperSpot } from "./pageMove";
import { springOf, standsAfter } from "./spring";
import { CopyOf, piecesOf, type Stand } from "./Travel";
import { meets, sameFigures, type Box } from "./travel";

type Point = { x: number; y: number };
type Pieces = ReturnType<typeof piecesOf>;
type Step = { key: string; /** The piece as it left, and as it arrives: drawn where it stands, `k` its letters against the walker's. */ old: Drawn; now: Drawn; from: Point & { px: number }; to: Point & { px: number }; met: number };
type Drawn = { box: Box; at: Point; px: number; what: React.ReactNode };
type Seen = { pieces: Pieces; edge: number; on: Map<string, Point & { px: number }> };
const PARTS = ["no", "name", "amount"] as const;

const pointOf = ({ box, edge }: Stand, top: boolean): Point => ({ x: edge === "left" ? box.x : edge === "right" ? box.x + box.width : box.x + box.width / 2, y: top ? box.y : box.y + box.height / 2 });
const edgeOf = (spot: PaperSpot | null) => spot?.paper?.getBoundingClientRect?.().y ?? 0;

/** `turn`: how the round is seen; `id`: the order that stands in both; `line`: it is a line of the statement now. */
export function OrderWalk({ turn, id, line, children }: { turn: string; id?: string; line: boolean; children: React.ReactNode }) {
  return <Walk turn={turn} id={id} line={line} still={useReduceMotion()} spot={usePaperSpot()}>{children}</Walk>;
}
type Props = { turn: string; id?: string; line: boolean; still: boolean; spot: PaperSpot | null; children: React.ReactNode };
class Walk extends React.Component<Props, { steps: Step[] }> {
  state: { steps: Step[] } = { steps: [] };
  private room = React.createRef<React.ComponentRef<typeof View>>();
  private at = new Animated.Value(0);
  private stop?: () => void;
  private shown: Stand[] = [];
  /** The last look at the place it leaves, or at where its pieces are on their way. */
  getSnapshotBeforeUpdate(was: Props): Seen | null {
    const { turn, id, still, spot, line } = this.props;
    if (was.turn === turn || was.id !== id || was.line === line || !id || still) return null;
    const on = new Map<string, Point & { px: number }>();
    if (this.state.steps.length) {
      let p = 1;
      this.at.stopAnimation((value) => { p = value; });
      for (const { key, from, to } of this.state.steps) on.set(key, { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, px: from.px + (to.px - from.px) * p });
    }
    return { pieces: piecesOf(id, !was.line), edge: edgeOf(spot), on };
  }
  componentDidUpdate(_: Props, __: unknown, seen: Seen | null) {
    if (!seen) return;
    this.stop?.();
    this.land();
    const { id, line, spot } = this.props, room = this.room.current?.getBoundingClientRect?.(), there = piecesOf(id!, !line), here = seen.pieces;
    if (!there || !here || !room?.width) return;
    // The paper has already set out from its old edge: its lines are counted from where it will stand.
    const edge = spot?.belongs?.() ?? edgeOf(spot), off = line ? edgeOf(spot) - edge : 0, steps: Step[] = [];
    for (const key of PARTS) {
      const a = here[key], b = there[key];
      if (!a || !b || (key === "amount" && !sameFigures(a.say, b.say))) continue;
      if (!seen.on.size && (a.box.y + a.box.height < room.y || a.box.y > room.y + room.height)) continue;
      const top = key === "name", s = pointOf(a, top), d = pointOf(b, top), shift = (box: Box, by: number): Box => ({ ...box, x: box.x - room.x, y: box.y - room.y - by });
      // The small leaf round the number of a line comes with it.
      const drawn = (one: Stand, pieces: Pieces, at: Point, by: number): Drawn => { const whole = key === "no" ? pieces?.leaf ?? one : one; return { box: shift(whole.box, by), at: { x: at.x - room.x, y: at.y - room.y - by }, px: one.px, what: whole.what }; };
      const old = drawn(a, here, s, 0), now = drawn(b, there, d, off), from = seen.on.get(key) ?? { ...old.at, px: a.px }, to = { ...now.at, px: b.px };
      steps.push({ key, old, now, from, to, met: meets({ y: from.y, edge: seen.edge - room.y }, { y: to.y, edge: edge - room.y }) });
      this.shown.push(a, b);
      if (key === "no") for (const leaf of [here.leaf, there.leaf]) if (leaf) this.shown.push(leaf);
    }
    if (!steps.length) return;
    this.shown.forEach((one) => one.hide(true));
    this.at.setValue(0);
    this.setState({ steps });
    this.stop = landRun(Animated.spring(this.at, { toValue: 1, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), this.land, standsAfter("fold"));
  }
  componentWillUnmount() { this.stop?.(); }
  private land = () => {
    this.stop = undefined;
    this.shown.forEach((one) => one.hide(false));
    this.shown = [];
    if (this.state.steps.length) this.setState({ steps: [] });
  };
  render() {
    const { children, line } = this.props, { steps } = this.state, at = this.at;
    return (
      <View ref={this.room} collapsable={false} style={{ flex: 1 }}>
        {children}
        {steps.length > 0 && <CopyOf><View testID="order-walks" pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
          {steps.map((step) => <React.Fragment key={step.key}><Piece at={at} one={step.old} step={step} leaves onLeaf={line} /><Piece at={at} one={step.now} step={step} onLeaf={!line} /></React.Fragment>)}
        </View></CopyOf>}
      </View>
    );
  }
}
/** How strong each of the two drawings is on the way. Words go under the paper's edge and come up at their line, so that they are never read over what
 *  stands between; the number in its leaf is seen all the way. */
function seenOn(step: Step, leaves: boolean, toLine: boolean) {
  const words = step.key !== "no", m = Math.min(0.9, Math.max(0.12, step.met)), white = leaves === toLine;
  const [from, to] = !words ? [m - 0.1, m + 0.1] : toLine ? (white ? [m - 0.02, m + 0.04] : [m + (1 - m) * 0.3, m + (1 - m) * 0.8]) : white ? [m - 0.04, m + 0.02] : [m * 0.2, m * 0.7];
  return { inputRange: [0, from, to, 1.1], outputRange: leaves ? [1, 1, 0, 0] : [0, 0, 1, 1] };
}
/** One drawing of a piece: both of them go the same way, and the one gives its place to the other. */
function Piece({ at, one, step, leaves = false, onLeaf }: { at: Animated.Value; one: Drawn; step: Step; leaves?: boolean; onLeaf: boolean }) {
  const { from, to } = step, way = (a: number, b: number) => at.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  return (
    <Animated.View style={{ position: "absolute", left: one.box.x, top: one.box.y, width: one.box.width, height: one.box.height, opacity: at.interpolate(seenOn(step, leaves, leaves === onLeaf)),
      transformOrigin: [one.at.x - one.box.x, one.at.y - one.box.y, 0], transform: [{ translateX: way(from.x - one.at.x, to.x - one.at.x) }, { translateY: way(from.y - one.at.y, to.y - one.at.y) }, { scale: way(from.px / one.px, to.px / one.px) }] }}>
      <OnLeafProvider value={onLeaf}>{one.what}</OnLeafProvider>
    </Animated.View>
  );
}
