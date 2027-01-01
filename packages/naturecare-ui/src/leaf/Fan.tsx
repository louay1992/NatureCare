// The flower held down (the approved design): the bags in his hand come out of it in a half ring, he slides to a number and lets go, and he is at
// that customer. Let go anywhere else, nothing happens. Who presses without a finger that stays has the same bags in «من الكيس».
import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion, useUITheme } from "../theme";
import { alpha, useLeaf } from "./colors";
import { FAN, bagAt, fanPlan, type FanPlan, type FanSide } from "./fan";
import { sizeWithin, widthOf } from "./figures";
import { DayFlower } from "./Flower";
import { Name, stubInk, type NameParts, type NumberTone } from "./Numbers";
import type { Holding } from "./press";
import { leaf } from "./shape";
import { springOf, standsAfter } from "./spring";
import { L, useLetters } from "./text";

export type FanBag = { id: string; no: string | number; name: NameParts | string; place?: string; tone?: NumberTone };
type Flower = { x: number; y: number; size: number; lit: number };
const WEB = Platform.OS === "web", SWELL = Easing.bezier(0.3, 1.5, 0.5, 1);

export function BagFan({ ref, bags, flower, side, edges, onPick, onTick }: {
  ref?: React.Ref<Holding>; bags: FanBag[]; /** Where the flower he holds stands, on a screen of this height. */ flower: (height: number) => Flower; side: FanSide;
  /** The phone's own edges. */ edges: { top: number; bottom: number; left: number; right: number };
  onPick: (id: string) => void; /** It has opened under his finger, or the finger has come to another bag. */ onTick?: (what: "open" | "bag") => void;
}) {
  const c = useLeaf(), reduced = useReduceMotion(), size = useRef({ width: 0, height: 0 }), on = useRef(-1);
  const [open, setOpen] = useState<{ bags: FanBag[]; plan: FanPlan; flower: Flower; side: FanSide; width: number; height: number } | null>(null), shown = useRef(open);
  const [hot, setHot] = useState(-1), [leaving, setLeaving] = useState(false), seen = useRef(new Animated.Value(0)).current;
  const point = (i: number) => { on.current = i; setHot(i); };
  useImperativeHandle(ref, () => ({
    open: () => {
      const { width, height } = size.current, mine = bags.slice(0, FAN);
      if (!mine.length || !width) return false;
      const at = flower(height), plan = fanPlan(mine.length, at, side, { left: edges.left, right: width - edges.right, top: edges.top, bottom: height - edges.bottom });
      shown.current = { bags: mine, plan, flower: at, side, width, height };
      point(-1); setLeaving(false); setOpen(shown.current);
      onTick?.("open");
      return true;
    },
    move: (finger) => { const i = shown.current ? bagAt(shown.current.plan.spots, finger) : -1; if (i === on.current) return; point(i); if (i >= 0) onTick?.("bag"); },
    end: (lost) => {
      const bag = lost ? undefined : shown.current?.bags[on.current];
      shown.current = null; on.current = -1; setLeaving(true);
      if (bag) onPick(bag.id);
    },
  }));
  useEffect(() => {
    if (!open) return;
    const to = leaving ? 0 : 1, ms = leaving ? 130 : 150;
    return landRun(Animated.timing(seen, { toValue: to, duration: ms, easing: Easing.linear, useNativeDriver: native, isInteraction: false }), () => { seen.setValue(to); if (leaving) setOpen(null); }, ms);
  }, [open, leaving, seen]);
  const ground = WEB ? [0.74, 0.96] : [0.93, 0.985], bag = open?.bags[hot], up = open?.side === "up";
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden style={[StyleSheet.absoluteFill, { zIndex: 60, elevation: 60 }]}
      onLayout={(event) => { const { width, height } = event.nativeEvent.layout; size.current = { width, height }; }}>
      {open && (
        <Animated.View testID="bag-fan" style={[StyleSheet.absoluteFill, { opacity: seen }, WEB && ({ backdropFilter: "blur(18px) saturate(1.3)" } as object)]}>
          <LinearGradient colors={[alpha(c.deep, ground[0]), alpha(c.deep, ground[1]), alpha(c.deep, ground[1])]} locations={[0, 0.66, 1]} style={StyleSheet.absoluteFill} />
          <View style={[{ position: "absolute" }, up
            ? { left: 20, right: 20, bottom: open.height - open.flower.y + open.plan.ring + 62 }
            : { left: 20, width: open.flower.x - open.plan.ring - 88, top: 0, bottom: 0, justifyContent: "center" }]}>
            {bag ? <Name parts={bag.name} size={24} weight={800} color="#FFFFFF" lines={2} center /> : <L center size={24} weight={800} color="#FFFFFF">اسحب إلى رقم الكيس</L>}
            <L testID="bag-fan-says" center size={16} color="rgba(255,255,255,0.82)" numberOfLines={2}>{bag ? bag.place || " " : "أو ارفع إصبعك في أي مكان آخر"}</L>
          </View>
          <Held flower={open.flower} still={reduced} />
          {open.bags.map((one, i) => <Bag key={one.id} bag={one} at={open.plan.spots[i]} from={open.flower} width={open.plan.width} height={open.plan.height} hot={i === hot} still={reduced} wait={Math.abs(i - (open.bags.length - 1) / 2) * 24} />)}
        </Animated.View>
      )}
    </View>
  );
}

