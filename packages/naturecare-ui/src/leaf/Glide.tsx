// Lines that change their place in a list. When an order goes, comes or takes another place, each line sets out from where the eye last saw it and
// glides to where it belongs; one that is new comes in once the others have made room. What only folds or grows is left alone.
import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, View, useWindowDimensions } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { settled, springOf, standsAfter } from "./spring";

type Host = React.ComponentRef<typeof View>;
type Frame = { mark: React.RefObject<Host | null>; order: string; /** What has just come into this same list. */ fresh: ReadonlySet<string>; /** The lines may move: it is the same list, in another order. */ moves: boolean; /** The phone holds the line he reads where it is, and the rest with it. */ held: () => boolean; high: number };
const FrameContext = createContext<Frame | null>(null);
const NONE: ReadonlySet<string> = new Set();

/** The list whose lines glide. `order`: what stands in it, from the top; `scope`: which list it is, for another one begins where it belongs.
 *  `atTop` says whether he is at its beginning: further down the phone itself holds the line he reads in its place. */
export function GlideList({ order, scope = "", atTop, children }: { order: readonly string[]; scope?: string; atTop?: () => boolean; children: React.ReactNode }) {
  const mark = useRef<Host>(null), reduced = useReduceMotion(), { height: high } = useWindowDimensions(), ids = order.join(" "), [was, setWas] = useState({ ids, scope, fresh: NONE, same: false }), top = useRef(atTop);
  useEffect(() => { top.current = atTop; });
  if (was.ids !== ids || was.scope !== scope) {
    const known = new Set(was.ids.split(" ")), same = was.scope === scope;
    setWas({ ids, scope, same, fresh: same ? new Set(order.filter((id) => !known.has(id))) : NONE });
  }
  const frame = useMemo<Frame>(() => ({ mark, order: ids, fresh: was.fresh, moves: !reduced && was.same, high, held: () => was.fresh.size > 0 && top.current?.() === false }), [ids, was, reduced, high]);
  return <FrameContext.Provider value={frame}>{children}</FrameContext.Provider>;
}
/** Where the list begins: the places of its lines are counted from here, so scrolling is not taken for a change. */
export function GlideMark() {
  const frame = useContext(FrameContext);
  return <View ref={frame?.mark} collapsable={false} style={{ height: 0 }} />;
}

/** One line of it. */
export function Glide({ id, children }: { id: string; children: React.ReactNode }) {
  return <Line id={id} frame={useContext(FrameContext)}>{children}</Line>;
}
type Props = { id: string; frame: Frame | null; children: React.ReactNode };
class Line extends React.Component<Props, { on: boolean }> {
  state = { on: false };
  private node = React.createRef<Host>();
  private by = new Animated.Value(0);
  private seen = new Animated.Value(1);
  private stop?: () => void;
  private place() {
    const line = this.node.current?.getBoundingClientRect?.(), mark = this.props.frame?.mark.current?.getBoundingClientRect?.();
    return line?.height && mark ? { at: line.y - mark.y, y: line.y, high: line.height } : null;
  }
  componentDidMount() {
    const { frame } = this.props;
    if (!frame?.moves || !frame.fresh.has(this.props.id)) return;
    this.seen.setValue(0);
    this.setState({ on: true });
    this.land(Animated.timing(this.seen, { toValue: 1, duration: 200, delay: 120, easing: settled, useNativeDriver: native, isInteraction: false }), 320);
  }
  /** Before anything moves: where the eye sees it now. */
  getSnapshotBeforeUpdate({ frame: before }: Props) {
    const { frame } = this.props;
    return frame?.moves && frame.order !== before?.order ? this.place() : null;
  }
  componentDidUpdate(_: Props, __: unknown, was: ReturnType<Line["place"]>) {
    const { frame } = this.props;
    const now = was && this.place();
    if (!was || !now || !frame || frame.held()) return;
    // In the browser the place it is drawn in counts the way it is still on; on the phone it does not.
    let on = 0;
    this.stop?.();
    this.by.stopAnimation((value) => { on = value; });
    const web = Platform.OS === "web", from = was.at - now.at + on, rest = now.y - (web ? on : 0);
    const hidden = (y: number) => y > frame.high || y + now.high < 0;
    if (Math.abs(from) < 1 || (hidden(rest) && hidden(rest + from))) { this.by.setValue(0); if (this.state.on) this.setState({ on: false }); return; }
    this.by.setValue(from);
    this.setState({ on: true });
    this.land(Animated.spring(this.by, { toValue: 0, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), standsAfter("fold"));
  }
  componentWillUnmount() { this.stop?.(); }
  private land(run: { start: (ended?: (result: { finished: boolean }) => void) => void; stop: () => void }, ms: number) {
    this.stop = landRun(run, () => { this.stop = undefined; this.by.setValue(0); this.seen.setValue(1); this.setState({ on: false }); }, ms);
  }
  render() {
    return <Animated.View ref={this.node as never} style={this.state.on ? { opacity: this.seen, transform: [{ translateY: this.by }] } : undefined}>{this.props.children}</Animated.View>;
  }
}
