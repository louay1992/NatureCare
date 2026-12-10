import React, { useEffect, useId, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { cancelAnimation, interpolateColor, useAnimatedProps, useSharedValue, type SharedValue } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { PumpCounter } from "@naturecare/ui";
import { keepUnit } from "../../design/format";
import { Txt } from "../../design/kit";
import { timing } from "../../design/motion";
import { usePalette, useTextScale } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { Progress } from "../plus/Progress";
import { rtlRow } from "../storefront/controls";
import type { GoalPreview } from "./GoalDeck";
import { goalDialLayout } from "./GoalGalleryWaiting";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const dialRadius = 38;
const dialLength = (4 * Math.PI / 3) * dialRadius;
const dialPath = "M86.909 66 A38 38 0 1 0 21.091 66";
const progressDuration = 360;

function ratioFor(value: number | null) {
  return value == null || !Number.isFinite(value) ? null : Math.max(0, Math.min(1, value));
}

export function goalPercent(value: number) {
  const ratio = ratioFor(value) ?? 0;
  return ratio === 1 ? 100 : Math.min(99, Math.round(ratio * 100));
}

/** Both shapes read this same value. The pump receives the target only once per change so its wheels can settle. */
export function GoalMeter({ item, width, animate, onEntry, reduced, compact = false, testID }: {
  item: GoalPreview; width?: number; animate: boolean; onEntry?: () => void; reduced: boolean; compact?: boolean; testID?: string;
}) {
  const c = usePalette();
  const scale = useTextScale() * useWindowDimensions().fontScale;
  const confirmed = ratioFor(item.fraction);
  const first = useRef(!!onEntry);
  const [waiting, setWaiting] = useState(!!onEntry && !reduced && confirmed != null);
  const fraction = useSharedValue(waiting ? 0 : confirmed ?? 0);
  useEffect(() => {
    if (!first.current) return;
    onEntry?.();
    first.current = false;
  }, [onEntry]);
  useEffect(() => {
    if (!waiting) return;
    const frame = requestAnimationFrame(() => setWaiting(false));
    return () => cancelAnimationFrame(frame);
  }, [waiting]);
  useEffect(() => {
    if (reduced || !animate) {
      cancelAnimation(fraction);
      fraction.set(confirmed ?? 0);
    } else if (!waiting) fraction.set(timing(confirmed ?? 0, progressDuration));
  }, [animate, confirmed, fraction, reduced, waiting]);
  const rolling = animate && !reduced;
  const instantValue = rolling ? undefined : confirmed ?? 0;
  const shown = (value: number) => waiting && rolling ? 0 : value;
  const { stacked: narrow, dialWidth: dialSize, dialHeight } = goalDialLayout(width, scale);
  const detail = item.progressDetail;
  const numbers = item.meter;
  const showRemaining = numbers?.remaining != null && numbers.remainingUnit && numbers.remaining < 100000000;
  const showDelivered = numbers && Math.max(numbers.current, numbers.target) < 100000000;
  const deliveredSize = numbers?.currency || (numbers && Math.max(numbers.current, numbers.target) >= 10000) ? 12 : 14;
  const percent = confirmed == null ? null : goalPercent(confirmed);
  const percentage = (face: boolean) => percent == null ? null : (
    <View style={s.percentLine} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <PumpCounter value={shown(percent)} color={face ? c.ink : c.goldInk} size={face ? Math.floor(dialSize * 0.25) : 13}
        currency={false} accessible={false} still={!rolling} pace="brisk" testID={testID && `${testID}-percent-counter`} />
      <Txt kind={face ? "small" : "caption"} tone="gold" style={s.bold}>%</Txt>
    </View>
  );

  return (
    <View style={!compact && !narrow ? s.row : s.stack}>
      {!compact && confirmed != null && <View style={[s.dial, narrow ? s.dialWide : { width: dialSize }]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <View style={{ width: dialSize, height: dialHeight }}>
          <GoalDial fraction={fraction} instantValue={instantValue} testID={testID && `${testID}-dial`} />
          <View style={s.dialCopy}>{percentage(true)}</View>
        </View>
        <Txt kind="caption" tone="soft" style={s.dialCaption}>إنجاز مؤكّد</Txt>
      </View>}
      <View style={s.facts}>
        {compact && <View style={s.compactPercent}>{percentage(false)}</View>}
        {!compact && !!item.remaining && <View testID={testID && `${testID}-remaining`} accessibilityLabel={item.remaining}>
          {showRemaining && numbers?.remaining != null ? <>
            <Txt kind="caption" tone="soft">المتبقي لتحقيق الهدف</Txt>
            <View style={s.numberLine}>
              <PumpCounter value={shown(numbers.remaining)} color={c.ink}
                size={numbers.remaining >= 1000000 ? 15 : numbers.currency ? 19 : 22}
                currency={false} accessible={false} still={!rolling} pace="brisk" />
              <Txt kind="small" style={s.bold}>{numbers.remainingUnit}</Txt>
            </View>
          </> : <Txt kind="small" style={s.bold}>{keepUnit(item.remaining)}</Txt>}
        </View>}
        {percent != null && <Progress value={percent / 100} animatedValue={fraction}
          instantValue={instantValue} label={item.progressLabel ?? item.progress ?? item.title} track={c.fieldLine} height={5} testID={testID && `${testID}-progress`} />}
        {showDelivered && numbers ? <View>
          <View style={s.numberLine}>
            <PumpCounter value={shown(numbers.current)} color={c.brand} size={deliveredSize} currency={false} accessible={false} still={!rolling} pace="brisk" />
            <View style={s.targetLine}>
              <Txt kind="caption" tone="soft">من</Txt>
              <PumpCounter value={shown(numbers.target)} color={c.brand} size={deliveredSize} currency={false} accessible={false} still={!rolling} pace="brisk" />
              {numbers.currency && <Txt kind="caption" tone="soft">ل.س</Txt>}
            </View>
          </View>
          {!!detail?.unit && <Txt kind="caption" tone="soft">{detail.unit}</Txt>}
        </View> : <View>
          <Txt kind="small" tone="brand" numeric style={s.bold}>{keepUnit(detail?.value ?? item.progress ?? "التقدّم غير متاح")}</Txt>
          {!!detail?.unit && <Txt kind="caption" tone="soft">{detail.unit}</Txt>}
        </View>}
        {compact && !!item.remaining && <Txt kind="caption" style={s.bold}>{keepUnit(item.remaining)}</Txt>}
      </View>
    </View>
  );
}

function GoalDial({ fraction, instantValue, testID }: { fraction: SharedValue<number>; instantValue?: number; testID?: string }) {
  const c = usePalette();
  const gold = `goal-gold-${useId().replace(/[^\w-]/g, "")}`;
  const stroke = useAnimatedProps(() => ({
    strokeDashoffset: dialLength * (1 - fraction.get()),
    opacity: fraction.get() > 0 ? 1 : 0,
  }));
  const fill = {
    d: dialPath, fill: "none", stroke: `url(#${gold})`, strokeWidth: 5, strokeLinecap: "round" as const,
    strokeDasharray: [dialLength, dialLength], testID,
  };
  return (
    <Svg viewBox="0 0 108 72" width="100%" height="100%" accessible={false}>
      <Defs>
        <LinearGradient id={gold} x1={0} y1={0} x2={108} y2={72} gradientUnits="userSpaceOnUse">
          <Stop offset={0} stopColor={interpolateColor(0.10, [0, 1], [c.goldInk, c.gold])} />
          <Stop offset={1} stopColor={c.goldInk} />
        </LinearGradient>
      </Defs>
      <Path d={dialPath} fill="none" stroke={c.fieldLine} strokeWidth={4} strokeLinecap="round" />
      {instantValue == null
        ? <AnimatedPath {...fill} animatedProps={stroke} />
        : <Path {...fill} strokeDashoffset={dialLength * (1 - instantValue)} opacity={instantValue > 0 ? 1 : 0} />}
    </Svg>
  );
}

const s = StyleSheet.create({
  row: { ...rtlRow, alignItems: "center", gap: space.sm },
  stack: { gap: space.xs },
  dial: { alignItems: "center" },
  dialWide: { alignSelf: "stretch" },
  dialCopy: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", paddingTop: space.sm },
  dialCaption: { textAlign: "center" },
  percentLine: { flexDirection: "row", direction: "ltr", alignItems: "baseline" },
  compactPercent: { alignSelf: "flex-end" },
  numberLine: { ...rtlRow, alignItems: "baseline", gap: space.xs, flexWrap: "wrap" },
  targetLine: { ...rtlRow, alignItems: "baseline", gap: space.xs },
  facts: { flex: 1, minWidth: 0, gap: space.xs },
  bold: { fontFamily: font.bold },
});
