import { rewardVoucherLabels, type RewardVoucherKind } from "./rewardVoucherModel";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { markRelief, NatureCareFlower } from "@naturecare/ui";
import { formatQty } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { isDark } from "../../design/palettes";
import { usePalette, useThemeName } from "../../design/Theme";

export type WheelDialPrize = { id: string; kind: "cash" | "points" | RewardVoucherKind; label: string; value: number; remaining: number };
type WheelDialDraw = { id: string; prize_id: string };
type WheelPlan = { draw: string; count: number; sector: number; stop: number };

const CENTER = 180;
const FACE = 153;
const TURN = 360;
const POINTER = -90;
const VIEWBOX = { width: "100%", height: "100%", viewBox: "0 0 360 360" } as const;
const STROKES = Array.from({ length: 48 }, (_, index) => POINTER + index * TURN / 48);

function polar(radius: number, degrees: number) {
  const radians = degrees * Math.PI / 180;
  return { x: CENTER + radius * Math.cos(radians), y: CENTER + radius * Math.sin(radians) };
}

function positiveDegrees(angle: number) {
  return ((angle % TURN) + TURN) % TURN;
}

/** Paints the result the server has already saved. The pointer and centre medallion stay in place. */
export function RewardWheelDial({ prizes, draw, skip, hidden = false, onSettled }: {
  prizes: readonly WheelDialPrize[];
  draw?: WheelDialDraw | null;
  skip: boolean;
  hidden?: boolean;
  onSettled: () => void;
}) {
  const c = usePalette();
  const dark = isDark(useThemeName());
  const reduced = useReducedMotionSetting();
  const id = `dial${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const angle = useSharedValue(0);
  const [width, setWidth] = useState(0);
  const planned = useRef<WheelPlan | null>(null);
  const completed = useRef<string | null>(null);
  const callback = useRef(onSettled);
  const drawId = draw?.id;
  const count = prizes.length;
  const sector = draw ? prizes.findIndex((prize) => prize.id === draw.prize_id) : -1;

  useEffect(() => { callback.current = onSettled; }, [onSettled]);

  const settle = useCallback((drawKey: string) => {
    if (planned.current?.draw !== drawKey || completed.current === drawKey) return;
    completed.current = drawKey;
    callback.current();
  }, []);

  useEffect(() => {
    if (!drawId) { planned.current = null; return; }
    let plan = planned.current;
    if (plan?.draw !== drawId || plan.count !== count || plan.sector !== sector) {
      const current = angle.get();
      const stopAt = sector < 0 ? current : current + TURN * 4 + positiveDegrees(-sector * TURN / count - current);
      plan = { draw: drawId, count, sector, stop: stopAt };
      planned.current = plan;
    }
    if (completed.current === drawId || skip || reduced || sector < 0) {
      angle.set(plan.stop);
      settle(drawId);
      return;
    }
    angle.set(withTiming(plan.stop, { duration: 2450, easing: Easing.bezier(0.33, 0.02, 0.14, 1), reduceMotion: ReduceMotion.System }, (finished) => {
      if (finished) scheduleOnRN(settle, drawId);
    }));
    return () => cancelAnimation(angle);
  }, [angle, count, drawId, reduced, sector, settle, skip]);

  const rotation = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  const sweep = count ? TURN / count : TURN;
  const logoSize = Math.round((width || 280) * 0.134);
  const fontSize = Math.max(10, Math.min(20, 118 / Math.max(1, count)));
  const unit = (width || 304) / 360;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel="قرص الجوائز"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.dial} testID="reward-wheel-dial">
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <Svg {...VIEWBOX}>
          <Defs>
            <LinearGradient id={`${id}rim`} x1="5%" x2="85%" y1="10%" y2="100%">
              <Stop offset="0" stopColor={c.goldSoft} />
              <Stop offset="0.34" stopColor={c.gold} />
              <Stop offset="0.65" stopColor={c.goldInk} />
              <Stop offset="1" stopColor={c.gold} />
            </LinearGradient>
          </Defs>
          <Circle cx={CENTER} cy={CENTER + 5} r={167} fill={c.ink} opacity={0.14} />
          <Circle cx={CENTER} cy={CENTER} r={168} fill={`url(#${id}rim)`} stroke={c.lineStrong} strokeWidth={2} />
          <Circle cx={CENTER} cy={CENTER} r={159} fill={c.brandDeep} />
          {STROKES.map((tick, index) => {
            const start = polar(index % 4 === 0 ? 160 : 162, tick);
            const end = polar(165, tick);
            return <Path key={tick} d={`M${start.x} ${start.y}L${end.x} ${end.y}`} stroke={c.surface} strokeWidth={index % 4 === 0 ? 1.65 : 0.9} opacity={0.68} />;
          })}
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, rotation]}>
          <Svg {...VIEWBOX}>
            <Defs>
              <RadialGradient id={`${id}finish`} cx="50%" cy="50%" rx="54%" ry="54%">
                <Stop offset="0" stopColor={c.surface} stopOpacity={0.25} />
                <Stop offset="0.7" stopColor={c.surface} stopOpacity={0} />
                <Stop offset="1" stopColor={c.ink} stopOpacity={0.17} />
              </RadialGradient>
            </Defs>
            <Circle cx={CENTER} cy={CENTER} r={FACE} fill={c.surfaceAlt} />
            {prizes.map((prize, index) => {
              const degrees = POINTER + index * sweep;
              const start = polar(FACE, degrees - sweep / 2);
              const end = polar(FACE, degrees + sweep / 2);
              const fill = prize.remaining <= 0 ? c.surfaceAlt : index % 2 === 0 ? c.brandSoft : c.goldSoft;
              const position = polar(103, degrees);
              const heading = degrees > 0 && degrees < 180 ? degrees + 270 : degrees + 90;
              const ink = prize.remaining <= 0 ? c.inkSoft : c.ink;
              return <G key={prize.id}>
                {count === 1 ? <Circle cx={CENTER} cy={CENTER} r={FACE} fill={fill} /> :
                  <Path d={`M${CENTER} ${CENTER}L${start.x} ${start.y}A${FACE} ${FACE} 0 ${sweep > 180 ? 1 : 0} 1 ${end.x} ${end.y}Z`}
                    fill={fill} stroke={c.brandDeep} strokeOpacity={0.38} strokeWidth={1.5} />}
                <G transform={`translate(${position.x} ${position.y}) rotate(${heading})`}>
                  <G transform={`translate(-10 ${-fontSize * 2.1 - 10})`}>
                    {prize.kind === "cash" ? <>
                      <Circle cx={10} cy={10} r={9} fill="none" stroke={ink} strokeWidth={1.6} />
                      <Path d="M7 7H12Q15 7 15 10Q15 13 12 13H6M10 4V16" fill="none" stroke={ink} strokeWidth={1.5} strokeLinecap="round" />
                    </> : <Path d="M10 1L12.8 6.8L19 7.7L14.5 12L15.6 18.3L10 15.3L4.4 18.3L5.5 12L1 7.7L7.2 6.8Z"
                      fill="none" stroke={ink} strokeWidth={1.5} strokeLinejoin="round" />}
                  </G>
                </G>
              </G>;
            })}
            <Circle cx={CENTER} cy={CENTER} r={FACE} fill={`url(#${id}finish)`} />
            <Circle cx={CENTER} cy={CENTER} r={FACE} fill="none" stroke={c.gold} strokeWidth={2} />
          </Svg>
          {/* Android SVG text lays out glyph paths separately. Native Text shapes each Arabic word
              as one run; keeping it in this same rotating layer preserves the server's sector. */}
          {prizes.map((prize, index) => {
            const degrees = POINTER + index * sweep;
            const position = polar(103, degrees);
            const heading = degrees > 0 && degrees < 180 ? degrees + 270 : degrees + 90;
            const color = prize.remaining <= 0 ? c.inkSoft : c.ink;
            const labelWidth = (count <= 2 ? 104 : Math.min(104, 180 * Math.sin(Math.PI / count))) * unit;
            return <View key={prize.id} testID={`reward-wheel-label-${prize.id}`} style={[styles.label, {
              left: position.x * unit - labelWidth / 2,
              top: (position.y - fontSize * 1.25) * unit,
              width: labelWidth,
              height: fontSize * 2.8 * unit,
              transform: [{ rotate: `${heading}deg` }],
              transformOrigin: `50% ${fontSize * 1.25 * unit}px`,
            }]}>
              <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[styles.labelText, {
                color, fontSize: fontSize * unit, lineHeight: fontSize * 1.5 * unit,
              }]}>
                {prize.kind === "cash" ? "رصيد" : prize.kind === "points" ? "نقاط" : ({ delivery_min: "توصيل", gift_min: "هدية", product_delivery: "منتج", invoice_percent: "خصم %", product_amount: "خصم", product_credit: "قسيمة" }[prize.kind] ?? rewardVoucherLabels[prize.kind])}
              </Text>
              {!((hidden && prize.kind !== "points") || count > 12 || ["delivery_min", "gift_min", "product_delivery"].includes(prize.kind)) && <Text
                allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[styles.labelText, {
                  color, fontSize: fontSize * 0.82 * unit, lineHeight: fontSize * 1.3 * unit,
                }]}>{formatQty(prize.value)}{prize.kind === "invoice_percent" ? "٪" : ""}</Text>}
            </View>;
          })}
        </Animated.View>
        <Svg {...VIEWBOX} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`${id}pin`} x1="0%" x2="90%" y1="5%" y2="90%">
              <Stop offset="0" stopColor={c.goldSoft} />
              <Stop offset="0.56" stopColor={c.gold} />
              <Stop offset="1" stopColor={c.goldInk} />
            </LinearGradient>
          </Defs>
          <Path d="M159 5H201L180 48Z" fill={`url(#${id}pin)`} stroke={c.brandDeep} strokeWidth={2.2} strokeLinejoin="round" />
          <Circle cx={CENTER} cy={CENTER + 3} r={41} fill={c.brandDeep} opacity={0.22} />
          <Circle cx={CENTER} cy={CENTER} r={40} fill={c.gold} stroke={c.brandDeep} strokeWidth={1.5} />
          <Circle cx={CENTER} cy={CENTER} r={34} fill={c.surface} stroke={c.goldInk} strokeWidth={1.25} />
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <NatureCareFlower size={logoSize} relief={markRelief(c.brand, dark).flower} shade={0.55} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Yoga resolves aspectRatio before maxWidth on Android. Cap both axes so the SVG's
  // centred viewBox and the absolute native labels share the same square coordinates.
  dial: { width: "100%", maxWidth: 304, maxHeight: 304, aspectRatio: 1, alignSelf: "center" },
  center: { alignItems: "center", justifyContent: "center" },
  label: { position: "absolute", direction: "ltr" },
  labelText: { fontFamily: "ArabicBold", textAlign: "center", writingDirection: "rtl", includeFontPadding: false },
});
