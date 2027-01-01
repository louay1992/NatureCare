// The orders of one area under its name. The name stays at the top while its orders pass; pressed, they fold away under it and their numbers
// stay in sight as a fan of small leaves. The fold is a curtain drawn from the foot: the lines stay where they are and what follows comes up.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";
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

export type FanLeaf = { no: string | number; tone: NumberTone };
/** The numbers of a folded area, the first customer first. */
function Fan({ leaves }: { leaves: FanLeaf[] }) {
  const c = useLeaf(), { width } = useRoom(), letters = useLetters(), most = width < 345 || letters > 1.25 ? 2 : width < 385 ? 3 : 4, shown = leaves.length > most + 1 ? leaves.slice(0, most) : leaves, more = leaves.length - shown.length;
  const one = (key: string | number, text: string, ground: string, ink: string, n: number) => (
    <View key={key} style={{ minWidth: 36, height: 32, paddingHorizontal: 5, marginRight: n ? -5 : 0, alignItems: "center", justifyContent: "center", backgroundColor: ground, borderRadius: 13, borderBottomLeftRadius: 4, boxShadow: `0px 0px 0px 2.5px ${c.bg}` }}>
      <L selectable={false} size={more && key === "more" ? 13 : 15} weight={700} color={ink} maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ writingDirection: "ltr", lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{text}</L>
    </View>
  );
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={rtlRow}>
      {shown.map((leaf, n) => { const { ground, ink } = stubInk(c, leaf.tone); return one(leaf.no, String(leaf.no), ground, ink, n); })}
      {more > 0 && one("more", `${more}+`, c.wash, c.muted, 1)}
    </View>
  );
}

export function AreaHead({ name, note, amount, open = true, folds = true, fan, label, onPress, onLongPress, onHeld, testID }: {
  name: string; note: string; /** What he collects there, without its currency. */ amount?: string; open?: boolean; /** It opens and closes. */ folds?: boolean; fan?: FanLeaf[]; label: string; onPress?: () => void; onLongPress?: () => void; onHeld?: () => void; testID?: string;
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
      {!open && !!fan?.length && <Fan leaves={fan} />}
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
      <View style={folding ? { position: "absolute", top: 0, left: 0, right: 0 } : undefined} onLayout={(event) => { const next = event.nativeEvent.layout.height; if (Math.abs(next - high) > 0.5) setHigh(next); }}>{children}</View>
    </Animated.View>
  );
}
