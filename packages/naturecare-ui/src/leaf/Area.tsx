// The orders of one area under its name. The name stays at the top while its orders pass; pressed, they fold away under it and their numbers
// stay in sight as a fan of small leaves. The fold is a curtain drawn from the foot: the lines stay where they are and what follows comes up.
// Between the two each number walks its own way: down from the name to its line while the line unrolls under it, and up again.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Easing, View, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { rtlRow } from "../internal";
import { useReduceMotion } from "../theme";
import { folds } from "./flow";
import { useLeaf } from "./colors";
import { useRoom } from "./frame";
import { stubInk, type NumberTone } from "./Numbers";
import { Lit, Rise, useRise } from "./press";
import { settled } from "./spring";
import { L, LeafIcon, useLetters } from "./text";
import { leafOn } from "./Travel";

export type FanLeaf = { /** Its order: its number in the line walks up to the name. */ id?: string; no: string | number; tone: NumberTone };
type Way = { dx: number; dy: number; k: number } | null;
type Cell = { id?: string; top: () => number | null; high: number };
/** What takes part in one fold: its lines by their place, and the numbers and words that set out once all of them stand on the page. */
type Stage = { cells: Map<number, Cell>; out: Set<() => void> };
const stages = new WeakMap<Animated.Value, Stage>();
const stageOf = (value: Animated.Value) => { const known = stages.get(value); if (known) return known; const made: Stage = { cells: new Map(), out: new Set() }; stages.set(value, made); return made; };
/** Where something at `y` in a line will be once its area stands open, however far it is folded now. */
function unfolded({ cells }: Stage, id: string, y: number) {
  const mine = [...cells].find(([, cell]) => cell.id === id), first = cells.get(0)?.top(), top = mine?.[1].top();
  if (!mine || first == null || top == null) return null;
  return y - top + first + [...cells].reduce((sum, [n, cell]) => (n < mine[0] ? sum + cell.high : sum), 0);
}

/** The numbers of a folded area, the first customer first. `folding`: from 0, where they stand beside the name, to 1, where each is on its line. */
function Fan({ leaves, folding }: { leaves: FanLeaf[]; folding?: Animated.Value | null }) {
  const nodes = useRef(new Map<string | number, React.ComponentRef<typeof View>>()).current, [ways, setWays] = useState<Map<string | number, Way> | null>(null), ids = useRef<string[]>([]);
  useLayoutEffect(() => { ids.current = leaves.flatMap((leaf) => leaf.id ?? []); });
  useLayoutEffect(() => {
    if (!folding) { setWays(null); return; }
    const stage = stageOf(folding), away: (() => void)[] = [];
    // Asked when every line of the area is on the page: until then there is nowhere to go.
    const out = () => {
      const found = new Map<string | number, Way>();
      for (const [key, node] of nodes) {
        const line = typeof key === "string" && ids.current.includes(key) ? leafOn(key) : null, box = node.getBoundingClientRect?.(), y = line && unfolded(stage, key as string, line.box.y);
        if (!line || !box?.width || y === null) { found.set(key, null); continue; }
        found.set(key, { dx: line.box.x + line.box.width / 2 - box.x - box.width / 2, dy: y + line.box.height / 2 - box.y - box.height / 2, k: line.box.width / box.width });
        line.hide(true);
        away.push(() => line.hide(false));
      }
      setWays(found);
    };
    stage.out.add(out);
    return () => { stage.out.delete(out); away.forEach((back) => back()); };
  }, [folding, nodes]);
  const walks = (key: string | number): StyleProp<ViewStyle> => {
    const way = ways?.get(key);
    if (!folding || !ways || way === undefined) return null;
    if (!way) return { opacity: folding.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 0, 0] }) as never };
    const from = (rest: number, set: number) => folding.interpolate({ inputRange: [0, 1], outputRange: [rest, set] }) as never;
    return { transform: [{ translateX: from(0, way.dx) }, { translateY: from(0, way.dy) }, { scale: from(1, way.k) }] };
  };
  const c = useLeaf(), { width } = useRoom(), letters = useLetters(), most = width < 345 || letters > 1.25 ? 2 : width < 385 ? 3 : 4, shown = leaves.length > most + 1 ? leaves.slice(0, most) : leaves, more = leaves.length - shown.length;
  const one = (key: string | number, text: string, ground: string, ink: string, n: number) => (
    <Animated.View key={key} ref={(node) => { if (node) nodes.set(key, node as never); else nodes.delete(key); }} style={[{ minWidth: 36, height: 32, paddingHorizontal: 5, marginRight: n ? -5 : 0, alignItems: "center", justifyContent: "center", backgroundColor: ground, borderRadius: 13, borderBottomLeftRadius: 4, boxShadow: `0px 0px 0px 2.5px ${c.bg}` }, walks(key)]}>
      <L selectable={false} size={more && key === "more" ? 13 : 15} weight={700} color={ink} maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ writingDirection: "ltr", lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{text}</L>
    </Animated.View>
  );
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={rtlRow}>
      {shown.map((leaf, n) => { const { ground, ink } = stubInk(c, leaf.tone); return one(leaf.id ?? leaf.no, String(leaf.no), ground, ink, n); })}
      {more > 0 && one("more", `${more}+`, c.wash, c.muted, 1)}
    </View>
  );
}

