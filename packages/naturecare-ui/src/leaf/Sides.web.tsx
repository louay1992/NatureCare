// The parts of a page lie beside each other, in the order of their names: the one he asks for comes in from its own side, and the one he leaves goes
// out on the other. The one that leaves is a picture of the page as it stood; both are moved by the browser, off the app's own thread.
import React, { createContext, useContext } from "react";
import { View } from "react-native";
import { useReduceMotion } from "../theme";
import { SPRING, picture } from "./flow.web";
/** A piece that fills its page; it never turns into one as tall as its content. */
const WHOLE = { flex: 1, minHeight: 0 } as const;

type Left = { old: ReturnType<typeof picture> | null; here: number; was: (readonly [HTMLElement, number])[] };
export type Turning = { before: () => (from: 1 | -1) => void; take?: () => Left | null; turn?: (left: Left, from: 1 | -1) => void };
/** Parts of one place that are pages of their own (SideGroup): the page that stands now, what was still on its way when it was replaced, and
 *  where the light under the names stood. */
export type Names = { widths: Record<string, number>; x?: number; w?: number };
export type Group = { sides: Map<string, Turning>; mid: Map<string, Left>; taken: boolean; names: Names | null };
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
export function AtSide({ at }: { at: number }) {
  const sides = useContext(SidesContext), group = useNames();
  return sides && !group ? <Tells at={at} sides={sides} /> : null;
}

const MS = 380;
const standsAt = (el: HTMLElement) => parseFloat(getComputedStyle(el).translate) || 0;
class Side extends React.Component<{ still: boolean; group: Group | null; part: string; fit?: boolean; turning?: React.RefObject<Turning | null>; children: React.ReactNode }> {
  private page = React.createRef<React.ComponentRef<typeof View>>();
  private left: HTMLElement[] = [];
  private run?: Animation;
  componentDidMount() {
    const { turning, group, part } = this.props, me: Turning = { before: this.before, take: this.take, turn: this.turn };
    if (turning) turning.current = me;
    if (!group) return;
    group.sides.set(part, me);
    // The page before this one was still on its way in: this one goes on from there.
    const mid = group.mid.get(part);
    group.mid.delete(part);
    if (mid && !group.taken) this.slide(mid, -mid.here);
  }
  componentWillUnmount() {
    const { turning, group, part } = this.props, page = this.page.current as unknown as HTMLElement | null;
    if (turning) turning.current = null;
    if (group) { group.sides.delete(part); if (this.run && page) group.mid.set(part, { old: null, here: standsAt(page), was: this.left.map((el) => [el, standsAt(el)] as const) }); }
    this.over();
  }
  private over = () => {
    const page = this.page.current as unknown as HTMLElement | null;
    for (const one of this.left) one.remove();
    this.left = [];
    this.run = undefined;
    if (page) delete page.dataset.own;
  };
  /** The page as it stands, before it is drawn anew. */
  private take = (): Left | null => {
    const page = this.page.current as unknown as HTMLElement | null, host = page?.parentElement;
    if (this.props.still || !page || !host || !page.offsetWidth || document.hidden) return null;
    return { old: picture(page), here: standsAt(page), was: this.left.map((el) => [el, standsAt(el)] as const) };
  };
  private turn = (left: Left, from: 1 | -1) => {
    const wide = (this.page.current as unknown as HTMLElement | null)?.parentElement?.offsetWidth ?? 0;
    // All of them lie in one row: he may ask for the next before this one stands.
    if (wide && !this.props.still) this.slide(left, -left.here - from * wide);
  };
  private slide({ old, here, was }: Left, by: number) {
    const page = this.page.current as unknown as HTMLElement | null, host = page?.parentElement;
    if (!page || !host) return;
    if (this.run) { this.run.onfinish = null; this.run.cancel(); }
    // For the page it is one thing while it turns: nothing in it is looked for on its own.
    page.dataset.own = "";
    for (const [el] of was) if (el.parentElement !== host) host.append(el);
    old?.show(host);
    const row = old ? [...was, [old.node, here] as const] : was;
    this.left = row.map(([el]) => el);
    const go = (el: HTMLElement, x: number, to: number) => el.animate([{ translate: `${x}px 0px` }, { translate: `${to}px 0px` }], { duration: MS, easing: SPRING, fill: el === page ? "none" : "forwards" });
    for (const [el, x] of row) { el.getAnimations().forEach((one) => one.cancel()); go(el, x, x + by); }
    this.run = go(page, old ? -by : here, 0);
    this.run.onfinish = this.over;
  }
  private before = () => { const left = this.take(); return (from: 1 | -1) => { if (left) this.turn(left, from); }; };
  render() { return <View ref={this.page} style={this.props.fit ? null : WHOLE}>{this.props.children}</View>; }
}
type SidesProps = { /** Turned by the names of this page. */ turning?: React.RefObject<Turning | null>; /** Turned with the page, among the pages of a SideGroup; `part`: which piece of it. */ group?: Group | null; part?: string; /** As tall as what is in it. */ fit?: boolean; children: React.ReactNode };
export const Sides = ({ group = null, part = "", ...props }: SidesProps) => <Side still={useReduceMotion()} group={group} part={part} {...props} />;

/** Pages that are the parts of one place: the next one comes in beside the one he leaves, though it is another page. `at`: which one, from the right. */
export class SideGroup extends React.Component<{ at: number; children: React.ReactNode }> {
  private group: Group = { sides: new Map(), mid: new Map(), taken: false, names: null };
  getSnapshotBeforeUpdate(was: { at: number }) {
    const turns = was.at !== this.props.at && was.at >= 0 && this.props.at >= 0;
    this.group.taken = turns;
    return turns ? new Map([...this.group.sides].map(([part, side]) => [part, side.take?.() ?? null])) : null;
  }
  componentDidUpdate(was: { at: number }, _: unknown, left: Map<string, Left | null> | null) {
    this.group.taken = false;
    this.group.mid.clear();
    left?.forEach((one, part) => { if (one) this.group.sides.get(part)?.turn?.(one, this.props.at < was.at ? 1 : -1); });
  }
  render() { return <GroupContext.Provider value={this.group}>{this.props.children}</GroupContext.Provider>; }
}
