// 3.7 order lenses and the delivery plan (owner's request, 1 December 2026):
//   - LensSheet: how one order state is shown — grouped by area (on by default where orders are worked on) and one
//     sort among choices that make sense for that state, with a live preview of the first orders before applying.
//   - HoldToArrange: hold two seconds to start arranging; a small hint with a filling ring and a countdown sits above
//     the finger, and letting go early leaves nothing behind.
//   - ArrangePanel: the captain's own order of orders, area groups or state chips — by drag and drop (finger 1:1 on
//     the UI thread, neighbours make room, a spring settles the drop) or by arrows, as chosen in his preferences.
// Every motion settles at once when motion is reduced; every gesture has a tap alternative (arrows).
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated as RNAnimated, Easing, Platform, Pressable, useWindowDimensions, View } from "react-native";
import { LANDING_GRACE, landRun, ease } from "@naturecare/ui";
import Animated, { Easing as REasing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle } from "react-native-svg";
import { Button, FlexSwitch, Icon, Sheet, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { useTick } from "./tick";
import {
  applyLens, defaultLenses, lensLabels, planBadge, planTime, sortChoices, toHindi,
  type Lens, type LensContext, type LensKey, type SortKey,
} from "../domain/lens";
import type { Order } from "../domain/types";

const native = Platform.OS !== "web";
const RingCircle = Animated.createAnimatedComponent(Circle);


/** The plan badge on a card in delivery: «المزة · ٤:١٥ م»; late turns it amber with «متأخر ٢٠ د». */
export function PlanBadge({ order, now, onPress }: { order: Pick<Order, "captain_note" | "captain_eta">; now?: number; onPress?: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const badge = planBadge(order, now);
  const pop = useAnimatedValue(1);
  const text = badge?.text || "";
  const last = useRef(text);
  useEffect(() => {
    if (last.current === text) return;
    last.current = text;
    if (!motion) return;
    pop.setValue(0.85);
    RNAnimated.spring(pop, { toValue: 1, speed: 16, bounciness: 10, useNativeDriver: native }).start();
  }, [text, motion, pop]);
  if (!badge) return null;
  const late = !!badge.late;
  const body = (
    <RNAnimated.View testID="plan-badge" style={[s.row, { gap: 6, alignSelf: "flex-end", flexShrink: 1, borderRadius: 12, paddingHorizontal: 10, minHeight: 28,
      backgroundColor: late ? colors.warningFill : colors.soft, transform: [{ scale: pop }] }]}>
      <Icon name={order.captain_eta ? "hourglass" : "note"} size={14} color={late ? colors.warning : colors.primary} />
      <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 20, fontWeight: "700", color: late ? colors.warning : colors.primary, flexShrink: 1 }}>{badge.text}</Text>
      {late && <Text style={{ fontSize: 12, lineHeight: 18, color: colors.warning }}>{badge.late}</Text>}
    </RNAnimated.View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`خطتك: ${badge.text}${late ? "، " + badge.late : ""}. تعديل`} hitSlop={8} onPress={onPress}>{body}</Pressable>
  ) : body;
}

