// The parts of a page lie beside each other, in the order of their names: the one he asks for comes in from its own side. On the phone it comes
// over its last steps; the browser (Sides.web.tsx) carries the one that leaves along with it.
import React, { createContext, useContext } from "react";
import { Animated } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { springOf, standsAfter } from "./spring";

/** Asked before the page is drawn anew; what it gives back is called after, with the side the new part comes from (1: the right). */
export type Turning = { before: () => (from: 1 | -1) => void };
const SidesContext = createContext<Turning | null>(null);
export const SidesProvider = SidesContext.Provider;

class Tells extends React.Component<{ at: number; sides: Turning }> {
  getSnapshotBeforeUpdate(was: { at: number }) { return was.at === this.props.at ? null : this.props.sides.before(); }
  componentDidUpdate(was: { at: number }, _: unknown, go: ReturnType<Turning["before"]> | null) { go?.(this.props.at < was.at ? 1 : -1); }
  render() { return null; }
}
/** Said by the names of the parts: which one he is at, counted from the right. */
export function AtSide({ at }: { at: number }) {
  const sides = useContext(SidesContext);
  return sides ? <Tells at={at} sides={sides} /> : null;
}

const STEP = 64;
class Side extends React.Component<{ still: boolean; turning: React.RefObject<Turning | null>; children: React.ReactNode }, { on: boolean }> {
  state = { on: false };
  private way = new Animated.Value(0);
  private stop?: () => void;
  componentDidMount() { this.props.turning.current = { before: () => this.come }; }
  componentWillUnmount() { this.stop?.(); this.props.turning.current = null; }
  private come = (from: 1 | -1) => {
    if (this.props.still) return;
    this.stop?.();
    this.way.setValue(from * STEP);
    this.setState({ on: true });
    this.stop = landRun(Animated.spring(this.way, { toValue: 0, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), () => { this.way.setValue(0); this.setState({ on: false }); }, standsAfter("fold"));
  };
  render() {
    return <Animated.View style={[{ flex: 1, minHeight: 0 }, this.state.on && { transform: [{ translateX: this.way }], opacity: this.way.interpolate({ inputRange: [-STEP, 0, STEP], outputRange: [0, 1, 0] }) }]}>{this.props.children}</Animated.View>;
  }
}
/** What turns with the names. `turning` is handed to the SidesProvider around them. */
export const Sides = ({ turning, children }: { turning: React.RefObject<Turning | null>; children: React.ReactNode }) => <Side still={useReduceMotion()} turning={turning}>{children}</Side>;