/** A word of the heading. Folded, the numbers take their room beside the name, so it stands elsewhere: it walks between its two places. */
class Word extends React.Component<{ open: boolean; folding: Animated.Value | null; /** It passes under the name: down first, then aside. */ under?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }, { way: { x: number; y: number } | null }> {
  state: { way: { x: number; y: number } | null } = { way: null };
  private node = React.createRef<React.ComponentRef<typeof View>>();
  private box = () => this.node.current?.getBoundingClientRect?.() ?? null;
  getSnapshotBeforeUpdate(was: { open: boolean; folding: Animated.Value | null }) { return was.open !== this.props.open && !was.folding && this.props.folding ? this.box() : null; }
  componentDidUpdate(was: { folding: Animated.Value | null }, _: unknown, stood: ReturnType<Word["box"]>) {
    const { folding, open } = this.props;
    if (!folding) { if (was.folding && this.state.way) this.setState({ way: null }); return; }
    const stands = stood && this.box();
    if (!stood?.width || !stands?.width) return;
    // Arabic words begin at their right edge. Written as the way from the open heading to the folded one, whichever of them he comes from.
    const turn = open ? 1 : -1, x = (stood.x + stood.width - stands.x - stands.width) * turn, y = (stood.y - stands.y) * turn;
    if (Math.abs(x) + Math.abs(y) > 1) this.setState({ way: { x, y } });
  }
  render() {
    const { open, folding, under, style, children } = this.props, { way } = this.state, from = (far: number, inputRange: number[]) => folding!.interpolate({ inputRange, outputRange: open ? [far, 0] : [0, -far], extrapolate: "clamp" });
    return <Animated.View ref={this.node as never} style={[style, folding && way ? { transform: [{ translateX: from(way.x, under ? [0, 0.7] : [0, 1]) }, { translateY: from(way.y, under ? [0.4, 1] : [0, 1]) }] } : undefined]}>{children}</Animated.View>;
  }
}

