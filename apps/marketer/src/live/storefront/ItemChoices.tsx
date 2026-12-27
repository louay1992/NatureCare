import React, { useRef, useState } from "react";
import { View, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, withTiming, Easing, LinearTransition } from "react-native-reanimated";
import { Heart, Flame, Scale, TriangleAlert, Pencil } from "lucide-react-native";
import { useReduceMotion } from "@naturecare/ui";
import { useTextScale, useThemeName } from "../../design/Theme";
import { useCollectionPalette as usePalette } from "../collection/collectionPalette";
import { isDark } from "../../design/palettes";
import { useFeedback } from "../../design/Feedback";
import { font } from "../../design/tokens";
import { Txt } from "../../design/kit";
import { formatAmount, formatMoney } from "../../design/format";
import { rtlRow } from "./controls";
import { ProfitArt } from "./ProfitArt";
import { ProfitGesture } from "./ProfitGesture";
import { indexForX, type Source, type itemRates } from "../pricing/itemChoice";

const fx = ["#4397ec", "#ff702b", "#13ab78", "#ed941d", "#9764d4"];
const curve = Easing.bezier(0.22, 0.85, 0.25, 1);
const slide = LinearTransition.duration(295).easing(curve);
type Rates = ReturnType<typeof itemRates>;

function describe(rates: Rates, i: number, profit: number | null, ceiling?: number) {
  if (profit == null || i < 0) return "اختاري خطة أو عدّلي مبلغ الربح";
  const fast = rates[0],
    middle = rates[1];
  if (i === 0) return "سعر الزبون يساوي سعر الشركة";
  if (i === 2) return "خيار وسط بين سعر الزبون وربحكِ";
  if (i === 4) return ceiling == null ? "ربح يدوي · ربح مفتوح" : "ربح يدوي · الحدّ " + formatMoney(ceiling);
  const other = i === 1 ? middle : fast;
  const diff = profit - other.amount;
  if (!diff) return "تساوت الأسعار عند حدّ الربح";
  return (diff > 0 ? "أعلى" : "أقلّ") + " من " + other.name + " بـ " + formatMoney(Math.abs(diff));
}

