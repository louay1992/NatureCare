// The orders of one area under its name. The name stays at the top while its orders pass; pressed, they fold away under it and their numbers
// stay in sight as a fan of small leaves. The fold is a curtain drawn from the foot: the lines stay where they are and what follows comes up.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Easing, View, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { rtlRow } from "../internal";
import { useReduceMotion } from "../theme";
import { useLeaf } from "./colors";
import { useRoom } from "./frame";
import { stubInk, type NumberTone } from "./Numbers";
import { Lit, Rise, useRise } from "./press";
import { settled } from "./spring";
import { L, LeafIcon, useLetters } from "./text";
import { leafOn } from "./Travel";

export type FanLeaf = { /** Its order: its number in the line walks up to the name. */ id?: string; no: string | number; tone: NumberTone };
type Way = { dx: number; dy: number; k: number } | null;
/** The numbers of a folded area, the first customer first. `folding`: the area is folding now, from 1 to 0, and they come up from their lines. */
function Fan({ leaves, folding, opens }: { leaves: FanLeaf[]; folding?: Animated.Value | null; /** It unfolds: the lines are not in their places yet, so the numbers go out where they stand. */ opens?: boolean }) {
  const nodes = useRef(new Map<string | number, React.ComponentRef<typeof View>>()).current, [ways, setWays] = useState<Map<string | number, Way> | null>(null), ids = useRef<string[]>([]), opening = useRef(opens);
  useLayoutEffect(() => { ids.current = leaves.flatMap((leaf) => leaf.id ?? []); opening.current = opens; });
  useLayoutEffect(() => {
    if (!folding) { setWays(null); return; }
    const found = new Map<string | number, Way>(), away: (() => void)[] = [];
    for (const [key, node] of nodes) {
      const line = !opening.current && typeof key === "string" && ids.current.includes(key) ? leafOn(key) : null, box = node.getBoundingClientRect?.();
      if (!line || !box?.width) { found.set(key, null); continue; }
      found.set(key, { dx: line.box.x + line.box.width / 2 - box.x - box.width / 2, dy: line.box.y + line.box.height / 2 - box.y - box.height / 2, k: line.box.width / box.width });
      line.hide(true);
      away.push(() => line.hide(false));
    }
    setWays(found);
    return () => away.forEach((back) => back());
  }, [folding, nodes]);
  const walks = (key: string | number): StyleProp<ViewStyle> => {
    const way = ways?.get(key);
    if (!folding || !ways || way === undefined) return null;
    if (!way) return { opacity: folding.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }) as never };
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

export function AreaHead({ name, note, amount, open = true, folds = true, fan, folding, label, onPress, onLongPress, onHeld, testID }: {
  name: string; note: string; /** What he collects there, without its currency. */ amount?: string; open?: boolean; /** It opens and closes. */ folds?: boolean; fan?: FanLeaf[]; /** It is folding or unfolding now. */ folding?: Animated.Value | null; label: string; onPress?: () => void; onLongPress?: () => void; onHeld?: () => void; testID?: string;
}) {
  const rise = useRise(), c = useLeaf(), reduced = useReduceMotion(), [turn] = useState(() => new Animated.Value(open ? 1 : 0)), letters = useLetters(), slim = useRoom().width < 345 || letters > 1.25;
  useEffect(() => {
    const run = Animated.timing(turn, { toValue: open ? 1 : 0, duration: reduced ? 0 : 320, easing: settled, useNativeDriver: native });
    return landRun(run, () => turn.setValue(open ? 1 : 0), 320);
  }, [open, reduced, turn]);
  const words = (
    <>
      <View style={[rtlRow, { flex: 1, minWidth: 0, alignItems: "baseline", flexWrap: "wrap", columnGap: 9 }]}>
        <L accessibilityRole={folds ? undefined : "header"} size={20} weight={800} style={{ flexShrink: 1 }}>{name}</L>
        <L size={14} color={c.muted}>{note}</L>
        {!open && !!amount && slim && <L size={16} weight={600} color={c.muted}>{amount}</L>}
      </View>
      {(!open || (!!folding && !slim)) && !!fan?.length && <Fan leaves={fan} folding={folding} opens={open} />}
      {!!amount && (open || !slim) && <L size={16} weight={600} color={c.muted} style={{ fontVariant: ["tabular-nums"] }}>{amount}</L>}
      {folds && <Animated.View style={{ width: 28, height: 28, marginLeft: -4, alignItems: "center", justifyContent: "center", transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}><LeafIcon name="chev" size={20} color={c.field} /></Animated.View>}
    </>
  );
  const box = { ...rtlRow, gap: 10, minHeight: folds ? 64 : 48, paddingVertical: 4 } as const;
  if (!folds) return <View testID={testID} accessible accessibilityRole="header" accessibilityLabel={label} style={box}>{words}</View>;
  return <Rise by={rise}><Lit testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={onPress} onLongPress={onLongPress} onHeld={onHeld} rise={rise} delayLongPress={400} style={box}>{words}</Lit></Rise>;
}

/** So many lines of an area are seen folding; what lies below them is out of the picture. */
const SEEN = 8, FOLD = 440;
export type Folding = { key: string; value: Animated.Value };
/** One area at a time folds or unfolds; a second press turns it round from where it stands. `done` runs when the lines may leave the list. */
export function useFolding() {
  const reduced = useReduceMotion(), [now, setNow] = useState<Folding | null>(null), stop = useRef<(() => void) | null>(null), going = useRef<{ key: string; value: Animated.Value; done: () => void } | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const fold = useCallback((key: string, open: boolean, done: () => void) => {
    stop.current?.(); stop.current = null;
    if (going.current && going.current.key !== key) going.current.done();
    if (reduced) { going.current = null; setNow(null); done(); return; }
    const value = going.current?.key === key ? going.current.value : new Animated.Value(open ? 0 : 1);
    going.current = { key, value, done };
    setNow((was) => (was?.key === key && was.value === value ? was : { key, value }));
    stop.current = landRun(Animated.timing(value, { toValue: open ? 1 : 0, duration: FOLD, easing: settled, useNativeDriver: false }), () => { stop.current = null; going.current = null; setNow(null); done(); }, FOLD);
  }, [reduced]);
  return { now, fold };
}

/** One line of an area that may be folding: it is as high as it stands until then. */
export function FoldCell({ folding, at, of, children }: { folding: Animated.Value | null; /** Its place in the area. */ at: number; of: number; children: React.ReactNode }) {
  const [high, setHigh] = useState(0), all = Math.min(SEEN, Math.max(1, of)), n = Math.min(at, all - 1);
  const height = folding ? folding.interpolate({ inputRange: [n / all, (n + 1) / all], outputRange: [0, high], extrapolate: "clamp", easing: Easing.linear }) : undefined;
  return (
    <Animated.View style={folding ? { height, overflow: "hidden" } : undefined}>
      <Animated.View style={folding ? { position: "absolute", top: 0, left: 0, right: 0, opacity: folding.interpolate({ inputRange: [0.3, 0.9], outputRange: [0, 1], extrapolate: "clamp" }) } : undefined} onLayout={(event) => { const next = event.nativeEvent.layout.height; if (Math.abs(next - high) > 0.5) setHigh(next); }}>{children}</Animated.View>
    </Animated.View>
  );
}