export function AreaHead({ name, note, amount, open = true, folds = true, fan, folding, label, onPress, onLongPress, onHeld, testID }: {
  name: string; note: string; /** What he collects there, without its currency. */ amount?: string; open?: boolean; /** It opens and closes. */ folds?: boolean; fan?: FanLeaf[]; /** It is folding or unfolding now. */ folding?: Animated.Value | null; label: string; onPress?: () => void; onLongPress?: () => void; onHeld?: () => void; testID?: string;
}) {
  const rise = useRise(), c = useLeaf(), reduced = useReduceMotion(), [turn] = useState(() => new Animated.Value(open ? 1 : 0)), letters = useLetters(), slim = useRoom().width < 345 || letters > 1.25;
  useEffect(() => {
    const run = Animated.timing(turn, { toValue: open ? 1 : 0, duration: reduced ? 0 : 320, easing: settled, useNativeDriver: native });
    return landRun(run, () => turn.setValue(open ? 1 : 0), 320);
  }, [open, reduced, turn]);
  const sum = (beside: boolean) => <Word open={open} folding={folding ?? null}><Animated.View style={slim && folding ? { opacity: folding.interpolate({ inputRange: [0, 1], outputRange: beside ? [0, 1] : [1, 0] }) } : undefined}><L size={16} weight={600} color={c.muted} style={{ fontVariant: ["tabular-nums"] }}>{amount}</L></Animated.View></Word>;
  // Once the area opens the numbers have no room of their own any more: they lie where they stood until each has gone to its line.
  const numbers = (!open || !!folding) && !!fan?.length && <View key="fan" pointerEvents="none" style={open ? { width: 0, height: 32, marginRight: -10, zIndex: 1 } : undefined}><View style={open ? { position: "absolute", left: 0, top: 0 } : undefined}><Fan leaves={fan} folding={folding} /></View></View>;
  const words = (
    <>
      <View style={[rtlRow, { flex: 1, minWidth: 0, alignItems: "baseline", flexWrap: "wrap", columnGap: 9 }]}>
        <Word open={open} folding={folding ?? null} style={{ flexShrink: 1 }}><L accessibilityRole={folds ? undefined : "header"} size={20} weight={800}>{name}</L></Word>
        <Word under open={open} folding={folding ?? null}><L size={14} color={c.muted}>{note}</L></Word>
        {!open && !!amount && slim && sum(false)}
      </View>
      {!slim && numbers}
      {!!amount && (open || !slim) && sum(true)}
      {slim && numbers}
      {folds && <Animated.View style={{ width: 28, height: 28, marginLeft: -4, alignItems: "center", justifyContent: "center", transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}><LeafIcon name="chev" size={20} color={c.field} /></Animated.View>}
    </>
  );
  const box = { ...rtlRow, gap: 10, minHeight: folds ? 64 : 48, paddingVertical: 4 } as const;
  if (!folds) return <View testID={testID} accessible accessibilityRole="header" accessibilityLabel={label} style={box}>{words}</View>;
  return <Rise by={rise}><Lit testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={onPress} onLongPress={onLongPress} onHeld={onHeld} rise={rise} delayLongPress={400} style={box}>{words}</Lit></Rise>;
}

/** So many lines of an area are seen folding; what lies below them is out of the picture. */
export const FOLD_SEEN = 8;
const FOLD = 440;
export type Folding = { key: string; value: Animated.Value };
/** One area at a time folds or unfolds; a second press turns it round from where it stands. `done` runs when the lines may leave the list. */
export function useFolding() {
  const reduced = useReduceMotion(), [now, setNow] = useState<Folding | null>(null), stop = useRef<(() => void) | null>(null), going = useRef<{ key: string; value: Animated.Value; open: boolean; done: () => void } | null>(null);
  const run = useCallback(() => {
    const { value, open, done } = going.current!;
    stop.current = landRun(Animated.timing(value, { toValue: open ? 1 : 0, duration: FOLD, easing: settled, useNativeDriver: false, isInteraction: false }), () => { stop.current = null; going.current = null; setNow(null); done(); }, FOLD);
  }, []);
  // The page has just drawn every line of the area, and nothing of it has been seen yet: the numbers find their ways, and all sets out together.
  useLayoutEffect(() => {
    if (!now || going.current?.value !== now.value || stop.current) return;
    for (const out of [...stageOf(now.value).out]) out();
    run();
  }, [now, run]);
  useEffect(() => () => { stop.current?.(); going.current?.done(); }, []);
  const fold = useCallback((key: string, open: boolean, done: () => void) => {
    stop.current?.(); stop.current = null;
    const was = going.current;
    if (was && was.key !== key) was.done();
    if (reduced) { going.current = null; setNow(null); done(); return; }
    if (was?.key === key) { going.current = { ...was, open, done }; run(); return; }
    const value = new Animated.Value(open ? 0 : 1);
    going.current = { key, value, open, done };
    setNow({ key, value });
  }, [reduced, run]);
  return { now, fold };
}

/** One line of an area that may be folding: it is as high as it stands until then. */
export function FoldCell({ folding, at, of, id, children }: { folding: Animated.Value | null; /** Its place in the area. */ at: number; of: number; /** The order of this line: its number comes down to it. */ id?: string; children: React.ReactNode }) {
  const [high, setHigh] = useState(0), all = Math.min(FOLD_SEEN, Math.max(1, of)), n = Math.min(at, all - 1), cell = useRef<React.ComponentRef<typeof View>>(null), line = useRef<React.ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    if (!folding) return;
    // Known before the first frame: a line that has just come into the list has not been measured yet.
    const tall = line.current?.getBoundingClientRect?.().height ?? 0, { cells } = stageOf(folding), mine: Cell = { id, top: () => cell.current?.getBoundingClientRect?.().y ?? null, high: tall };
    cells.set(at, mine);
    if (tall) setHigh((was) => (Math.abs(was - tall) > 0.5 ? tall : was));
    return () => { if (cells.get(at) === mine) cells.delete(at); };
  }, [folding, at, id]);
  const height = folding ? folding.interpolate({ inputRange: [n / all, (n + 1) / all], outputRange: [0, high], extrapolate: "clamp", easing: Easing.linear }) : undefined;
  return (
    <Animated.View {...(folding ? folds : null)} ref={cell as never} style={folding ? { height, overflow: "hidden" } : undefined}>
      <Animated.View ref={line as never} style={folding ? { position: "absolute", top: 0, left: 0, right: 0, opacity: folding.interpolate({ inputRange: [0.25, 0.8], outputRange: [0, 1], extrapolate: "clamp" }) } : undefined}>{children}</Animated.View>
    </Animated.View>
  );
}