/** The flower itself, over the dark: it swells a little as it lets the bags out. */
function Held({ flower, still }: { flower: Flower; still: boolean }) {
  const t = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => { if (!still) return landRun(Animated.spring(t, { toValue: 1, ...springOf("bag"), useNativeDriver: native, isInteraction: false }), () => t.setValue(1), standsAfter("bag")); }, [still, t]);
  return <Animated.View style={{ position: "absolute", left: flower.x - flower.size / 2, top: flower.y - flower.size / 2, transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.14] }) }] }}><DayFlower lit={flower.lit} size={flower.size} style={{ borderRadius: flower.size / 2 }} /></Animated.View>;
}

function Bag({ bag, at, from, width, height, hot, still, wait }: { bag: FanBag; at: FanPlan["spots"][number]; from: { x: number; y: number }; width: number; height: number; hot: boolean; still: boolean; wait: number }) {
  const c = useLeaf(), letters = Math.min(useLetters(), 1.1 * (useUITheme().textScale ?? 1)), out = useRef(new Animated.Value(still ? 1 : 0)).current, big = useRef(new Animated.Value(1)).current, text = String(bag.no);
  useEffect(() => {
    if (still) return;
    return landRun(Animated.spring(out, { toValue: 1, delay: wait, ...springOf("bag"), useNativeDriver: native, isInteraction: false }), () => out.setValue(1), wait + standsAfter("bag"));
  }, [still, wait, out]);
  useEffect(() => {
    const to = hot ? 1.3 : 1;
    if (still) { big.setValue(to); return; }
    return landRun(Animated.timing(big, { toValue: to, duration: 260, easing: SWELL, useNativeDriver: native, isInteraction: false }), () => big.setValue(to), 260);
  }, [hot, still, big]);
  const { ground, ink } = hot ? { ground: c.ivory, ink: c.onIvory } : stubInk(c, bag.tone ?? "");
  const way = (distance: number) => out.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  return (
    <Animated.View testID={"fan-" + bag.no} style={[{ position: "absolute", left: at.x - width / 2, top: at.y - height / 2, width, height, alignItems: "center", justifyContent: "center", backgroundColor: ground, zIndex: hot ? 2 : 0, boxShadow: "0px 14px 26px -12px rgba(0,20,8,0.7)",
      opacity: out.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: "clamp" }),
      transform: [{ translateX: way(from.x - at.x) }, { translateY: way(from.y - at.y) }, { rotate: out.interpolate({ inputRange: [0, 1], outputRange: [`${at.turn}deg`, "0deg"] }) }, { scale: Animated.multiply(out.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }), big) }] }, leaf("body")]}>
      <L selectable={false} weight={800} size={sizeWithin(widthOf(text), width - 10, text.length > 3 ? 21 : 26, letters)} color={ink} maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ writingDirection: "ltr", lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{text}</L>
    </Animated.View>
  );
}
