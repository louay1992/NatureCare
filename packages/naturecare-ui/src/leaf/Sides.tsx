// The parts of a page lie beside each other, in the order of their names: the one he asks for comes in from its own side. On the phone it comes
// over its last steps; the browser (Sides.web.tsx) carries the one that leaves along with it.
import React, { createContext, useContext } from "react";
import { Animated } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { springOf, standsAfter } from "./spring";
/** A piece that fills its page; it never turns into one as tall as its content. */
const WHOLE = { flex: 1, minHeight: 0 } as const;

/** Asked before the page is drawn anew; what it gives back is called after, with the side the new part comes from (1: the right). */
export type Turning = { before: () => (from: 1 | -1) => void };
export type Names = { widths: Record<string, number>; x?: number; w?: number };
export type Group = { sides: Map<string, (from: 1 | -1) => void>; names: Names | null };
const GroupContext = createContext<Group | null>(null);
/** Said by a page that is a part of such a place, and by no page that opens over it. */
export const useSideGroup = (mine: boolean) => { const group = useContext(GroupContext); return mine ? group : null; };
const MineContext = createContext<Group | null>(null);
export const MineProvider = MineContext.Provider;
/** What the names of a page remember for the names of the next one. */
export const useNames = () => useContext(MineContext);
const SidesContext = createContext<Turning | null>(null);
export const SidesProvider = SidesContext.Provider;

class Tells extends React.Component<{ at: number; sides: Turning }> {
  getSnapshotBeforeUpdate(was: { at: number }) { return was.at === this.props.at ? null : this.props.sides.before(); }
  componentDidUpdate(was: { at: number }, _: unknown, go: ReturnType<Turning["before"]> | null) { go?.(this.props.at < was.at ? 1 : -1); }
  render() { return null; }
}
/** Said by the names of the parts: which one he is at, counted from the right. */
export function AtSide({ at }: { at: number }) {
  const sides = useContext(SidesContext), group = useNames();
  return sides && !group ? <Tells at={at} sides={sides} /> : null;
}

const STEP = 64;
class Side extends React.Component<{ still: boolean; group: Group | null; part: string; fit?: boolean; turning?: React.RefObject<Turning | null>; children: React.ReactNode }, { on: boolean }> {
  state = { on: false };
  private way = new Animated.Value(0);
  private stop?: () => void;
  componentDidMount() { const { turning, group, part } = this.props; if (turning) turning.current = { before: () => this.come }; group?.sides.set(part, this.come); }
  componentWillUnmount() { const { turning, group, part } = this.props; this.stop?.(); if (turning) turning.current = null; group?.sides.delete(part); }
  private come = (from: 1 | -1) => {
    if (this.props.still) return;
    this.stop?.();
    this.way.setValue(from * STEP);
    this.setState({ on: true });
    this.stop = landRun(Animated.spring(this.way, { toValue: 0, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), () => { this.way.setValue(0); this.setState({ on: false }); }, standsAfter("fold"));
  };
  render() {
    return <Animated.View style={[this.props.fit ? null : WHOLE, this.state.on && { transform: [{ translateX: this.way }], opacity: this.way.interpolate({ inputRange: [-STEP, 0, STEP], outputRange: [0, 1, 0] }) }]}>{this.props.children}</Animated.View>;
  }
}
/** What turns with the names. `turning` is handed to the SidesProvider around them. */
type SidesProps = { /** Turned by the names of this page. */ turning?: React.RefObject<Turning | null>; /** Turned with the page, among the pages of a SideGroup; `part`: which piece of it. */ group?: Group | null; part?: string; /** As tall as what is in it. */ fit?: boolean; children: React.ReactNode };
export const Sides = ({ group = null, part = "", ...props }: SidesProps) => <Side still={useReduceMotion()} group={group} part={part} {...props} />;

/** Pages that are the parts of one place: the next one comes in from its side, though it is another page. `at`: which one, from the right. */
export class SideGroup extends React.Component<{ at: number; children: React.ReactNode }> {
  private group: Group = { sides: new Map(), names: null };
  componentDidUpdate(was: { at: number }) { if (was.at !== this.props.at && was.at >= 0 && this.props.at >= 0) this.group.sides.forEach((come) => come(this.props.at < was.at ? 1 : -1)); }
  render() { return <GroupContext.Provider value={this.group}>{this.props.children}</GroupContext.Provider>; }
}
