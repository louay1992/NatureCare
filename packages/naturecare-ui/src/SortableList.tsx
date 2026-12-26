// A short list she reorders by dragging (owner's showcase, phase 2: sections, categories, pinned products, picks and a
// collection's products; docs/customer-showcase-ideas.ar.md «الترتيب»). Long-press a row, or grab its handle, and it lifts
// and follows the finger 1:1 on the UI thread; the rows it passes step aside to show where it will land; letting go
// settles it there and hands the new order to `onMove`.
//   - Lift: 220ms long press (a scroll still scrolls), one finger, a light haptic, the row scales to 1.03 and casts the
//     kit's raised shadow. Past the list's ends it resists (a rubber band) instead of leaving it.
//   - The rows that step aside move in `feedback` (180ms) on the kit's two-way curve, and each place the lifted row
//     passes is a selection tick. Let go, it settles from under the finger into its place with a spring that starts at
//     the finger's speed (no overshoot), and a light haptic marks the drop.
//   - Every move is also two buttons on the row (up, down) and two accessibility actions, so a screen reader, a keyboard
//     or a hand that cannot drag reorders the same list: the gesture is a shortcut, never the only way.
//   - A row can also be taken out (`onRemove`) and opened (`onToggle`, `panel`): one row at a time shows its editor under
//     it, inside the row, so it travels with it when the arrows move it. The rows below step down for it on the same
//     curve; opening another row further down keeps that row under her finger (`onShift` hands the page the distance to
//     scroll). While a panel is open the drag rests: the arrows inside the panel move the row.
// Reduced motion: no lift scale; the rows step aside and settle at once, the dragged row still follows the finger.
// Needs react-native-gesture-handler and react-native-reanimated; imported from its own path, as SwipeActions is, so an
// app that never reorders does not bundle them. The app plays the haptics (`haptic`), under its own preference.
import React, { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";
import Animated, {
  useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, Path } from "react-native-svg";
import { EASE_IN_OUT, EASE_OUT } from "./curves";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow, touch } from "./internal";
import { dragOffset, dragShift, dragTarget } from "./sortable";
import { kitShadow } from "./shadow";
import type { HapticHandler } from "./haptics";

export type SortableRow = {
  key: string; title: string; sub?: string; leading?: ReactNode;
  /** Lines the title and the line under it may take (one each by default). */
  lines?: number;
  /** Its line under the title asks for something (drawn in the warning ink). */
  alert?: boolean;
};

// Rows moving on screen (stepping aside, sliding after an arrow) take the kit's two-way curve (motion.ts ease.inOut).
// The lift itself is an arrival: ease.out.
const press = { duration: duration.press, easing: EASE_OUT };
const step = { duration: duration.feedback, easing: EASE_IN_OUT };
// A released row settles with a spring that starts at the finger's own speed: no overshoot, so it never bumps into
// the row beside it (the default settle of the animate-expo table, plus the release velocity).
const settle = (velocity: number) => ({ duration: 400, dampingRatio: 1, velocity });

