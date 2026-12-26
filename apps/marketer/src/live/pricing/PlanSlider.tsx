import React, { useState, useRef } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, withTiming, Easing } from "react-native-reanimated";
import { Flame, Scale, TriangleAlert, Pencil } from "lucide-react-native";
import { Landing, useReduceMotion } from "@naturecare/ui";
import { useThemeName, useTextScale } from "../../design/Theme";
import { isDark } from "../../design/palettes";
import { Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { useFeedback } from "../../design/Feedback";
import { ProfitArt } from "../storefront/ProfitArt";
import { ProfitGesture } from "../storefront/ProfitGesture";
import { useProfitPalette } from "../storefront/profitPalette";
import { rtlRow } from "../storefront/controls";
import type { Desk } from "./desk";

const colors = ["#ff6b22", "#17a279", "#ec9a24", "#9562d6"];
const labels = ["بيع سريع", "متوازن", "ربح أعلى", "مخصّص"];
const hint = ["ربح أخفّ وسعر أوفر لزبائنكِ", "توازن بين ربحكِ وسعر الزبون", "ربح أكبر للقطعة وقد يصبح البيع أبطأ"];
const ease = Easing.bezier(0.22, 0.85, 0.25, 1);
export function usePlanColors() {
  const dark = isDark(useThemeName());
  return {
    ...useProfitPalette(),
    dark,
    violet: dark ? "#dbbcff" : "#7151aa",
    lilac: dark ? "#382c4b" : "#f2ecfc",
    soft: dark ? "#142529" : "#f4f6f3",
    honey: dark ? "#503719" : "#fff0d9",
    gold: dark ? "#ffd194" : "#8f470a",
  };
}
export function planStops(d: Desk) {
  return (d.audience === "team" ? [...d.plans].reverse() : d.plans).map((p, i) => ({
    key: p.key,
    name: d.audience === "team" || ["بيع أسرع", "توازن", "ربح أعلى"].includes(p.name) ? labels[i] : p.name,
  }));
}
export function PlanSlider({
  desk,
  active,
  origin,
  source,
  busy,
  onPick,
}: {
  desk: Desk;
  active: string;
  origin?: string;
  source?: string;
  busy: boolean;
  onPick: (key: string) => void;
}) {
  const c = usePlanColors(),
    reduced = useReduceMotion(),
    haptic = useFeedback(),
    scale = useTextScale(),
    { width } = useWindowDimensions();
  const [w, setW] = useState(0),
    [repeat, replay] = useState(0);
  const last = useRef(-1);
  const points = planStops(desk);
  if (origin) points.push({ key: "custom", name: labels[3] });
  const n = points.length,
    i = Math.max(
      0,
      points.findIndex((x) => x.key === active),
    ),
    base = points.find((p) => p.key === origin)?.name ?? source;
  const tone = (c.dark ? ["#ffb877", "#88ebc5", "#ffd37a", c.violet] : ["#b33d0c", "#117953", "#965006", c.violet])[i];
  const tint = (c.dark ? ["#50311e", "#20493e", "#4c3b19", c.lilac] : ["#fff1df", "#dff8ef", "#fff2cf", c.lilac])[i];
  const step = w / n,
    ms = reduced || !w ? 0 : 340;
  const pos = useAnimatedStyle(
    () => ({ transform: [{ translateX: withTiming(w - step * (i + 0.5) - 23, { duration: ms, easing: ease }) }] }),
    [w, i, step, ms],
  );
  const track = useAnimatedStyle(() => ({ width: withTiming(i * step, { duration: ms, easing: ease }) }), [i, step, ms]);
  const choose = (k: number, drag = false) => {
    if (busy || !points[k] || (drag && last.current === k)) return;
    last.current = k;
    if (i === k && !drag) replay((r) => r + 1);
    else onPick(points[k].key);
    haptic();
  };
  const message =
    i === 3
      ? source && origin === "template"
        ? "نسختكِ الخاصة من «" + source + "»"
        : "نسختكِ الخاصة · نسب «" + base + "» لم تتغيّر"
      : desk.audience === "team"
        ? ["هامش أخفّ للمسوّقات", "توازن بين ربحكِ وسعر المسوّقة", "هامش أعلى يرفع السعر على المسوّقة"][i]
        : hint[i];
  return (
    <View style={{ borderRadius: 21, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, padding: 9 }}>
      <ProfitGesture
        enabled={!busy && w > 0}
        move={(x, start) => {
          if (start) last.current = i;
          choose(Math.max(0, Math.min(n - 1, Math.floor((w - x) / step))), true);
        }}
      >
        <View
          testID="pricing-plan"
          accessibilityRole="radiogroup"
          accessibilityLabel="خطة النسب"
          collapsable={false}
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={[rtlRow, { alignItems: "stretch", minHeight: 72 }]}
        >
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 23,
              left: step / 2,
              right: step / 2,
              height: 4,
              backgroundColor: c.track,
              borderRadius: 4,
              transitionProperty: ["left", "right"],
              transitionDuration: ms,
            }}
          >
            <Animated.View
              style={[{ position: "absolute", right: 0, height: 4, borderRadius: 4, backgroundColor: colors[i], opacity: 0.76 }, track]}
            />
          </Animated.View>
          {points.map((p, k) => {
            const Icon = [Flame, Scale, TriangleAlert, Pencil][k];
            return (
              <Pressable
                key={p.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: i === k, disabled: busy }}
                aria-checked={i === k}
                accessibilityLabel={p.name}
                disabled={busy}
                testID={"pricing-plan-" + p.key}
                onPress={() => choose(k)}
                style={({ pressed }) => ({ flex: 1, paddingTop: 11, alignItems: "center", opacity: pressed ? 0.65 : 1 })}
              >
                <View
                  style={{
                    height: 28,
                    width: 28,
                    borderRadius: 14,
                    opacity: i === k && w ? 0 : 1,
                    backgroundColor: c.surface,
                    borderWidth: 1,
                    borderColor: c.line,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon size={16} color={c.inkSoft} />
                </View>
                <Txt
                  kind="caption"
                  style={{
                    fontSize: (width < 366 ? 12 : 14) * scale,
                    fontFamily: i === k ? font.bold : font.regular,
                    textAlign: "center",
                    marginTop: 8,
                    color: k === i ? tone : c.inkSoft,
                  }}
                >
                  {p.name}
                </Txt>
              </Pressable>
            );
          })}
          {!!w && (
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  top: 2,
                  left: 0,
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: tint,
                  borderColor: colors[i] + "77",
                  borderWidth: 1,
                },
                pos,
              ]}
            >
              <ProfitArt key={i + "-" + repeat} size={34} index={i + 1} color={colors[i]} />
            </Animated.View>
          )}
        </View>
      </ProfitGesture>
      <Landing key={active} ms={reduced ? 0 : 290}>
        <Txt
          testID="pricing-caption"
          accessibilityLiveRegion="polite"
          kind="caption"
          style={{ textAlign: "center", fontSize: (width < 366 ? 12 : 13) * scale, color: tone, lineHeight: 22 * scale }}
        >
          {message}
        </Txt>
      </Landing>
    </View>
  );
}
