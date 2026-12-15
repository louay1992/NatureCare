// A short list she reorders by dragging (owner's showcase, phase 2: sections, categories, pinned products, picks and a
// collection's products; docs/customer-showcase-ideas.ar.md «الترتيب»). Long-press a row, or grab its handle, and it lifts
// and follows the finger 1:1 on the UI thread; the rows it passes step aside to show where it will land; letting go
// settles it there and hands the new order to `onMove`.
//   - Lift: 220ms long press (a scroll still scrolls), a light haptic, the row scales to 1.03 with a deeper shadow.
//   - The rows that step aside move in `feedback` (180ms), ease out; the row let go settles in the same time.
//   - Every move is also two buttons on the row (up, down) and two accessibility actions, so a screen reader, a keyboard
//     or a hand that cannot drag reorders the same list: the gesture is a shortcut, never the only way.
// Reduced motion: no lift scale; the rows step aside and settle at once, the dragged row still follows the finger.
// Needs react-native-gesture-handler and react-native-reanimated; imported from its own path, as SwipeActions is, so an
// app that never reorders does not bundle them. The app plays the haptics (`haptic`), under its own preference.
import React, { useLayoutEffect, useRef, type MutableRefObject, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, Path } from "react-native-svg";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow, touch } from "./internal";
import { dragShift, dragTarget } from "./sortable";
import { kitShadow } from "./shadow";
import type { HapticHandler } from "./haptics";

export type SortableRow = { key: string; title: string; sub?: string; leading?: ReactNode };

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

function Row({ row, index, count, height, active, target, dy, stepped, onMove, haptic, testID }: {
  row: SortableRow; index: number; count: number; height: number;
  active: SharedValue<number>; target: SharedValue<number>; dy: SharedValue<number>; stepped: MutableRefObject<boolean>;
  onMove: (from: number, to: number) => void; haptic?: HapticHandler; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // A move by the arrows (or a screen reader's action) slides each row from its old place to its new one, so her eye
  // follows the row instead of losing it in a jump. A dragged row is already where it lands, so it needs no slide.
  const offset = useSharedValue(0);
  const last = useRef(index);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = index;
    if (from === index || !stepped.current || reduced) return;
    offset.value = (from - index) * height;
    offset.value = withTiming(0, { duration: duration.feedback });
  }, [index, height, offset, reduced, stepped]);
  const lift = () => haptic?.("light");
  const drop = (from: number, to: number) => {
    if (from !== to) haptic?.("selection");
    stepped.current = false;
    onMove(from, to);
  };
  const pan = Gesture.Pan()
    .activateAfterLongPress(220)
    .onStart(() => {
      active.value = index;
      target.value = index;
      dy.value = 0;
      scheduleOnRN(lift);
    })
    .onUpdate((e) => {
      dy.value = e.translationY;
      target.value = dragTarget(index, e.translationY, height, count);
    })
    .onEnd(() => {
      const to = target.value;
      if (to === index) {
        dy.value = reduced ? 0 : withTiming(0, { duration: duration.feedback }, () => { active.value = -1; });
        if (reduced) active.value = -1;
        return;
      }
      // Settle on its new place; the list resets once the new order arrives (useLayoutEffect below).
      dy.value = reduced ? (to - index) * height : withTiming((to - index) * height, { duration: duration.feedback });
      scheduleOnRN(drop, index, to);
    })
    .onFinalize((_e, success) => {
      if (!success && active.value === index) { active.value = -1; dy.value = 0; }
    });

  const style = useAnimatedStyle(() => {
    const dragging = active.value === index;
    const shift = active.value < 0 ? 0 : dragShift(index, active.value, target.value, height);
    return {
      zIndex: dragging ? 2 : 0,
      transform: [
        { translateY: dragging ? dy.value : reduced ? shift : withTiming(shift, { duration: duration.feedback }) },
        { translateY: offset.value },
        { scale: dragging && !reduced ? withTiming(1.03, { duration: duration.press }) : withTiming(1, { duration: duration.press }) },
      ],
      // The lifted row casts the kit's raised shadow (boxShadow: the same depth on Android, iOS and the web).
      boxShadow: dragging ? kitShadow.raised : "none",
    };
  });
  const move = (step: -1 | 1) => {
    const to = index + step;
    if (to < 0 || to >= count) return;
    stepped.current = true;
    onMove(index, to);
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
  return (
    <Animated.View testID={testID} style={[{ position: "absolute", top: index * height, right: 0, left: 0, height,
      borderRadius: theme.radius.md }, style]}>
      <GestureDetector gesture={pan}>
        <View accessible accessibilityLabel={`${index + 1}. ${row.title}${row.sub ? "، " + row.sub : ""}`}
          accessibilityHint="اضغطي مطوّلاً ثم اسحبي لتغيير الترتيب"
          accessibilityActions={[{ name: "moveUp", label: "نقل للأعلى" }, { name: "moveDown", label: "نقل للأسفل" }]}
          onAccessibilityAction={(e) => move(e.nativeEvent.actionName === "moveUp" ? -1 : 1)}
          style={[rtlRow, { height: height - 6, gap: 10, paddingHorizontal: 10, borderRadius: theme.radius.md, borderWidth: 1,
            borderColor: theme.line, backgroundColor: theme.surface }]}>
          <Grip color={theme.inkSoft} />
          {row.leading}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={15} bold numberOfLines={1}>{row.title}</T>
            {!!row.sub && <T size={12} color={theme.inkSoft} numberOfLines={1}>{row.sub}</T>}
          </View>
          {arrow(true)}
          {arrow(false)}
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

/** Rows of a fixed `rowHeight` (64 by default, grown with the app's text size; pass more for the system's larger text), reordered by drag or by their arrows. */
export function SortableList({ rows, onMove, rowHeight: base = 64, haptic, accessibilityLabel, testID }: {
  rows: SortableRow[]; onMove: (from: number, to: number) => void; rowHeight?: number; haptic?: HapticHandler;
  accessibilityLabel?: string; testID?: string;
}) {
  // Rows grow with the app's own text size (the kit's text does), so a larger setting never clips a title.
  const rowHeight = Math.round(base * Math.max(1, useUITheme().textScale ?? 1));
  const active = useSharedValue(-1);
  const target = useSharedValue(-1);
  const dy = useSharedValue(0);
  const stepped = useRef(false);
  const order = rows.map((r) => r.key).join("|");
  // The new order is drawn: every row is at its own place again (the rows' own effects, which run first, have read
  // whether the arrows moved them).
  useLayoutEffect(() => { active.value = -1; target.value = -1; dy.value = 0; stepped.current = false; }, [order, active, target, dy]);
  // A screen reader hears where the row landed: its label changes with it, but nothing would read it out.
  const moved = (from: number, to: number) => {
    onMove(from, to);
    if (from !== to) AccessibilityInfo.announceForAccessibility(`${rows[from].title}، المرتبة ${to + 1} من ${rows.length}`);
  };
  return (
    <View accessibilityLabel={accessibilityLabel} testID={testID} style={{ height: rows.length * rowHeight }}>
      {rows.map((row, index) => (
        <Row key={row.key} row={row} index={index} count={rows.length} height={rowHeight} active={active} target={target} dy={dy}
          stepped={stepped} onMove={moved} haptic={haptic} testID={testID ? `${testID}-${row.key}` : undefined} />
      ))}
    </View>
  );
}
