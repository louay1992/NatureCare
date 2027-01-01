// The parts of a page lie beside each other, in the order of their names: the one he asks for comes in from its own side, and the one he leaves goes
// out on the other. The one that leaves is a picture of the page as it stood; both are moved by the browser, off the app's own thread.
import React, { createContext, useContext } from "react";
import { View } from "react-native";
import { useReduceMotion } from "../theme";
import { SPRING, picture } from "./flow.web";

export type Turning = { before: () => (from: 1 | -1) => void };
const SidesContext = createContext<Turning | null>(null);
export const SidesProvider = SidesContext.Provider;

class Tells extends React.Component<{ at: number; sides: Turning }> {
  getSnapshotBeforeUpdate(was: { at: number }) { return was.at === this.props.at ? null : this.props.sides.before(); }
  componentDidUpdate(was: { at: number }, _: unknown, go: ReturnType<Turning["before"]> | null) { go?.(this.props.at < was.at ? 1 : -1); }
  render() { return null; }
}
export function AtSide({ at }: { at: number }) {
  const sides = useContext(SidesContext);
  return sides ? <Tells at={at} sides={sides} /> : null;
}

const MS = 380;
class Side extends React.Component<{ still: boolean; turning: React.RefObject<Turning | null>; children: React.ReactNode }> {
  private page = React.createRef<React.ComponentRef<typeof View>>();
  private left: HTMLElement[] = [];
  private run?: Animation;
  componentDidMount() { this.props.turning.current = { before: this.before }; }
  componentWillUnmount() { this.props.turning.current = null; this.over(); }
  private over = () => {
    const page = this.page.current as unknown as HTMLElement | null;
    for (const one of this.left) one.remove();
    this.left = [];
    this.run = undefined;
    if (page) delete page.dataset.own;
  };
  private before = () => {
    const page = this.page.current as unknown as HTMLElement | null, host = page?.parentElement;
    if (this.props.still || !page || !host || !page.offsetWidth || document.hidden) return () => {};
    const at = (el: HTMLElement) => parseFloat(getComputedStyle(el).translate) || 0, here = at(page), wide = host.offsetWidth, was = this.left.map((el) => [el, at(el)] as const), old = picture(page);
    return (from: 1 | -1) => {
      if (this.run) { this.run.onfinish = null; this.run.cancel(); }
      // For the page it is one thing while it turns: nothing in it is looked for on its own.
      page.dataset.own = "";
      old.show(host);
      this.left = [...was.map(([el]) => el), old.node];
      const go = (el: HTMLElement, x: number, to: number) => el.animate([{ translate: `${x}px 0px` }, { translate: `${to}px 0px` }], { duration: MS, easing: SPRING, fill: el === page ? "none" : "forwards" });
      // All of them lie in one row: he may ask for the next before this one stands.
      const by = -here - from * wide;
      for (const [el, x] of [...was, [old.node, here] as const]) { el.getAnimations().forEach((one) => one.cancel()); go(el, x, x + by); }
      this.run = go(page, here + from * wide, 0);
      this.run.onfinish = this.over;
    };
  };
  render() { return <View ref={this.page} style={{ flex: 1, minHeight: 0 }}>{this.props.children}</View>; }
}
export const Sides = ({ turning, children }: { turning: React.RefObject<Turning | null>; children: React.ReactNode }) => <Side still={useReduceMotion()} turning={turning}>{children}</Side>;
