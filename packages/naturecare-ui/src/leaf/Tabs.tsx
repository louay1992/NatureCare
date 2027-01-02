// Parts of one place. `Segments`: two to four short names on one track, and a piece of paper slides under the chosen one. `Strip`: the
// places of a page, side by side, that run past the edge when they are many; on the green leaf the chosen one is a dark well.
// The light under the choice is a spring (it answers in 360 ms and never swings past), so a second tap takes it from where it is.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { rtlRow } from "../internal";
import { native } from "../motion";
import { useReduceMotion } from "../theme";
import { fromRight } from "./bar";
import { calm } from "./calm";
import { lift, mix, useLeaf } from "./colors";
import { useRoom } from "./frame";
import { useDew } from "./Ground";
import { useOnGround, type Segment } from "./Rows";
import { PANEL, isBig, leaf } from "./shape";
import { besideTools, widthOf } from "./figures";
import { AtSide, useNames } from "./Sides";
import { springOf } from "./spring";
import { L, useLetters } from "./text";

/** Follows the box of the chosen part, from wherever it is. */
function useFollow(box: { x: number; width: number } | undefined, start?: { x?: number; w?: number } | null) {
  const reduced = useReduceMotion(), [x] = useState(() => new Animated.Value(start?.x ?? 0)), [w] = useState(() => new Animated.Value(start?.w ?? 0)), placed = useRef(!!start?.w);
  const left = box?.x, width = box?.width;
  useEffect(() => {
    if (left === undefined || width === undefined) return;
    if (reduced || !placed.current) { x.stopAnimation(); w.stopAnimation(); x.setValue(left); w.setValue(width); placed.current = true; return; }
    // One clock for both: the width cannot run on the native driver, so neither does.
    const run = Animated.parallel([Animated.spring(x, { toValue: left, ...springOf("choice"), useNativeDriver: false }), Animated.spring(w, { toValue: width, ...springOf("choice"), useNativeDriver: false })]);
    run.start();
    return () => run.stop();
  }, [left, width, reduced, x, w]);
  return { x, w };
}

function CountAfter({ n, color }: { n: number; color: string }) {
  return <L weight={700} color={color} allowFontScaling={false} style={{ flexShrink: 0 }}>{n > 999 ? "999+" : n}</L>;
}

