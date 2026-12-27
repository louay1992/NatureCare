import React, { useEffect, useRef, useState } from "react";
import { PanResponder, Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { formatAmount, formatMoney } from "../../design/format";
import { useTextScale } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { useStableCallback } from "../stable";
import { useCollectionPalette } from "./collectionPalette";
import { priceScale } from "./priceScale";
import { Label } from "./ToolParts";

type Bounds = {
  min: number; max: number; high: string; setLow: (text: string) => void; setHigh: (text: string) => void;
};
type Side = "min" | "max";
type Grab = { start: number; origin: number; anchor: number; same: boolean; side: Side };
const curve = Easing.bezier(0.2, 0.8, 0.25, 1);
const limited = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

function Bar({ height, selected, active, color, quiet }: {
  height: number; selected: number; active: boolean; color: string; quiet: string;
}) {
  const size = useSharedValue(0), fill = useSharedValue(0);
  const reduced = useReducedMotionSetting();
  useEffect(() => {
    const animate = (n: number, ms: number) => reduced || active ? n :
      withTiming(n, { duration: ms, easing: curve, reduceMotion: ReduceMotion.System });
    size.set(animate(height, 400));
    fill.set(animate(selected, 180));
  }, [size, fill, height, selected, reduced, active]);
  const full = useAnimatedStyle(() => ({ height: size.get() }));
  const shown = useAnimatedStyle(() => ({ height: fill.get() }));
  return <Animated.View style={[styles.bar, { backgroundColor: quiet }, full]}>
    <Animated.View style={[styles.fill, { backgroundColor: color }, shown]} />
  </Animated.View>;
}

export function PricePlot({ all, picked, min, max, high, setLow, setHigh }: Bounds & { all: number[]; picked: number[] }) {
  const c = useCollectionPalette(), { width: screen, height: screenHeight } = useWindowDimensions(), scale = useTextScale();
  const [width, setWidth] = useState(0), [active, drag] = useState<Side>();
  const current = useRef<Grab | null>(null);
  const axis = priceScale(all), counts = axis.bins(all), hits = axis.bins(picked);
  const peak = Math.max(1, ...counts, ...hits), top = axis.ceiling;
  const a = axis.position(min), b = axis.position(max);
  function change(side: Side, amount: number) {
    if (side === "min") {
      const n = limited(amount, 0, Math.min(max, top));
      setLow(n === 0 ? "" : formatAmount(n));
    } else {
      const n = limited(amount, Math.min(min, top), top);
      setHigh(n === top ? "" : formatAmount(n));
    }
  }
  // The plot is RTL. A press outside either thumb moves the nearer end.
  // When the two ends coincide, the first drag direction separates them.
  const begin = useStableCallback((x: number) => {
    if (!width || current.current) return;
    const t = limited(1 - x / width, 0, 1);
    const same = Math.abs(a - b) < 0.001;
    const side = (same ? t < a : Math.abs(t - a) < Math.abs(t - b)) ? "min" : "max";
    const anchor = side === "min" ? a : b;
    const grabbed = Math.abs(t - anchor) * width <= 22;
    current.current = { start: x, origin: grabbed ? anchor : t, anchor, same: grabbed && same, side };
    drag(side);
    if (!grabbed) change(side, axis.value(t));
  });
  const move = useStableCallback((dx: number) => {
    const g = current.current;
    if (!g || !width) return;
    const t = g.origin - dx / width;
    if (g.same) {
      if (Math.abs(t - g.anchor) < 0.002) return;
      g.same = false;
      g.side = t < g.anchor ? "min" : "max";
      drag(g.side);
    }
    change(g.side, axis.value(t));
  });
  const end = useStableCallback(() => { current.current = null; drag(undefined); });
  const [native] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: e => begin(e.nativeEvent.locationX),
    onPanResponderMove: (_, gesture) => move(gesture.dx),
    onPanResponderRelease: end, onPanResponderTerminate: end,
  }));
  const web = {
    onPointerDown(event: unknown) {
      const e = event as React.PointerEvent<HTMLDivElement>;
      if (!e.isPrimary || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      begin(e.clientX - e.currentTarget.getBoundingClientRect().left);
    },
    onPointerMove(event: unknown) {
      const e = event as React.PointerEvent<HTMLDivElement>;
      if (e.isPrimary && current.current) move(e.clientX - e.currentTarget.getBoundingClientRect().left - current.current.start);
    },
    onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end,
  };
  function thumb(side: Side) {
    const lower = side === "min", value = Math.min(lower ? min : max, top);
    const keys = Platform.OS === "web" ? { tabIndex: 0 as const, onKeyDown(event: unknown) {
      const e = event as React.KeyboardEvent;
      const actions: Record<string, number> = { ArrowLeft: 10, ArrowUp: 10, ArrowRight: -10, ArrowDown: -10, PageUp: 250, PageDown: -250 };
      if (!Object.hasOwn(actions, e.key) && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      change(side, e.key === "Home" ? 0 : e.key === "End" ? top : value + actions[e.key]);
    } } : {};
    return <View style={[styles.touch, { right: axis.position(value) * width - 22, zIndex: active === side ? 3 : 2 }]}
      {...keys} accessible accessibilityRole="adjustable" testID={"price-" + side}
      accessibilityLabel={lower ? "الحد الأدنى للسعر" : "الحد الأعلى للسعر"}
      accessibilityValue={{ min: lower ? 0 : Math.min(min, max, top), max: lower ? Math.min(top, Math.max(min, max)) : top,
        now: value, text: !lower && !high ? "بلا حدّ" : formatMoney(value) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={e => change(side, value + (e.nativeEvent.actionName === "increment" ? 10 : -10))}>
      <View pointerEvents="none" style={[styles.knob, { borderColor: c.brand, backgroundColor: c.surface },
        active === side && { transform: [{ scale: 1.13 }] }]}>
        <View style={{ width: 7, height: 9, borderLeftWidth: 2, borderRightWidth: 2, borderColor: c.brand }} />
      </View>
    </View>;
  }
  const short = screenHeight <= 710, maxHeight = short ? 39 : 56;
  const quiet = c.brand + "26", warm = c.gold;
  return <View testID="price-plot" style={[styles.plot, { marginTop: short ? 12 : 18, marginBottom: short ? 8 : 12 }]}
    onLayout={e => setWidth(e.nativeEvent.layout.width)} {...(Platform.OS === "web" ? web : {})}>
    <View pointerEvents="none" style={{ height: maxHeight, alignItems: "flex-end", flexDirection: "row-reverse", gap: limited(screen * .0066, 2, 4) }}>
      {counts.map((n, i) => {
        const size = n ? Math.max(.06, n / peak) * maxHeight : 0;
        return <Bar key={i} active={!!active} height={size} selected={n ? size * hits[i] / n : 0}
          color={i >= 20 ? warm : c.brand} quiet={quiet} />;
      })}
      <View style={{ position: "absolute", right: "80%", bottom: -2, height: maxHeight,
        borderLeftWidth: 1, borderStyle: "dashed", borderColor: warm }} />
    </View>
    <View pointerEvents="none" style={{ height: 4, marginTop: 5, borderRadius: 4, backgroundColor: quiet }}>
      {a <= b && <View style={{ position: "absolute", height: 4, borderRadius: 4, backgroundColor: c.brand,
        left: (1 - b) * width, right: a * width }} />}
    </View>
    {thumb("min")}{thumb("max")}
    {/* A single native touch target keeps locationX relative to the track
        when the touch begins on a thumb or where both thumbs overlap. */}
    {Platform.OS !== "web" && <View {...native.panHandlers} accessible={false} importantForAccessibility="no"
      style={[StyleSheet.absoluteFill, { zIndex: 4 }]} />}
    <View pointerEvents="none" aria-hidden style={{ height: 17.6, marginTop: 15 }}>
      {[0, 2500, 5000, top].map((n, i) => <View key={n} style={{ position: "absolute", right: axis.position(n) * width - 40, width: 80 }}>
        <Label numeric size={Math.min(screen <= 370 ? 10.4 : 11, 11 / scale)} bold={i === 2} color={i >= 2 ? c.goldInk : c.inkSoft}
          style={{ textAlign: "center" }}>{formatAmount(n)}</Label>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  plot: { direction: "ltr", marginHorizontal: 22, ...{ touchAction: "none" as const } },
  bar: { flex: 1, overflow: "hidden", justifyContent: "flex-end", borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  fill: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  touch: { position: "absolute", bottom: 12.6, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  knob: { borderWidth: 2, borderRadius: 13, width: 25, height: 25, alignItems: "center", justifyContent: "center",
    shadowColor: "#082a1d", shadowOffset: { width: 0, height: 2 }, shadowOpacity: .15, shadowRadius: 6, elevation: 3 },
});
