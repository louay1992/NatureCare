import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedProps, useSharedValue, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { GradientFill, PumpCounter } from "@naturecare/ui";
import { keepUnit } from "../../design/format";
import { Txt } from "../../design/kit";
import { timing } from "../../design/motion";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { Progress } from "../plus/Progress";
import { rtlRow } from "../storefront/controls";
import type { GoalPreview } from "./GoalDeck";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const dialRadius = 45;
const dialLength = 1.5 * Math.PI * dialRadius;
const dialPath = "M92.82 88.82 A45 45 0 1 0 29.18 88.82";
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
  const s = useStyles();
  const scale = useTextScale();
  const confirmed = ratioFor(item.fraction);
  const first = useRef(!!onEntry);
  const [waiting, setWaiting] = useState(first.current && !reduced && confirmed != null);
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
  const shown = (value: number) => waiting && rolling ? 0 : value;
  const narrow = width != null && (width < 193 || (width < 252 && scale > 1.2));
  const dialSize = width == null || narrow ? 92 : Math.min(134, Math.floor(width * 0.45));
  const detail = item.progressDetail;
  const numbers = item.meter;
  const showRemaining = numbers?.remaining != null && numbers.remainingUnit && numbers.remaining < 100000000;
  const showDelivered = numbers && Math.max(numbers.current, numbers.target) < 100000000;
  const deliveredSize = numbers?.currency || (numbers && Math.max(numbers.current, numbers.target) >= 10000) ? 12 : 14;
  const percent = confirmed == null ? null : goalPercent(confirmed);
  const percentage = (face: boolean) => percent == null ? null : (
    <View style={s.percentLine} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <PumpCounter value={shown(percent)} color={face ? c.onHero : c.brand} size={face ? 28 : 13}
        currency={false} accessible={false} still={!rolling} pace="brisk" testID={testID && `${testID}-percent-counter`} />
      <Txt kind={face ? "small" : "caption"} tone={face ? "onHero" : "brand"} style={s.bold}>%</Txt>
    </View>
  );

  return (
    <View style={!compact && !narrow ? s.row : s.stack}>
      {!compact && confirmed != null && <View style={[s.dial, narrow ? s.dialWide : { width: dialSize }]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <View style={StyleSheet.absoluteFill}><GradientFill colors={[c.heroTo, c.heroFrom]} /></View>
        <View style={{ width: dialSize, height: dialSize }}>
          <GoalDial fraction={fraction} testID={testID && `${testID}-dial`} />
          <View style={s.dialCopy}>
            {percentage(true)}
            <Txt kind="caption" tone="onHero" style={s.dialCaption}>إنجاز مؤكّد</Txt>
          </View>
        </View>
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
          label={item.progressLabel ?? item.progress ?? item.title} height={5} testID={testID && `${testID}-progress`} />}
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

function GoalDial({ fraction, testID }: { fraction: SharedValue<number>; testID?: string }) {
  const c = usePalette();
  const stroke = useAnimatedProps(() => ({
    strokeDashoffset: dialLength * (1 - fraction.get()),
    opacity: fraction.get() > 0 ? 1 : 0,
  }));
  return (
    <Svg viewBox="0 0 122 122" width="100%" height="100%" accessible={false}>
      <Path d={dialPath} fill="none" stroke={c.heroMuted} opacity={0.25} strokeWidth={8} strokeLinecap="round" />
      <AnimatedPath d={dialPath} fill="none" stroke={c.gold} strokeWidth={8} strokeLinecap="round"
        strokeDasharray={[dialLength, dialLength]} animatedProps={stroke} testID={testID} />
    </Svg>
  );
}

const useStyles = themedStyles((c, r) => StyleSheet.create({
  row: { ...rtlRow, alignItems: "center", gap: space.sm },
  stack: { gap: space.xs },
  dial: { backgroundColor: c.heroFrom, overflow: "hidden", borderRadius: r.md, borderCurve: "continuous", alignItems: "center" },
  dialWide: { alignSelf: "stretch" },
  dialCopy: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", paddingBottom: space.xs },
  dialCaption: { textAlign: "center" },
  percentLine: { flexDirection: "row", direction: "ltr", alignItems: "baseline" },
  compactPercent: { alignSelf: "flex-end", paddingHorizontal: space.xs, borderRadius: r.sm, backgroundColor: c.brandSoft },
  numberLine: { ...rtlRow, alignItems: "baseline", gap: space.xs, flexWrap: "wrap" },
  targetLine: { ...rtlRow, alignItems: "baseline", gap: space.xs },
  facts: { flex: 1, minWidth: 0, gap: space.xs },
  bold: { fontFamily: font.bold },
}));
