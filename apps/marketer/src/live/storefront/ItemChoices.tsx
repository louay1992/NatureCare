import React, { useRef, useState } from "react";
import { View, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, withTiming, Easing } from "react-native-reanimated";
import { Heart, Flame, Scale, TriangleAlert } from "lucide-react-native";
import { useReduceMotion } from "@naturecare/ui";
import { useProfitPalette } from "./profitPalette";
import { useTextScale, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";
import { useFeedback } from "../../design/Feedback";
import { font } from "../../design/tokens";
import { Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { rtlRow } from "./controls";
import { ProfitArt } from "./ProfitArt";
import { indexForX, type Source, type itemRates } from "../pricing/itemChoice";

const ink = ["#3666a1", "#b33d0c", "#117953", "#965006"],
  nightInk = ["#92c7ff", "#ffb877", "#88ebc5", "#ffd37a"];
const tint = ["#e7f2ff", "#fff1df", "#dff8ef", "#fff2cf"],
  nightTint = ["#203e56", "#50311e", "#20493e", "#4c3b19"];
const fx = ["#548dde", "#ff6b22", "#17a279", "#ec9a24"];
const curve = Easing.bezier(0.22, 0.85, 0.25, 1);
type Rates = ReturnType<typeof itemRates>;

function describe(rates: Rates, i: number, profit: number | null) {
  if (profit == null) return "اختاري خطة أو عدّلي مبلغ الربح";
  const fast = rates[0],
    middle = rates[1];
  if (!fast || !middle) return "";
  if (i === 0) return "الزبون يدفع سعر المنتج فقط";
  const diff = i === 1 ? middle.amount - fast.amount : profit - fast.amount;
  const delta = formatMoney(Math.abs(diff));
  if (i > 0 && rates[i - 1]?.capped) return "عند الحدّ المسموح للقطعة";
  if (i === 2) return "توازن بين ربحكِ وسعر الزبون";
  if (i === 1 && diff > 0) return "أوفر للزبون بـ " + delta + " مقارنةً بـ«" + middle.name + "»";
  if (i === 3 && diff > 0) return "السعر أعلى بـ " + delta + " من «" + fast.name + "»";
  if (i >= 0) return "ربح القطعة " + formatMoney(profit);
  if (profit === 0) return "ربحكِ المخصّص صفر";
  return !diff ? "نفس سعر " + fast.name + "، باختياركِ المخصّص" : (diff > 0 ? "أعلى" : "أقل") + " من «" + fast.name + "» بـ " + delta;
}

export function ItemChoices({
  rates,
  active,
  profit,
  onPick,
  busy,
}: {
  rates: Rates;
  active?: string | null;
  profit: number | null;
  onPick: (source: Source, amount: number, continueDrag: boolean) => void;
  busy?: boolean;
}) {
  const c = useProfitPalette(),
    dark = isDark(useThemeName()),
    haptic = useFeedback(),
    reduced = useReduceMotion();
  const screen = useWindowDimensions().width,
    useSmall = screen < 380,
    scale = useTextScale();
  const [w, setWidth] = useState(0),
    [repeat, replay] = useState(0);
  const points = [{ name: "بلا ربح", key: "zero" as const, amount: 0 }, ...rates];
  const i = points.findIndex((p) => p.key === active);
  const stop = Math.max(0, i),
    tone = i < 0 ? c.inkSoft : (dark ? nightInk : ink)[i],
    size = useSmall ? 36 : 46;
  const left = (w * (7 - 2 * stop)) / 8;
  const pos = useAnimatedStyle(
    () => ({ transform: [{ translateX: withTiming(left - size / 2, { duration: !w || reduced ? 0 : 290, easing: curve }) }] }),
    [w, left, size, reduced],
  );
  const track = useAnimatedStyle(
    () => ({ width: withTiming(i < 0 ? 0 : (stop * w) / 4, { duration: !w || reduced ? 0 : 260, easing: curve }) }),
    [i, w, stop, reduced],
  );
  const last = useRef(-1),
    changed = useRef(false);
  function pick(k: number, drag = false) {
    const point = points[k];
    if (!point || busy || rates.length !== 3) return;
    if (drag && last.current === k) return;
    last.current = k;
    if (k === i && !drag) replay((n) => n + 1);
    if (k !== i || drag || k === 0) {
      onPick(point.key, point.amount, drag && changed.current);
      changed.current = true;
    }
    haptic();
  }
  const pan = usePanGesture({
    enabled: !busy && rates.length === 3 && w > 0,
    activeOffsetX: [-5, 5],
    failOffsetY: [-8, 8],
    maxPointers: 1,
    onActivate: (e) => {
      last.current = i;
      changed.current = false;
      pick(indexForX(e.x, w), true);
    },
    onUpdate: (e) => pick(indexForX(e.x, w), true),
    onDeactivate: (e) => {
      if (!e.canceled) pick(indexForX(e.x, w), true);
    },
  });
  if (rates.length !== 3)
    return (
      <Txt kind="caption" tone="soft">
        بانتظار خطط التسعير…
      </Txt>
    );
  const top = useSmall ? 21 : 25;
  return (
    <View style={{ marginTop: useSmall ? 1 : 3 }}>
      <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
        <View
          collapsable={false}
          testID="profit-slider"
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={[rtlRow, { alignItems: "stretch", minHeight: useSmall ? 59 : 69 }]}
        >
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: "12.5%",
              right: "12.5%",
              top: top - 2,
              height: 4,
              backgroundColor: c.track,
              borderRadius: 4,
            }}
          >
            <Animated.View
              style={[{ position: "absolute", right: 0, height: 4, borderRadius: 4, backgroundColor: fx[stop], opacity: 0.76 }, track]}
            />
          </View>
          {points.map(({ key, name, amount }, k) => {
            const Icon = [Heart, Flame, Scale, TriangleAlert][k];
            return (
              <Pressable
                key={key}
                testID={key === "zero" ? "item-zero" : "item-plan-" + key}
                accessibilityRole="button"
                accessibilityLabel={name}
                accessibilityHint={formatMoney(amount)}
                accessibilityState={{ selected: k === i, disabled: !!busy }}
                disabled={busy}
                onPress={() => pick(k)}
                style={{ flex: 1, alignItems: "center", paddingTop: top - 14 }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    opacity: k === i && w ? 0 : 1,
                    backgroundColor: c.surface,
                    borderWidth: 1.5,
                    borderColor: c.line,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Icon size={16} color={c.inkSoft} />
                </View>
                <Txt
                  kind="caption"
                  style={{
                    marginTop: useSmall ? 4 : 6,
                    fontSize: Math.round((useSmall ? 12 : 14) * Math.min(scale, 1.15)),
                    lineHeight: Math.round(20 * scale),
                    fontFamily: k === i ? font.bold : font.regular,
                    color: k === i ? tone : c.inkSoft,
                    textAlign: "center",
                  }}
                >
                  {name}
                </Txt>
              </Pressable>
            );
          })}
          {i >= 0 && w > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.orb,
                {
                  width: size,
                  height: size,
                  top: top - size / 2,
                  backgroundColor: (dark ? nightTint : tint)[stop],
                  borderColor: fx[stop] + "77",
                },
                pos,
              ]}
            >
              <ProfitArt key={i + "-" + repeat} size={useSmall ? 28 : 34} color={fx[stop]} index={i} />
            </Animated.View>
          )}
        </View>
      </GestureDetector>
      <Animated.View
        key={String(active)}
        style={
          !reduced
            ? {
                animationName: {
                  from: { opacity: 0.15, transform: [{ translateY: 4 }] },
                  to: { opacity: 1, transform: [{ translateY: 0 }] },
                },
                animationDuration: 330,
              }
            : undefined
        }
      >
        <Txt
          kind="caption"
          style={{ textAlign: "center", fontSize: (useSmall ? 11.5 : 13) * scale, lineHeight: (useSmall ? 18 : 22) * scale, color: tone }}
        >
          {describe(rates, i, profit)}
        </Txt>
      </Animated.View>
    </View>
  );
}
const styles = StyleSheet.create({
  orb: { position: "absolute", left: 0, borderRadius: 30, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