export function ItemChoices({
  rates,
  active,
  profit,
  ceiling,
  onPick,
  onManual,
  cancelDrag,
  busy,
}: {
  rates: Rates;
  active?: string | null;
  profit: number | null;
  ceiling?: number;
  onPick: (source: Source, amount: number, continueDrag: boolean) => void;
  onManual: () => void;
  cancelDrag: () => void;
  busy?: boolean;
}) {
  const c = usePalette(),
    dark = isDark(useThemeName()),
    haptic = useFeedback(),
    reduced = useReduceMotion();
  const screen = useWindowDimensions().width,
    scale = useTextScale();
  const [w, setWidth] = useState(0),
    [repeat, replay] = useState(0);
  const [drag, setDrag] = useState<{ x: number; manual: boolean; initial: number | null } | null>(null);
  const manual = drag?.manual ?? active === "custom";
  const points = [
    { name: "بلا ربح", key: "zero" as const, amount: 0 },
    ...rates,
    ...(manual ? [{ name: "مخصّص", key: "custom" as const, amount: drag ? drag.initial : profit }] : []),
  ];
  const i = points.findIndex((p) => p.key === active);
  const stop = Math.max(0, i),
    count = points.length,
    slot = w / count;
  const left = slot * (count - stop - 0.5);
  const motion = !w || reduced ? 0 : 290;
  const position = useAnimatedStyle(
    () => ({
      transform: [{ translateX: withTiming(left - 17, { duration: motion, easing: curve }) }],
    }),
    [left, motion],
  );
  // The thumb follows the finger continuously. The chosen plan and the prices
  // only change when the pointer crosses the midpoint between two stops.
  const cursor = drag && !reduced ? Math.max(slot / 2, Math.min(w - slot / 2, drag.x)) : left;
  const positionMs = drag ? 0 : motion;
  const bead = useAnimatedStyle(
    () => ({
      transform: [{ translateX: withTiming(cursor - 12, { duration: positionMs, easing: curve }) }],
    }),
    [cursor, positionMs],
  );
  const fill = useAnimatedStyle(
    () => ({
      width: withTiming(Math.max(0, w - slot / 2 - cursor), { duration: positionMs, easing: curve }),
    }),
    [w, slot, cursor, positionMs],
  );
  const last = useRef(-1),
    changed = useRef(false);
  function pick(k: number, dragging = false) {
    const point = points[k];
    if (!point || busy || rates.length !== 3 || (dragging && last.current === k)) return;
    last.current = k;
    if (k === i && !dragging) replay((n) => n + 1);
    if (point.key === "custom" && !dragging) onManual();
    else if (point.amount != null && (k !== i || dragging || k === 0)) {
      onPick(point.key, point.amount, dragging && changed.current);
      changed.current = true;
    }
    haptic();
  }
  function move(x: number, start: boolean) {
    if (start) {
      last.current = i;
      changed.current = false;
    }
    setDrag((before) => (start || !before ? { x, manual, initial: profit } : { ...before, x }));
    pick(indexForX(x, w, count), true);
  }
  function end(cancelled: boolean) {
    setDrag(null);
    if (cancelled && changed.current) cancelDrag();
    changed.current = false;
  }
  if (rates.length !== 3)
    return (
      <Txt kind="caption" tone="soft">
        بانتظار خطط التسعير…
      </Txt>
    );
  const size = Math.min(15, (screen < 360 || manual ? 11 : 13) * scale);
  const hue = i < 0 ? c.inkSoft : fx[i];
  return (
    <View style={{ paddingBottom: 10 }}>
      <ProfitGesture
        enabled={!busy && w > 0}
        move={move}
        end={end}
        keyboard={(key) =>
          pick(
            key === "Home" ? 0 : key === "End" ? 3 : Math.max(0, Math.min(3, stop + (key === "ArrowLeft" || key === "ArrowUp" ? 1 : -1))),
          )
        }
      >
        <View collapsable={false} testID="profit-slider" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <View style={[rtlRow, { alignItems: "stretch" }]}>
            {points.map(({ key, name, amount }, k) => {
              const Icon = [Heart, Flame, Scale, TriangleAlert, Pencil][k];
              const selected = k === i;
              return (
                <Animated.View key={key} style={{ flex: 1, paddingHorizontal: 2 }} layout={reduced || !!drag ? undefined : slide}>
                  <Pressable
                    testID={key === "zero" ? "item-zero" : "item-plan-" + key}
                    accessibilityRole="button"
                    accessibilityLabel={name}
                    accessibilityHint={amount == null ? "عدّلي الربح" : formatMoney(amount)}
                    accessibilityState={{ selected, disabled: !!busy }}
                    disabled={busy}
                    onPress={() => pick(k)}
                    style={({ pressed }) => [
                      styles.choice,
                      { opacity: pressed ? 0.65 : 1 },
                      selected && { backgroundColor: c.surface, borderColor: hue + "55", boxShadow: "0 2px 6px rgba(13,57,38,0.04)" },
                    ]}
                  >
                    <View style={{ height: 31, justifyContent: "center", opacity: selected && w ? 0 : 1 }}>
                      <Icon size={21} color={c.inkSoft} />
                    </View>
                    <Txt
                      kind="caption"
                      style={[
                        styles.center,
                        { fontFamily: font.bold, fontSize: size, lineHeight: Math.round(size * 1.48), color: selected ? c.ink : c.inkSoft },
                      ]}
                    >
                      {name}
                    </Txt>
                    <Txt
                      kind="caption"
                      numeric
                      style={[
                        styles.center,
                        {
                          fontSize: amount != null && formatAmount(amount).length >= 8 ? 10.5 : Math.min(14, size),
                          lineHeight: Math.round(size * 1.48),
                          fontFamily: selected ? font.bold : font.regular,
                          color: selected ? c.brand : c.inkSoft,
                        },
                      ]}
                    >
                      {amount == null ? "—" : formatAmount(amount)}
                    </Txt>
                  </Pressable>
                </Animated.View>
              );
            })}
            {i >= 0 && w > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[styles.orb, { backgroundColor: dark ? c.surfaceAlt : hue + "16", borderColor: hue + "66" }, position]}
              >
                <ProfitArt key={i + "-" + repeat} size={24} color={hue} index={i} />
              </Animated.View>
            )}
          </View>
          <View style={[rtlRow, { height: 44 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View pointerEvents="none" style={[styles.track, { left: slot / 2, right: slot / 2, backgroundColor: c.lineStrong }]} />
            <Animated.View pointerEvents="none" style={[styles.track, { right: slot / 2, backgroundColor: hue }, fill]} />
            {points.map((point, k) => (
              <Pressable
                key={point.key}
                accessible={false}
                disabled={busy}
                style={({ pressed }) => [styles.stop, { opacity: pressed ? 0.65 : 1 }]}
                onPress={() => pick(k)}
              >
                <View style={[styles.tick, { backgroundColor: c.surface, borderColor: c.brand + "88" }]} />
              </Pressable>
            ))}
            {i >= 0 && w > 0 && (
              <Animated.View pointerEvents="none" style={[styles.thumb, { backgroundColor: hue }, bead]}>
                <View style={styles.core} />
              </Animated.View>
            )}
          </View>
        </View>
      </ProfitGesture>
      <Animated.View
        key={String(active)}
        style={
          !reduced
            ? {
                animationName: {
                  from: { opacity: 0.3, transform: [{ translateY: 3 }] },
                  to: { opacity: 1, transform: [{ translateY: 0 }] },
                },
                animationDuration: 210,
              }
            : undefined
        }
      >
        <Txt kind="caption" tone="soft" style={[styles.center, { fontSize: Math.min(15, 12 * scale) }]}>
          {describe(rates, i, profit, ceiling)}
        </Txt>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center" },
  choice: {
    flex: 1,
    minHeight: 75,
    borderWidth: 1,
    borderRadius: 15,
    borderColor: "transparent",
    alignItems: "center",
    paddingVertical: 2,
  },
  orb: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  track: { position: "absolute", top: 20, height: 4, borderRadius: 4 },
  stop: { flex: 1, height: 44, justifyContent: "center", alignItems: "center" },
  tick: { width: 9, height: 9, borderRadius: 5, borderWidth: 2 },
  thumb: {
    position: "absolute",
    left: 0,
    top: 10,
    width: 24,
    height: 24,
    borderWidth: 4,
    borderRadius: 12,
    borderColor: "white",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 2px 7px rgba(13,57,38,.22)",
  },
  core: { width: 6, height: 6, borderRadius: 3, backgroundColor: "white" },
});