function Grip({ color }: { color: string }) {
  return (
    <Svg width={18} height={22} viewBox="0 0 18 22">
      {[5, 11, 17].flatMap((y) => [6, 12].map((x) => <Circle key={`${x}:${y}`} cx={x} cy={y} r={1.8} fill={color} />))}
    </Svg>
  );
}
function Arrow({ up, color }: { up: boolean; color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path d={up ? "M12 19V5M6 11l6-6 6 6" : "M12 5v14M6 13l6 6 6-6"} stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

function Cross({ color }: { color: string }) {
  return <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M6 6l12 12M18 6L6 18" stroke={color} strokeWidth={2.2} strokeLinecap="round" fill="none" /></Svg>;
}

type Arrival = "step" | "drop" | null;

function Row({ row, index, count, height, active, target, dy, landing, arrival, onMove, haptic, testID, arrows, onRemove, onToggle, open, resting, shift, panel, onPanel }: {
  row: SortableRow; index: number; count: number; height: number;
  active: SharedValue<number>; target: SharedValue<number>; dy: SharedValue<number>;
  /** Where the released row was, against its new place, and how fast the finger was moving (px, px/s). */
  landing: SharedValue<{ from: number; velocity: number }>;
  /** How this row reached its new place: by the arrows (it slides), dropped by her finger (it settles), or neither. */
  arrival: (key: string) => Arrival;
  onMove: (from: number, to: number, how: "step" | "drop") => void; haptic?: HapticHandler; testID?: string;
  arrows: boolean; onRemove?: (key: string) => void; onToggle?: (key: string) => void; open: boolean; resting: boolean;
  /** How far the open panel above pushes this row down, and whether it goes there at once. */
  shift: { by: number; now: boolean }; panel?: ReactNode; onPanel: (height: number) => void;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // A move by the arrows (or a screen reader's action) slides each row from its old place to its new one, so her eye
  // follows the row instead of losing it in a jump. A dragged row is already where it lands, so it needs no slide.
  const offset = useSharedValue(0);
  // Its place in the list, on the UI thread: the row is drawn from this (never from a `top` prop), so its new place,
  // the drag's reset and its slide or settle all reach the screen in the same frame. A `top` from React would land a
  // frame before them and draw the row at its new place plus the old finger offset for that frame.
  const place = useSharedValue(index);
  const last = useRef(index);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = index;
    if (from === index) return;
    place.set(index);
    if (reduced) return;
    const how = arrival(row.key);
    if (how === "drop") {
      // The row she let go: it starts where her finger left it and settles into its place, never a jump.
      const { from: start, velocity } = landing.get();
      offset.set(start);
      offset.set(withSpring(0, settle(velocity)));
      return;
    }
    if (how !== "step") return;
    offset.set((from - index) * height);
    offset.set(withTiming(0, step));
  }, [index, height, offset, place, reduced, arrival, landing, row.key]);
  const pushed = useSharedValue(shift.by);
  useLayoutEffect(() => { pushed.set(reduced || shift.now ? shift.by : withTiming(shift.by, step)); }, [shift.by, shift.now, reduced, pushed]);
  // A drag's own release is not a tap on the row.
  const dragged = useRef(0);
  const lift = () => { dragged.current = Infinity; haptic?.("light"); };
  const rest = () => { if (dragged.current === Infinity) dragged.current = Date.now(); };
  const tick = () => haptic?.("selection");
  const drop = (from: number, to: number) => {
    haptic?.("light");
    onMove(from, to, "drop");
  };
  // A light tick each time the lifted row passes a place: the detent she can feel (one per step, never per frame).
  useAnimatedReaction(() => (active.get() >= 0 && active.get() === place.get() ? target.get() : -1), (now, before) => {
    if (now >= 0 && before != null && before >= 0 && now !== before) scheduleOnRN(tick);
  });
  const pan = Gesture.Pan()
    .enabled(!resting)
    .activateAfterLongPress(220)
    .maxPointers(1)
    .onStart(() => {
      active.set(place.get());
      target.set(place.get());
      dy.set(0);
      scheduleOnRN(lift);
    })
    .onUpdate((e) => {
      // 1:1 under the finger inside the list; past its ends it resists instead of leaving it.
      const from = place.get();
      dy.set(dragOffset(e.translationY, from, count, height));
      target.set(dragTarget(from, dy.get(), height, count));
    })
    .onEnd((e) => {
      const from = place.get(), to = target.get();
      if (to === from) {
        // Back to its own place, at the finger's speed.
        if (reduced) { dy.set(0); active.set(-1); return; }
        dy.set(withSpring(0, settle(e.velocityY), () => { active.set(-1); }));
        return;
      }
      // The new order arrives with the next render; the row's own effect then settles it from here (see above).
      landing.set({ from: dy.get() - (to - from) * height, velocity: e.velocityY });
      scheduleOnRN(drop, from, to);
    })
    .onFinalize((_e, success) => {
      scheduleOnRN(rest);
      if (!success && active.get() === place.get()) { active.set(-1); dy.set(0); }
    });

  const style = useAnimatedStyle(() => {
    const at = place.get(), lifted = active.get();
    const dragging = lifted >= 0 && lifted === at;
    // While a row is lifted the others step aside (eased); once it is dropped they are already in their new places, so
    // their shift ends at once instead of easing back out of them.
    const shift = lifted < 0 ? 0 : dragShift(at, lifted, target.get(), height);
    return {
      zIndex: dragging ? 2 : 0,
      transform: [
        { translateY: at * height + pushed.get() },
        { translateY: dragging ? dy.get() : lifted < 0 || reduced ? shift : withTiming(shift, step) },
        { translateY: offset.get() },
        { scale: dragging && !reduced ? withTiming(1.03, press) : withTiming(1, press) },
      ],
      // The lifted row casts the kit's raised shadow (boxShadow: the same depth on Android, iOS and the web).
      boxShadow: dragging ? kitShadow.raised : "none",
    };
  });
  const move = (step: -1 | 1) => {
    const to = index + step;
    if (to < 0 || to >= count) return;
    onMove(index, to, "step");
  };
  const arrow = (up: boolean) => {
    const disabled = up ? index === 0 : index === count - 1;
    return (
      <Pressable onPress={() => move(up ? -1 : 1)} disabled={disabled} accessibilityRole="button"
        accessibilityLabel={`${up ? "نقل للأعلى" : "نقل للأسفل"}: ${row.title}`} accessibilityState={{ disabled }}
        testID={testID ? `${testID}-${up ? "up" : "down"}` : undefined} hitSlop={4}
        style={({ pressed }) => ({ width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: touch / 2,
          opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
        <Arrow up={up} color={theme.brand} />
      </Pressable>
    );
  };
  const actions = {
    accessibilityHint: resting ? undefined : "اضغطي مطوّلاً ثم اسحبي لتغيير الترتيب",
    accessibilityActions: [{ name: "moveUp", label: "نقل للأعلى" }, { name: "moveDown", label: "نقل للأسفل" }, ...(onRemove ? [{ name: "remove", label: "إزالة" }] : [])],
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
      const name = e.nativeEvent.actionName;
      if (name === "remove") onRemove?.(row.key); else if (name === "moveUp" || name === "moveDown") move(name === "moveUp" ? -1 : 1);
    },
  };
  const label = `${index + 1}. ${row.title}${row.sub ? "، " + row.sub : ""}`;
  const body = <>
    <Grip color={resting ? theme.line : theme.inkSoft} />
    {row.leading}
    <View style={{ flex: 1, minWidth: 0 }}>
      <T size={15} bold numberOfLines={row.lines ?? 1}>{row.title}</T>
      {!!row.sub && <T size={12} color={row.alert ? theme.warning : theme.inkSoft} numberOfLines={row.lines ?? 1}>{row.sub}</T>}
    </View>
  </>;
  const face = [rtlRow, { height: height - 6, gap: 10, paddingHorizontal: 10, borderRadius: theme.radius.md, borderWidth: 1,
    borderColor: open ? theme.brand : theme.line, backgroundColor: theme.surface }] as const;
  const remove = onRemove && (
    <Pressable onPress={() => onRemove(row.key)} accessibilityRole="button" accessibilityLabel={`إزالة ${row.title}`} testID={testID ? `${testID}-remove` : undefined}
      style={({ pressed }) => ({ width: touch, height: touch, marginLeft: -6, alignItems: "center", justifyContent: "center", borderRadius: touch / 2, opacity: pressed ? 0.6 : 1 })}>
      <Cross color={theme.inkSoft} />
    </Pressable>
  );
  if (onToggle) return (
    <Animated.View testID={testID} style={[{ position: "absolute", top: 0, right: 0, left: 0, borderRadius: theme.radius.md }, style]}>
      <GestureDetector gesture={pan}>
        <View style={face}>
          <Pressable onPress={() => { if (Date.now() - dragged.current > 250) onToggle(row.key); }} accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ expanded: open }} aria-expanded={open} {...actions} testID={testID ? `${testID}-open` : undefined}
            style={({ pressed }) => [rtlRow, { flex: 1, minWidth: 0, height: "100%", gap: 10, opacity: pressed ? 0.7 : 1 }]}>{body}</Pressable>
          {arrows && arrow(true)}
          {arrows && arrow(false)}
          {remove}
        </View>
      </GestureDetector>
      {open && <View onLayout={(e) => onPanel(Math.ceil(e.nativeEvent.layout.height))} style={{ position: "absolute", top: height, right: 0, left: 0 }}>{panel}</View>}
    </Animated.View>
  );
  return (
    <Animated.View testID={testID} style={[{ position: "absolute", top: 0, right: 0, left: 0, height,
      borderRadius: theme.radius.md }, style]}>
      <GestureDetector gesture={pan}>
        <View accessible accessibilityLabel={label} {...actions} style={face}>
          {body}
          {arrows && arrow(true)}
          {arrows && arrow(false)}
          {remove}
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

/** Rows of a fixed `rowHeight` (64 by default, grown with the app's text size; pass more for the system's larger text), reordered by drag or by their arrows. */
export function SortableList({ rows, onMove, rowHeight: base = 64, haptic, accessibilityLabel, testID, arrows = true, onRemove, openKey, onToggle, panel, onShift }: {
  rows: SortableRow[]; onMove: (from: number, to: number) => void; rowHeight?: number; haptic?: HapticHandler;
  accessibilityLabel?: string; testID?: string;
  /** The two arrows on every row (default). Off when the open row's panel carries them. */
  arrows?: boolean;
  /** A cross on every row takes it out. */
  onRemove?: (key: string) => void;
  /** A tap opens a row (or closes it), one at a time; `panel` draws what is under the open one. */
  openKey?: string | null; onToggle?: (key: string) => void; panel?: (key: string) => ReactNode;
  /** The open row moved up by this much because a panel above it closed: scroll the page as much, so it stays in place. */
  onShift?: (dy: number) => void;
}) {
  // Rows grow with the app's own text size (the kit's text does), so a larger setting never clips a title.
  const rowHeight = Math.round(base * Math.max(1, useUITheme().textScale ?? 1));
  const active = useSharedValue(-1);
  const target = useSharedValue(-1);
  const dy = useSharedValue(0);
  // The last move, until the new order is drawn: which row moved and how, so each row knows whether to slide or settle.
  const last = useRef<{ how: "step" | "drop"; key: string } | null>(null);
  const landing = useSharedValue({ from: 0, velocity: 0 });
  const order = rows.map((r) => r.key).join("|");
  // The new order is drawn: every row is at its own place again (the rows' own effects, which run first, have read
  // whether the arrows moved them).
  useLayoutEffect(() => { active.set(-1); target.set(-1); dy.set(0); last.current = null; }, [order, active, target, dy]);
  // After the arrows every row that changed place slides; after a drop only the dropped row moves (the others already
  // stepped aside under it).
  const arrival = (key: string): Arrival => {
    const move = last.current;
    if (!move) return null;
    return move.how === "step" ? "step" : move.key === key ? "drop" : null;
  };
  // A screen reader hears where the row landed: its label changes with it, but nothing would read it out.
  const moved = (from: number, to: number, how: "step" | "drop") => {
    last.current = { how, key: rows[from].key };
    onMove(from, to);
    if (from !== to) AccessibilityInfo.announceForAccessibility(`${rows[from].title}، المرتبة ${to + 1} من ${rows.length}`);
  };
  const [size, setSize] = useState(0);
  const at = openKey == null ? -1 : rows.findIndex((r) => r.key === openKey);
  const height = at >= 0 ? size : 0;
  // From one open row to another below it: the rows between move at once and the page scrolls with them.
  const before = useRef({ key: openKey, at });
  const [was, setWas] = useState({ key: openKey, at, jump: false });
  if (was.key !== openKey || was.at !== at) setWas({ key: openKey, at, jump: was.key !== openKey && was.at >= 0 && at >= 0 });
  useLayoutEffect(() => {
    const old = before.current;
    before.current = { key: openKey, at };
    if (old.key !== openKey && old.at >= 0 && at > old.at && size) onShift?.(-size);
  });
  return (
    <View accessibilityLabel={accessibilityLabel} testID={testID} style={{ height: rows.length * rowHeight + height }}>
      {rows.map((row, index) => (
        <Row key={row.key} row={row} index={index} count={rows.length} height={rowHeight} active={active} target={target} dy={dy}
          landing={landing} arrival={arrival} onMove={moved} haptic={haptic} testID={testID ? `${testID}-${row.key}` : undefined} arrows={arrows} onRemove={onRemove} onToggle={onToggle} open={index === at}
          resting={at >= 0} shift={{ by: at >= 0 && index > at ? height : 0, now: was.jump }} panel={index === at ? panel?.(row.key) : undefined} onPanel={setSize} />
      ))}
    </View>
  );
}
