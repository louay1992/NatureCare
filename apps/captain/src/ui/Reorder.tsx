// His own order of things (areas, orders): touch them one after another in the order he walks and each takes its number, pull one by its handle,
// or move it with arrows. The handle owns the touch at once and the row stays under the finger; the neighbours make room; a spring sets it down.
import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { Ground, L, LANDING_GRACE, Lit, RoundButton, Stub, leaf, lift, useLeaf, useLetters, widthOf, type NameParts } from "@naturecare/ui";
import { UiContext, useMotion } from "./primitives";
import { useTick } from "./tick";

export type Item = { id: string; title: string; note?: string; /** The number leaf of an order. */ no?: number; name?: NameParts | string };
/** When a dropped row's spring is over for certain (ms). */
const DROP_MS = 900;
/** So long after the last touch the rows go to where he numbered them. */
const SETTLE = 900;
type Shared = ReturnType<typeof useSharedValue<number>>;

export function Reorder({ items, onChange, testID = "reorder" }: { items: Item[]; onChange: (ids: string[]) => void; testID?: string }) {
  const { prefs } = useContext(UiContext), letters = useLetters(), arrows = prefs.reorder === "arrows", { width } = useWindowDimensions();
  // The rows are one height, so that a held one always knows whose place it passes: high enough for the longest place.
  const room = Math.min(width, 760) - 36 - 24 - 66 - (arrows ? 112 : 60), lines = items.some((i) => i.note) ? (items.some((i) => i.note && widthOf(i.note) * 14 * letters > room) ? 2 : 1) : 0, height = Math.ceil(16 + 26 * letters + (lines ? 22 * letters * lines : 14));
  // While he numbers them the rows stay where they are, so the next one is where his eye left it.
  const [turn, setTurn] = useState<{ shown: string[]; on: string[] } | null>(null), wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const known = new Set(items.map((i) => i.id)), byId = new Map(items.map((i) => [i.id, i])), shown = turn ? [...turn.shown.filter((id) => known.has(id)), ...items.map((i) => i.id).filter((id) => !turn.shown.includes(id))] : items.map((i) => i.id), on = turn?.on.filter((id) => known.has(id)) ?? [];
  const rest = useCallback(() => { if (wait.current) clearTimeout(wait.current); wait.current = null; }, []);
  useEffect(() => rest, [rest]);
  const number = (id: string) => {
    const next = on.includes(id) ? on.filter((x) => x !== id) : [...on, id], base = shown;
    rest();
    setTurn(next.length ? { shown: base, on: next } : null);
    onChange([...next, ...base.filter((x) => !next.includes(x))]);
    if (next.length) wait.current = setTimeout(() => setTurn(null), next.length >= base.length - 1 ? 450 : SETTLE * 3);
  };
  const active = useSharedValue(-1), hover = useSharedValue(-1), instant = useSharedValue(0), settling = useSharedValue(0), order = shown.join(",");
  // A committed move: before the new order paints, the drag ends and the neighbours drop their shift at once (their slots move in the same frame).
  useLayoutEffect(() => {
    instant.set(1); active.set(-1); hover.set(-1); settling.set(0);
    const frame = requestAnimationFrame(() => { instant.set(0); });
    return () => cancelAnimationFrame(frame);
  }, [order, instant, active, hover, settling]);
  const move = (from: number, to: number) => {
    if (from === to) return;
    const next = [...shown], [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    rest(); setTurn(null);
    onChange(next);
  };
  return (
    <GestureHandlerRootView style={{ flexGrow: 0, flexShrink: 0, flexBasis: "auto" }}>
      <Ground style={{ paddingVertical: 6 }}>
        <View style={{ height: shown.length * height }} testID={testID}>
          {shown.map((id, index) => <OneRow key={id} item={byId.get(id)!} index={index} count={shown.length} height={height} arrows={arrows} at={on.indexOf(id)} next={on.length + 1} active={active} hover={hover} instant={instant} settling={settling} onMove={move} onNumber={number} />)}
        </View>
      </Ground>
    </GestureHandlerRootView>
  );
}

function OneRow({ item, index, count, height, arrows, at, next, active, hover, instant, settling, onMove, onNumber }: {
  item: Item; index: number; count: number; height: number; arrows: boolean; /** The number he gave it, from 0; -1 none. */ at: number; next: number;
  active: Shared; hover: Shared; instant: Shared; settling: Shared; onMove: (from: number, to: number) => void; onNumber: (id: string) => void;
}) {
  const c = useLeaf(), motion = useMotion(), tick = useTick(), dy = useSharedValue(0), up = useSharedValue(0), slot = useSharedValue(index), last = useRef(index), mine = useRef(false), one = count < 2;
  // The slot lives on the UI thread, so its position and its spent offset change in the same frame. A row that he numbered, or moved by an arrow,
  // travels from where it stood.
  useLayoutEffect(() => {
    const from = last.current;
    last.current = index;
    slot.set(index); up.set(0);
    if (from !== index && motion && !mine.current) { dy.set((from - index) * height); dy.set(withSpring(0, { duration: 340, dampingRatio: 1 })); } else dy.set(0);
    mine.current = false;
  }, [index, height, motion, slot, dy, up]);
  const settle = (from: number, to: number) => { mine.current = true; onMove(from, to); tick(); };
  // A drop refuses every new drag until its spring has settled: when that end is never told, the drop is completed as it would have been.
  const [drop, awaitDrop] = useState<{ from: number; to: number } | null>(null);
  useEffect(() => {
    if (!drop || drop.from !== index) return;
    const { from, to } = drop;
    const limit = setTimeout(() => {
      if (!settling.get() || active.get() !== from) return;
      if (to !== from) { settle(from, to); return; }
      dy.set(0); active.set(-1); hover.set(-1); settling.set(0);
    }, DROP_MS + LANDING_GRACE);
    return () => clearTimeout(limit);
    // Counted from the release alone: a render on the way never starts it again, and the next release replaces it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drop, index]);
  const pan = Gesture.Pan()
    // A zero distance activates it on the touch itself, before the list can scroll. A drop that is still settling refuses a new drag.
    .minDistance(0)
    .onTouchesDown((_e, manager) => { if (settling.get() || active.get() >= 0) manager.fail(); })
    .onStart(() => { active.set(slot.get()); hover.set(slot.get()); up.set(motion ? withTiming(1, { duration: 130 }) : 1); })
    .onUpdate((e) => {
      dy.set(Math.max(-height * slot.get(), Math.min((count - 1 - slot.get()) * height, e.translationY)));
      hover.set(Math.max(0, Math.min(count - 1, slot.get() + Math.round(e.translationY / height))));
    })
    // eslint-disable-next-line react-hooks/refs -- it runs when the finger lets go, never while the row is drawn
    .onEnd((e, success) => {
      const from = slot.get(), to = success ? hover.get() : from;
      settling.set(1); up.set(motion ? withTiming(0, { duration: 180 }) : 0);
      const back = () => { active.set(-1); hover.set(-1); settling.set(0); };
      if (motion) scheduleOnRN(awaitDrop, { from, to });
      if (to === from) {
        if (motion) dy.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: e.velocityY }, () => { back(); }));
        else { dy.set(0); back(); }
        return;
      }
      // The spring carries the row onto its slot with the finger's speed, then the new order is committed. An interrupted spring commits nothing.
      if (motion) dy.set(withSpring((to - from) * height, { duration: 400, dampingRatio: 0.8, velocity: e.velocityY }, (finished) => { if (finished) scheduleOnRN(settle, from, to); else { dy.set(0); back(); } }));
      else scheduleOnRN(settle, from, to);
    });
  const style = useAnimatedStyle(() => {
    const a = active.get(), h = hover.get(), here = slot.get(), held = a === here;
    const shift = a >= 0 && !held ? (a < here && h >= here ? -height : a > here && h <= here ? height : 0) : 0;
    return { top: here * height, zIndex: held ? 10 : 0, transform: [{ translateY: held || a < 0 ? dy.get() : motion && !instant.get() ? withTiming(shift, { duration: 200 }) : shift }, { scale: 1 + up.get() * 0.02 }] };
  });
  const card = useAnimatedStyle(() => ({ opacity: up.get() }));
  const nudge = (to: number) => { if (active.get() < 0 && !settling.get() && to >= 0 && to < count) { onMove(index, to); tick(); } };
  const arrow = (dir: -1 | 1) => <View style={{ transform: [{ rotate: dir < 0 ? "180deg" : "0deg" }] }}><RoundButton icon="chev" size={44} quiet label={`${dir < 0 ? "ارفع" : "أنزل"} ${item.title}`} testID={`area-${dir < 0 ? "up" : "down"}-${item.id}`} disabled={index + dir < 0 || index + dir >= count} onPress={() => nudge(index + dir)} /></View>;
  const words = <View style={{ flex: 1, minWidth: 0 }}><L selectable={false} size={17} weight={700} numberOfLines={1}>{item.title}</L>{!!item.note && <L selectable={false} size={14} color={c.muted} numberOfLines={2}>{item.note}</L>}</View>;
  return (
    <Animated.View testID={"arrange-" + item.id} style={[{ position: "absolute", left: 0, right: 0, height }, style]}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 2, bottom: 2, left: 6, right: 6, backgroundColor: c.paper }, leaf("key"), { boxShadow: lift(c) }, card]} />
      <View style={{ flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingRight: 18, paddingLeft: 10 }}>
        <Lit disabled={one} past={6} accessibilityRole="button" accessibilityState={{ selected: at >= 0 }} accessibilityLabel={`${item.title}، ${at >= 0 ? `رقمه ${at + 1}، المسه لتلغي رقمه` : `أعطه الرقم ${next}`}`} onPress={() => { onNumber(item.id); tick(); }} style={{ flex: 1, alignSelf: "stretch", justifyContent: "center" }}>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>{item.no !== undefined && <Stub no={item.no} dense />}{words}</View>
        </Lit>
        {one ? null : at >= 0 ? <View style={[{ width: 44, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: c.action }, leaf("tile")]}><L selectable={false} allowFontScaling={false} weight={800} color="#FFFFFF" style={{ fontSize: 19, lineHeight: 28 }}>{at + 1}</L></View>
          : arrows ? <>{arrow(-1)}{arrow(1)}</> : (
            <GestureDetector gesture={pan}>
              <View accessible accessibilityLabel={"اسحب لترتيب " + item.title} testID={"area-grip-" + item.id}
                accessibilityActions={[...(index > 0 ? [{ name: "moveUp", label: "نقل للأعلى" }] : []), ...(index < count - 1 ? [{ name: "moveDown", label: "نقل للأسفل" }] : [])]}
                onAccessibilityAction={(e) => nudge(index + (e.nativeEvent.actionName === "moveUp" ? -1 : 1))} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center", gap: 4 }}>
                {[0, 1, 2].map((n) => <View key={n} style={{ width: 20, height: 2, borderRadius: 1, backgroundColor: c.muted }} />)}
              </View>
            </GestureDetector>
          )}
      </View>
    </Animated.View>
  );
}