export function Segments<K extends string>({ items, value, onChange, label, role = "tab", disabled, style, testID }: {
  items: Segment<K>[]; value: K; onChange: (key: K) => void; label?: string; role?: "tab" | "radio"; disabled?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const c = useLeaf(), ground = useOnGround(), reduced = useReduceMotion(), letters = useLetters(), big = isBig(letters);
  const [width, setWidth] = useState(0);
  // A question he has not answered yet: no part is raised.
  const found = items.findIndex((item) => item.key === value), index = Math.max(0, found), slot = width / Math.max(1, items.length);
  const at = useRef(new Animated.Value(0)).current, placed = useRef(false);
  const to = slot * (items.length - 1 - index);
  useEffect(() => {
    if (!slot) return;
    if (found < 0) { placed.current = false; return; }
    if (reduced || !placed.current) { at.stopAnimation(); at.setValue(to); placed.current = true; return; }
    const run = Animated.spring(at, { toValue: to, ...springOf("choice"), useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [to, slot, reduced, at, found]);
  // A picture stands over its name. A count goes under its word in large letters, and wherever the word would break beside it.
  const led = items.some((item) => item.lead), widest = (name: string) => Math.max(...(name.length <= 9 ? [name] : name.split(" ")).map(widthOf));
  const breaks = (item: Segment<K>) => item.count != null && !!slot && widest(item.label) * 13 * letters + 34 > slot;
  const tall = led || (items.length >= 3 && items.some((item) => (big && item.count != null) || breaks(item)));
  // A word is never broken: where the letters are large the names are drawn at the size that keeps the longest one whole.
  const most = slot && slot < 76 ? 13 : 15, longest = Math.max(...items.flatMap((item) => item.label.split(" ")).map(widthOf)) * 1.12,
    size = slot ? Math.max(9, Math.min(most, Math.floor((slot - (slot < 76 ? 6 : 14)) / (longest * letters)))) : most;
  return (
    <View testID={testID} accessibilityRole={role === "radio" ? "radiogroup" : "tablist"} accessibilityLabel={label} onLayout={(event) => setWidth(event.nativeEvent.layout.width - 8)}
      style={[rtlRow, { padding: 4, backgroundColor: ground ? mix(c.tint, c.wash, 0.7) : c.wash }, leaf("track"), style]}>
      {width > 0 && found >= 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 4, bottom: 4, left: 4, width: slot, backgroundColor: c.paper, boxShadow: lift(c), transform: [{ translateX: at }] }, leaf("key")]} />}
      {items.map((item) => {
        const on = item.key === value;
        return (
          <Pressable key={item.key} testID={item.testID} disabled={disabled || item.disabled} accessibilityRole={role} accessibilityLabel={item.name ?? item.label} onPress={() => { if (!on) onChange(item.key); }}
            {...(role === "radio" ? { "aria-checked": on, accessibilityState: { checked: on, disabled: !!(disabled || item.disabled) } } : { "aria-selected": on, accessibilityState: { selected: on, disabled: !!(disabled || item.disabled) } })}
            style={({ pressed }) => [{ flex: 1, minWidth: 0, minHeight: tall ? 58 : 48, alignItems: "center", justifyContent: "center", gap: tall ? 0 : 6, flexDirection: tall ? "column" : "row-reverse", paddingHorizontal: slot && slot < 76 ? 2 : 6,
              backgroundColor: pressed && !on ? c.pressed : "transparent", opacity: item.disabled ? 0.45 : 1 }, leaf("key")]}>
            {item.lead?.(on ? c.primary : c.muted)}
            {/* Not selectable: a quick double tap on the web would otherwise highlight the word. */}
            <L center selectable={false} numberOfLines={2} size={size} weight={on ? 700 : 400} color={on ? c.primary : c.muted} style={{ lineHeight: undefined }}>{item.label}</L>
            {item.count != null && <CountAfter n={item.count} color={c.primary} />}
          </Pressable>
        );
      })}
    </View>
  );
}

function Names<K extends string>({ items, value, onChange, onLeaf, end, label, edge, inset = 18, fit, style, testID }: {
  items: Segment<K>[]; value: K; onChange: (key: K) => void; /** Stands on the green leaf. */ onLeaf?: boolean; end?: React.ReactNode; label?: string;
  /** What stands behind it, for the edges where more is hidden. */ edge?: string; /** The page's margin, which it runs through. */ inset?: number; /** Each name as wide as it is, from the right: beside a page's tools. */ fit?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const c = useLeaf(), dew = useDew(), scroll = useRef<React.ElementRef<typeof ScrollView>>(null), view = useRef(0), full = useRef(0), offset = useRef(0);
  const group = useNames(), [widths, setWidths] = useState<Record<string, number>>(() => group?.names?.widths ?? {}), [span, setSpan] = useState(0);
  const [more, setMore] = useState({ left: false, right: false });
  const many = items.length + (end ? 1 : 0) >= 4, gap = many ? 2 : 4, at = items.findIndex((item) => item.key === value), width = widths[value], right = fromRight(items.map((item) => widths[item.key]), at, inset, gap);
  const chosen = right !== undefined && width !== undefined, [start] = useState(() => group?.names), follow = useFollow(chosen ? { x: right, width } : undefined, start);
  // The names of the next page begin where these stand.
  useEffect(() => { if (group && right !== undefined && width !== undefined) group.names = { widths, x: right, w: width }; }, [group, widths, right, width]);
  const wide = useRoom().width, tight = wide <= 374, letters = useLetters();
  const usual = { size: many ? 15 : 16, air: many ? (tight ? 8 : 10) : tight ? 11 : 14 }, { size, air } = fit ? besideTools(items.map((item) => item.label), wide, letters, usual.air) : usual;
  const measure = () => {
    const past = full.current - view.current, next = { left: past > 4 && offset.current > 4, right: past > 4 && offset.current < past - 4 };
    setMore((was) => (was.left === next.left && was.right === next.right ? was : next));
  };
  // The chosen name is always in view, with a little of its neighbour.
  useEffect(() => {
    if (right === undefined || width === undefined || !view.current || span <= view.current) return;
    const from = offset.current, x = span - right - width, to = Math.max(0, Math.min(span - view.current, x < from + 40 ? x - 40 : x + width > from + view.current - 40 ? x + width - view.current + 40 : from));
    if (to !== from) scroll.current?.scrollTo({ x: to, animated: true });
  }, [right, width, span]);
  const ground = edge ?? (onLeaf ? undefined : c.bg);
  return (
    <View testID={testID} style={[rtlRow, { marginHorizontal: -inset }, style]}>
      <AtSide at={at < 0 ? items.length : at} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" accessibilityLabel={label} scrollEventThrottle={32} keyboardShouldPersistTaps="handled"
          onScroll={(event) => { offset.current = event.nativeEvent.contentOffset.x; measure(); }}
          onLayout={(event) => { view.current = event.nativeEvent.layout.width; measure(); }}
          onContentSizeChange={(width) => { const first = !full.current; full.current = width; setSpan(width); if (first && width > view.current) { scroll.current?.scrollToEnd({ animated: false }); offset.current = width - view.current; } measure(); }}
          contentContainerStyle={{ flexGrow: 1, flexDirection: "row-reverse", paddingHorizontal: inset, gap }}>
          {chosen && <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, bottom: 0, right: follow.x, width: follow.w }, onLeaf ? dew.well : { backgroundColor: c.tint }, leaf("key")]} />}
          {items.map((item) => {
            const on = item.key === value;
            return (
              <Pressable key={item.key} testID={item.testID} disabled={item.disabled} accessibilityRole="tab" accessibilityLabel={item.name ?? (item.count != null ? `${item.label}، ${item.count}` : item.label)} aria-selected={on} accessibilityState={{ selected: on }}
                onLayout={(event) => { const wide = event.nativeEvent.layout.width; setWidths((was) => (was[item.key] === wide ? was : { ...was, [item.key]: wide })); }}
                onPress={() => { if (!on) onChange(item.key); }}
                style={({ pressed }) => [rtlRow, { flexGrow: fit ? 0 : 1, minHeight: 48, minWidth: 48, paddingHorizontal: air, justifyContent: "center", gap: 6, backgroundColor: pressed && !on ? (onLeaf ? dew.lit : c.pressed) : "transparent" }, leaf("key")]}>
                <L selectable={false} numberOfLines={1} size={size} weight={on ? 700 : 400} color={onLeaf ? (on ? dew.wellInk : "rgba(255,255,255,0.98)") : on ? c.primary : c.muted} style={{ flexShrink: 0 }}>{item.label}</L>
                {item.count != null && <CountAfter n={item.count} color={onLeaf ? (on ? dew.wellCount : dew.gold) : c.primary} />}
              </Pressable>
            );
          })}
        </ScrollView>
        {!!ground && more.left && <Edge side="left" color={ground} />}
        {!!ground && more.right && <Edge side="right" color={ground} />}
      </View>
      {!!end && <View style={{ paddingLeft: inset }}>{end}</View>}
    </View>
  );
}
/** The page asks for it with every change of its own; it is drawn when a name, a count or the chosen one changed. */
export const Strip = calm(Names as React.ComponentType<React.ComponentProps<typeof Names>>) as unknown as typeof Names;

function Edge({ side, color }: { side: "left" | "right"; color: string }) {
  return <LinearGradient pointerEvents="none" colors={side === "left" ? [color, color + "00"] : [color + "00", color]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: "absolute", top: 0, bottom: 0, [side]: 0, width: 36 }} />;
}