/** One state's lens: area grouping, one sort, a live preview, then apply. */
export function LensSheet({ lensKey, lens, orders, ctx, onApply, onArrange, onClose }: {
  lensKey: LensKey;
  lens: Lens;
  orders: Order[];
  ctx: LensContext;
  onApply: (lens: Lens) => void;
  onArrange: () => void;
  onClose: () => void;
}) {
  const { colors, s } = useTheme();
  const tick = useTick();
  const [draft, setDraft] = useState<Lens>(lens);
  const choices = sortChoices[lensKey];
  const preview = useMemo(() => applyLens(orders, draft.sort, ctx).slice(0, 3), [orders, draft.sort, ctx]);
  const changed = !!draft.joined !== !!lens.joined || draft.group !== lens.group || draft.sort !== lens.sort;
  return (
    <Sheet
      title={`ترتيب «${lensLabels[lensKey]}»`}
      onClose={onClose}
      footer={
        <View style={{ gap: 8 }}>
          <Button testID="lens-apply" accent icon="check" label={changed ? "تطبيق الترتيب" : "تم"} onPress={() => (changed ? onApply(draft) : onClose())} />
          <Pressable accessibilityRole="button" accessibilityLabel="الترتيب الافتراضي لهذه الحالة" hitSlop={8} onPress={() => { tick(); setDraft(defaultLenses[lensKey]); }}
            style={{ alignSelf: "center", minHeight: 36, justifyContent: "center" }}>
            <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 14 }}>الافتراضي</Text>
          </Pressable>
        </View>
      }
    >
      <View style={{ gap: 14 }} testID="lens-sheet">
        <View style={[s.card, s.row, { gap: 12, padding: 12 }]}>
          <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
            <Icon name="pin" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontWeight: "700" }}>حسب المنطقة</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>كل منطقة في مجموعة، والترتيب أدناه داخلها</Text>
          </View>
          <FlexSwitch testID="lens-group" label="التجميع حسب المنطقة" value={draft.group} onChange={(v) => { tick(); setDraft({ ...draft, group: v }); }} />
        </View>
        <View style={{ gap: 8 }} accessibilityRole="radiogroup">
          <Text style={s.heading}>رتّب حسب</Text>
          {choices.map((c) => <Choice key={c.key} choice={c} on={draft.sort === c.key} onPress={() => { tick(); setDraft({ ...draft, sort: c.key }); }} />)}
        </View>
        {draft.sort === "manual" ? (
          <View style={[s.card, { gap: 8, padding: 12, borderStyle: "dashed" }]}>
            <Text style={{ fontWeight: "700" }}>رتّبها بنفسك</Text>
            <Text style={s.muted}>بالسحب والإفلات أو بالأسهم حسب تفضيلاتك. ما يصل بعدها من طلبات ينضم بعد ترتيبك.</Text>
            <Button label="ابدأ الترتيب الآن" outline icon="swap" onPress={() => { onApply(draft); onArrange(); }} />
          </View>
        ) : (
          <View style={{ gap: 6 }} testID="lens-preview">
            <Text style={[s.muted, { fontSize: 13 }]}>معاينة: أول الطلبات بهذا الترتيب</Text>
            {preview.length ? preview.map((o, n) => (
              <View key={o.id} style={[s.row, { gap: 10, paddingVertical: 6, borderBottomWidth: n < preview.length - 1 ? 1 : 0, borderColor: colors.border }]}>
                <Text style={{ width: 22, textAlign: "center", color: colors.muted, fontVariant: ["tabular-nums"] }}>{toHindi(n + 1)}</Text>
                <Text numberOfLines={1} style={{ flex: 1, fontWeight: "700" }}>{o.customer_name}</Text>
                <Text numberOfLines={1} style={[s.muted, { fontSize: 13, maxWidth: "45%" }]}>{previewValue(o, draft.sort, ctx)}</Text>
              </View>
            )) : <Text style={s.muted}>لا طلبات في هذه الحالة الآن.</Text>}
          </View>
        )}
      </View>
    </Sheet>
  );
}

function previewValue(o: Order, sort: SortKey, ctx: LensContext) {
  switch (sort) {
    case "plan": return o.captain_eta ? planTime(o.captain_eta) : "بلا وقت";
    case "note": return o.captain_note || "بلا ملاحظة";
    case "amount": return Number(o.total).toLocaleString("en-US");
    case "pieces": return `${o.order_items.reduce((n, i) => n + Number(i.qty || 0), 0)} قطعة`;
    case "route": return ctx.routeAreas?.has(o.area_id || "") ? "على مسارك" : "";
    case "nextCall": case "overdue": {
      const at = ctx.followups?.get(o.id)?.call?.due_at;
      return at ? planTime(at) : "";
    }
    case "soonest": {
      const at = ctx.followups?.get(o.id)?.postpone?.deliver_from;
      return at ? planTime(at) : "";
    }
    default: return "#" + o.order_no;
  }
}

