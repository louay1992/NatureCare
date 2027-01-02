// Lines that change their place in a list. When an order goes, comes or takes another place, each line sets out from where the eye last saw it and
// glides to where it belongs; one that is new comes in once the others have made room, and one that leaves fades where it stood while they close
// over it. What only folds or grows is left alone.
import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Animated, Platform, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { line, moving } from "./flow";
import { CopyOf } from "./Travel";
import { settled, springOf, standsAfter } from "./spring";

type Host = React.ComponentRef<typeof View>;
type Frame = { mark: React.RefObject<Host | null>; order: string; /** What has just come into this same list. */ fresh: ReadonlySet<string>; /** The lines may move: it is the same list, in another order. */ moves: boolean; /** The phone holds the line he reads where it is, and the rest with it. */ held: () => boolean; high: number; /** Each line that stands in it now. */ lines: Map<string, Line>; /** Those that have just left it, as they were. */ left: Ghosts; /** Where each line stood before this change: one that is drawn anew in another shape sets out from there. */ was: Map<string, number> };
type Ghost = { id: string; at: number; high: number; what: React.ReactNode };
/** What has left the list fades at its beginning, from where its places are counted. */
type Ghosts = { now: () => readonly Ghost[]; put: (ghosts: readonly Ghost[]) => void; watch: (told: () => void) => () => void };
function makeGhosts(): Ghosts {
  let all: readonly Ghost[] = [];
  const told = new Set<() => void>();
  return { now: () => all, put: (ghosts) => { all = ghosts; told.forEach((tell) => tell()); }, watch: (tell) => { told.add(tell); return () => { told.delete(tell); }; } };
}
const FrameContext = createContext<Frame | null>(null);
const NONE: ReadonlySet<string> = new Set();

/** The list whose lines glide. `order`: what stands in it, from the top; `scope`: which list it is, for another one begins where it belongs.
 *  `atTop` says whether he is at its beginning: further down the phone itself holds the line he reads in its place. */
export function GlideList({ order, scope = "", atTop, children }: { order: readonly string[]; scope?: string; atTop?: () => boolean; children: React.ReactNode }) {
  const mark = useRef<Host>(null), [before] = useState(() => new Map<string, number>()), reduced = useReduceMotion(), { height: high } = useWindowDimensions(), ids = order.join(" "), [was, setWas] = useState({ ids, scope, fresh: NONE, same: false }), [{ lines, left }] = useState(() => ({ lines: new Map<string, Line>(), left: makeGhosts() })), top = useRef(atTop);
  useEffect(() => { top.current = atTop; });
  if (was.ids !== ids || was.scope !== scope) {
    const known = new Set(was.ids.split(" ")), same = was.scope === scope;
    setWas({ ids, scope, same, fresh: same ? new Set(order.filter((id) => !known.has(id))) : NONE });
  }
  const frame = useMemo<Frame>(() => ({ mark, order: ids, fresh: was.fresh, moves: !reduced && was.same, high, held: () => was.fresh.size > 0 && top.current?.() === false, lines, left, was: before }), [ids, was, reduced, high, lines, left, before]);
  return <FrameContext.Provider value={frame}><Leaving frame={frame}>{children}</Leaving></FrameContext.Provider>;
}
/** Sees the lines once more before any of them is taken away. */
class Leaving extends React.Component<{ frame: Frame; children: React.ReactNode }> {
  getSnapshotBeforeUpdate({ frame: before }: { frame: Frame }): Ghost[] | null {
    const { frame } = this.props;
    if (!frame.moves || before.order === frame.order) return null;
    for (const [id, line] of before.lines) { const at = line.standsAt(); if (at !== null) frame.was.set(id, at); }
    const stays = new Set(frame.order.split(" ")), gone: Ghost[] = [];
    for (const [id, line] of before.lines) { const ghost = stays.has(id) ? null : line.ghost(frame.high); if (ghost) gone.push(ghost); }
    return gone.slice(0, GHOSTS);
  }
  componentDidUpdate(_: unknown, __: unknown, gone: Ghost[] | null) { this.props.frame.was.clear(); if (gone) this.props.frame.left.put(gone); }
  render() { return this.props.children; }
}
/** As many as a screen shows, and how quickly they are gone. */
const GHOSTS = 12, GOES = 170, NOBODY: readonly Ghost[] = [];