function Choice({ choice, on, onPress }: { choice: { key: SortKey; label: string; hint: string; icon: string }; on: boolean; onPress: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const check = useAnimatedValue(on ? 1 : 0);
  useEffect(() => {
    if (motion) RNAnimated.spring(check, { toValue: on ? 1 : 0, speed: 20, bounciness: on ? 10 : 0, useNativeDriver: native }).start();
    else check.setValue(on ? 1 : 0);
  }, [on, motion, check]);
  return (
    <Pressable testID={"lens-sort-" + choice.key} accessibilityRole="radio" accessibilityLabel={`${choice.label}، ${choice.hint}`} accessibilityState={{ checked: on }}
      onPress={onPress} style={({ pressed }) => [s.row, { gap: 12, padding: 12, minHeight: 56, borderRadius: 16, borderWidth: on ? 2 : 1,
        borderColor: on ? colors.action : colors.border, backgroundColor: pressed ? colors.soft : colors.card }]}>
      <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: on ? colors.action : colors.soft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={choice.icon} size={17} color={on ? "#fff" : colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontWeight: "700" }}>{choice.label}</Text>
        <Text style={[s.muted, { fontSize: 13 }]} numberOfLines={2}>{choice.hint}</Text>
      </View>
      <RNAnimated.View style={{ opacity: check, transform: [{ scale: check.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
        <Icon name="checkc" size={20} color={colors.primary} />
      </RNAnimated.View>
    </Pressable>
  );
}

/** Hold two seconds to start arranging. While held, the app shows ArrangeHint (a small pill above the bottom bar, out of
 *  the finger's way); letting go early changes nothing, and a short tap leaves a one-line reminder for a moment. */
export function HoldToArrange({ onStart, onHint, label = "ترتيب يدوي", testID }: {
  onStart: () => void;
  /** «hold» carries the moment the press began, so the hint's ring ends exactly when arranging starts. */
  onHint: (kind: "" | "hold" | "tap", at?: number) => void;
  label?: string;
  testID?: string;
}) {
  const { s } = useTheme();
  const tick = useTick();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const done = useRef(false);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => { clear(); }, []);
  const begin = () => {
    clear();
    done.current = false;
    onHint("hold", Date.now());
    timers.current.push(setTimeout(() => {
      done.current = true;
      tick("success");
      onHint("");
      onStart();
    }, 2000));
  };
  const end = () => {
    if (done.current) return;
    clear();
    onHint("tap");
    timers.current.push(setTimeout(() => onHint(""), 1600));
  };
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label + "، اضغط مطوّلاً ثانيتين"} accessibilityActions={[{ name: "activate", label }]}
      onAccessibilityAction={() => onStart()} onPressIn={begin} onPressOut={end} style={s.iconButton}>
      <Icon name="swap" size={20} />
    </Pressable>
  );
}

/** The hold hint: a ring filling to the moment arranging starts, with the seconds left («٢ ← ١»), or a one-line reminder
 *  after a short tap. The ring runs on the UI thread and is timed from the press itself, not from this render. */
export function ArrangeHint({ kind, at, bottom }: { kind: "" | "hold" | "tap"; at: number; bottom: number }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const fill = useSharedValue(0);
  const shown = useAnimatedValue(0);
  const [left, setLeft] = useState(2);
  const [visible, setVisible] = useState<"" | "hold" | "tap">("");
  const r = 9, c = 2 * Math.PI * r;
  const ring = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - fill.get()) }));
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let landed: (() => void) | undefined;
    if (kind) {
      queueMicrotask(() => setVisible(kind));
      landed = landRun(RNAnimated.timing(shown, { toValue: 1, duration: motion ? 140 : 0, easing: Easing.out(Easing.quad), useNativeDriver: native }), () => shown.setValue(1), 140);
    } else {
      RNAnimated.timing(shown, { toValue: 0, duration: motion ? 120 : 0, easing: ease.out, useNativeDriver: native }).start();
      timers.push(setTimeout(() => setVisible(""), motion ? 130 : 0));
    }
    if (kind === "hold") {
      const spent = Math.min(2000, Math.max(0, Date.now() - at));
      fill.set(spent / 2000);
      fill.set(withTiming(1, { duration: 2000 - spent, easing: REasing.linear }));
      queueMicrotask(() => setLeft(spent < 1000 ? 2 : 1));
      if (spent < 1000) timers.push(setTimeout(() => setLeft(1), 1000 - spent));
    }
    return () => { timers.forEach(clearTimeout); cancelAnimation(fill); landed?.(); };
  }, [kind, at, motion, fill, shown]);
  if (!visible) return null;
  return (
    <RNAnimated.View pointerEvents="none" testID="arrange-hint" accessibilityLiveRegion="polite"
      style={{ position: "absolute", bottom, alignSelf: "center", opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
      <View style={[s.row, { gap: 8, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.navy }]}>
        {visible === "hold" && (
          <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
            <Svg width={22} height={22} style={{ position: "absolute" }}>
              <Circle cx={11} cy={11} r={r} stroke="rgba(255,255,255,.25)" strokeWidth={2.5} fill="none" />
              <RingCircle cx={11} cy={11} r={r} stroke={colors.accent} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`}
                animatedProps={ring} transform="rotate(-90 11 11)" />
            </Svg>
            <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>{toHindi(left)}</Text>
          </View>
        )}
        <Text style={{ color: "#fff", fontSize: 13, lineHeight: 20 }}>{visible === "hold" ? "استمر بالضغط لبدء الترتيب" : "اضغط مطوّلاً ثانيتين للترتيب"}</Text>
      </View>
    </RNAnimated.View>
  );
}

export interface ArrangeItem { id: string; title: string; subtitle?: string; badge?: string }
type ArrangeMode = "drag" | "arrows" | "areas";
const GAP = 8;
/** When a dropped row's spring is over for certain (ms). */
const DROP_MS = 900;

/** The captain's own order: drag rows by their handle, or move them with arrows. Changes stay local until «تم». */
export function ArrangePanel({ items, mode, onChange }: { items: ArrangeItem[]; mode: ArrangeMode; onChange: (ids: string[]) => void }) {
  const { fontScale } = useWindowDimensions();
  const { prefs } = React.useContext(UiContext);
  const scale = Math.max(1,fontScale) * (prefs.font === "large" ? 1.15 : 1);
  const height = mode === "areas" ? Math.max(74, Math.ceil(51 * scale) + 18) : 64;
  const active = useSharedValue(-1);
  const hover = useSharedValue(-1);
  const instant = useSharedValue(0);
  // While a dropped row is still settling, no other handle can be picked up.
  const settling = useSharedValue(0);
  const order = items.map((i) => i.id).join(",");
  // A committed move: before the new order paints, the drag ends and the neighbours drop their shift at once (their
  // slots move in the same frame), so nothing jumps back.
  useLayoutEffect(() => {
    instant.set(1);
    active.set(-1);
    hover.set(-1);
    settling.set(0);
    const frame = requestAnimationFrame(() => { instant.set(0); });
    return () => cancelAnimationFrame(frame);
  }, [order, instant, active, hover, settling]);
  const move = (from: number, to: number) => {
    if (from === to) return;
    const next = items.map((i) => i.id);
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };
  return (
    <View style={{ height: Math.max(0, items.length * (height + GAP) - GAP) }} testID="arrange-panel">
      {items.map((item, index) => (
        <ArrangeRow height={height} key={item.id} item={item} index={index} count={items.length} mode={mode} active={active} hover={hover} instant={instant} settling={settling} onMove={move} />
      ))}
    </View>
  );
}

type Shared = ReturnType<typeof useSharedValue<number>>;
function ArrangeRow({ item, index, count, mode, height, active, hover, instant, settling, onMove }: {
  item: ArrangeItem; index: number; count: number; mode: ArrangeMode; height:number;
  active: Shared; hover: Shared; instant: Shared; settling: Shared;
  onMove: (from: number, to: number) => void;
}) {
  const { colors, s } = useTheme();
  const areas = mode === "areas";
  const step = height + GAP;
  const motion = useMotion();
  const tick = useTick();
  const dy = useSharedValue(0);
  const lift = useSharedValue(0);
  // The row's slot lives on the UI thread, so its position and its spent offset change in the same frame.
  const slot = useSharedValue(index);
  useLayoutEffect(() => {
    slot.set(index);
    dy.set(0);
    lift.set(0);
  }, [index, slot, dy, lift]);
  const settle = (from: number, to: number) => {
    onMove(from, to);
    tick();
  };
  // A drop refuses every new drag until its spring has settled: when that end is never told, the drop is completed as it
  // would have been, once the spring is over for certain.
  const [drop, awaitDrop] = useState<{ from: number; to: number } | null>(null);
  useEffect(() => {
    // Committed, the row is in its new slot and waits for nothing.
    if (!drop || drop.from !== index) return;
    const { from, to } = drop;
    const limit = setTimeout(() => {
      if (!settling.get() || active.get() !== from) return;
      if (to !== from) { settle(from, to); return; }
      dy.set(0);
      active.set(-1);
      hover.set(-1);
      settling.set(0);
    }, DROP_MS + LANDING_GRACE);
    return () => clearTimeout(limit);
    // Counted from the release alone: a render on the way never starts it again, and the next release replaces it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drop, index]);
  const pan = Gesture.Pan()
    // The handle owns the touch at once (no competition with the list's scroll): a zero distance activates it on the
    // touch itself. Not by hand: on Android the touch-down reaches the gesture before it has begun, so a hand activation
    // there is dropped and the row would never move. A drop that is still settling refuses a new drag.
    .minDistance(0)
    .onTouchesDown((_e, manager) => {
      if (settling.get() || active.get() >= 0) manager.fail();
    })
    .onStart(() => {
      active.set(slot.get());
      hover.set(slot.get());
      lift.set(motion ? withTiming(1, { duration: 150 }) : 1);
    })
    .onUpdate((e) => {
      const delta = areas ? Math.max(-step * slot.get(), Math.min((count - 1 - slot.get()) * step, e.translationY)) : e.translationY;
      dy.set(delta);
      hover.set(Math.max(0, Math.min(count - 1, slot.get() + Math.round(e.translationY / step))));
    })
    .onEnd((e, success) => {
      const from = slot.get();
      // A cancelled drag (the system took the touch) goes back where it was.
      const to = success ? hover.get() : from;
      settling.set(1);
      lift.set(motion ? withTiming(0, { duration: 150 }) : 0);
      const back = () => {
        active.set(-1);
        hover.set(-1);
        settling.set(0);
      };
      if (motion) scheduleOnRN(awaitDrop, { from, to });
      if (to === from) {
        // Dropped where it started: it springs back above its neighbours, then lets go.
        if (motion) dy.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: e.velocityY }, () => { back(); }));
        else { dy.set(0); back(); }
        return;
      }
      // A spring carries the row onto its slot with the finger's speed, then the new order is committed (the reset
      // happens before it paints). An interrupted spring commits nothing.
      if (motion) {
        dy.set(withSpring((to - from) * step, { duration: 400, dampingRatio: 0.8, velocity: e.velocityY }, (finished) => {
          if (finished) scheduleOnRN(settle, from, to);
          else { dy.set(0); back(); }
        }));
      } else scheduleOnRN(settle, from, to);
    });
  const style = useAnimatedStyle(() => {
    const a = active.get(), h = hover.get(), at = slot.get();
    let shift = 0;
    if (a >= 0 && a !== at) {
      if (a < at && h >= at) shift = -step;
      else if (a > at && h <= at) shift = step;
    }
    const mine = a === at;
    return {
      top: at * step,
      zIndex: mine ? 10 : 0,
      transform: [
        { translateY: mine ? dy.get() : motion && !instant.get() ? withTiming(shift, { duration: 200 }) : shift },
        { scale: 1 + lift.get() * 0.04 },
      ],
      shadowOpacity: lift.get() * 0.18,
      elevation: mine ? 6 : 0,
    };
  });
  const nudge = (to:number) => {
    if (active.get() < 0 && !settling.get() && to >= 0 && to < count) settle(index,to);
  };
  const arrow = (dir: -1 | 1) => {
    const to = index + dir;
    const disabled = to < 0 || to >= count;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={(dir < 0 ? "أعلى: " : "أسفل: ") + item.title}
        testID={areas ? "area-" + (dir < 0 ? "up-" : "down-") + item.id : undefined}
        disabled={disabled} accessibilityState={{disabled}}
        onPress={() => nudge(to)} style={({pressed})=>[s.iconButton,
          areas ? {borderWidth:0,borderRadius:13,backgroundColor:colors.soft} : {width:44,height:44,backgroundColor:colors.paper},
          {opacity: disabled ? 0.35 : pressed ? 0.72 : 1}]}>
        <View style={{ transform: [{ rotate: areas ? dir < 0 ? "-90deg" : "90deg" : dir < 0 ? "180deg" : "0deg" }] }}>
          <Icon name={areas?"back":"chev"} size={areas?20:18} />
        </View>
      </Pressable>
    );
  };
  const handle = mode !== "arrows" && (
    <GestureDetector gesture={pan}>
      <View accessible accessibilityLabel={"اسحب لترتيب " + item.title}
        testID={areas ? "area-grip-" + item.id : undefined}
        accessibilityActions={[...(index > 0 ? [{ name: "moveUp", label: "نقل للأعلى" }] : []), ...(index < count - 1 ? [{ name: "moveDown", label: "نقل للأسفل" }] : [])]}
        onAccessibilityAction={(e) => nudge(index + (e.nativeEvent.actionName === "moveUp" ? -1 : 1))}
        style={{ width: areas?48:44, height: areas?48:44, marginRight:areas?-4:0, alignItems: "center", justifyContent: "center" }}>
        <View style={{ gap: areas?3:4 }}>
          {[0, 1, 2].map((n) => areas ? (
            <View key={n} style={[s.row,{gap:4}]}>
              {[0,1].map(col=><View key={col} style={{width:3,height:3,borderRadius:2,backgroundColor:colors.primary}}/>)}
            </View>
          ) : <View key={n} style={{ width: 18, height: 2.5, borderRadius: 2, backgroundColor: colors.muted }} />)}
        </View>
      </View>
    </GestureDetector>
  );
  return (
    <Animated.View testID={"arrange-" + item.id} style={[{ position: "absolute", left: 0, right: 0, height, shadowColor: colors.shadow, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }, style]}>
      <View style={[s.card, s.row, { height, paddingVertical: 0, paddingHorizontal: 12, gap: 10 },
        areas&&{paddingHorizontal:7,gap:5,shadowOpacity:0,elevation:0,borderRadius:16}]}>
        {areas ? handle : <Text style={{ width: 24, textAlign: "center", color: colors.muted, fontVariant: ["tabular-nums"] }}>{toHindi(index + 1)}</Text>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit={areas} minimumFontScale={0.75} style={{ fontWeight: "700" }}>{areas ? (index+1)+" · "+item.title : item.title}</Text>
          {!!item.subtitle && <Text numberOfLines={1} adjustsFontSizeToFit={areas} minimumFontScale={0.75} style={[s.muted, { fontSize: 13 }]}>{item.subtitle}</Text>}
        </View>
        {!!item.badge && <Text numberOfLines={1} style={{ color: colors.primary, fontSize: 13, fontWeight: "700", maxWidth: 110 }}>{item.badge}</Text>}
        {mode !== "drag" ? (
          <View style={[s.row, { gap: 4 }]}>{arrow(-1)}{arrow(1)}</View>
        ) : handle}
      </View>
    </Animated.View>
  );
}