/** Where the list begins: the places of its lines are counted from here, so scrolling is not taken for a change. */
export function GlideMark() {
  const frame = useContext(FrameContext);
  return <View ref={frame?.mark} collapsable={false} style={{ height: 0 }}>{!!frame && <Gone left={frame.left} />}</View>;
}
function Gone({ left }: { left: Ghosts }) {
  const ghosts = useSyncExternalStore(left.watch, left.now, () => NOBODY);
  return ghosts.length ? <Fading key={ghosts.map((ghost) => ghost.id).join(" ")} ghosts={ghosts} left={left} /> : null;
}
function Fading({ ghosts, left }: { ghosts: readonly Ghost[]; left: Ghosts }) {
  const [seen] = useState(() => new Animated.Value(1));
  useLayoutEffect(() => landRun(Animated.timing(seen, { toValue: 0, duration: GOES, easing: settled, useNativeDriver: native, isInteraction: false }), () => { if (left.now() === ghosts) left.put(NOBODY); }, GOES), [seen, ghosts, left]);
  return (
    <Animated.View testID="lines-left" pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: seen }}>
      <CopyOf>{ghosts.map((ghost) => <View key={ghost.id} style={{ position: "absolute", left: 0, right: 0, top: ghost.at, height: ghost.high }}>{ghost.what}</View>)}</CopyOf>
    </Animated.View>
  );
}

/** One line of it. */
export function Glide({ id, away, style, children }: { id: string; /** Its own pieces walk in and out (Walk.tsx): it leaves no trace where it stood. */ away?: boolean; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  return <Line id={id} frame={useContext(FrameContext)} away={away} style={style}>{children}</Line>;
}
type Props = { id: string; frame: Frame | null; away?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode };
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
  /** As it stands now, for the moment after it has left; nothing when nobody sees it. */
  ghost(high: number): Ghost | null {
    const at = this.props.away ? null : this.place();
    return at && at.y < high && at.y + at.high > 0 ? { id: this.props.id, at: at.at, high: at.high, what: this.props.children } : null;
  }
  standsAt() { return this.place()?.at ?? null; }
  componentDidMount() {
    const { frame } = this.props;
    frame?.lines.set(this.props.id, this);
    const was = frame?.moves ? frame.was.get(this.props.id) : undefined;
    if (was !== undefined) { this.glide(was); return; }
    if (!frame?.moves || !frame.fresh.has(this.props.id)) return;
    this.seen.setValue(0);
    this.setState({ on: true });
    this.stop = landRun(Animated.timing(this.seen, { toValue: 1, duration: 200, delay: 120, easing: settled, useNativeDriver: native, isInteraction: false }), this.landed, 320);
  }
  /** Before anything moves: where the eye sees it now. */
  getSnapshotBeforeUpdate({ frame: before }: Props) {
    const { frame } = this.props;
    return frame?.moves && frame.order !== before?.order ? this.place() : null;
  }
  componentDidUpdate(_: Props, __: unknown, was: ReturnType<Line["place"]>) {
    if (was) this.glide(was.at);
  }
  private glide(was: number) {
    const { frame } = this.props, now = this.place();
    if (!now || !frame || frame.held()) return;
    // In the browser the place it is drawn in counts the way it is still on; on the phone it does not.
    let on = 0;
    this.stop?.();
    this.by.stopAnimation((value) => { on = value; });
    const web = Platform.OS === "web", from = was - now.at + on, rest = now.y - (web ? on : 0);
    const hidden = (y: number) => y > frame.high || y + now.high < 0;
    if (Math.abs(from) < 1 || (hidden(rest) && hidden(rest + from))) { this.by.setValue(0); if (this.state.on) this.setState({ on: false }); return; }
    this.by.setValue(from);
    this.setState({ on: true });
    this.stop = landRun(Animated.spring(this.by, { toValue: 0, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), this.landed, standsAfter("fold"));
  }
  componentWillUnmount() { this.stop?.(); const { frame, id } = this.props; if (frame?.lines.get(id) === this) frame.lines.delete(id); }
  private landed = () => { this.stop = undefined; this.by.setValue(0); this.seen.setValue(1); this.setState({ on: false }); };
  render() {
    return <Animated.View {...(this.state.on ? moving : line)} ref={this.node as never} style={[this.props.style, this.state.on && { opacity: this.seen, transform: [{ translateY: this.by }] }]}>{this.props.children}</Animated.View>;
  }
}
