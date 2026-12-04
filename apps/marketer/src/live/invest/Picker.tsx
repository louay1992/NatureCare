// Pieces shared by the three ways of taking part (a product's pieces, a campaign's shares, a basket): the head of a
// picker whose thumbnail answers each change of the count, the server's preview while it is on its way, and what to do
// when the investment wallet is short. A transfer is never hidden inside a participation: it is offered as its own,
// explicit operation that she reviews and confirms.
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { ArrowLeftRight, ArrowDownToLine } from "lucide-react-native";
import { duration, SkeletonBlock } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { EASE_OUT, ReduceMotion } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { limitedHome } from "./gate";
import { Line, money, Panel, rtl, tabular, Thumb } from "./parts";
import type { InvestRoute } from "./routes";
import { useInvest } from "./session";

/**
 * The product being chosen from, with the chosen count on its thumbnail. Each change of the count makes the thumbnail
 * and its badge answer once (a 5% swell: duration.press up, duration.feedback back): transform only, on a fixed-size box, so nothing around
 * it moves and the count itself is never animated. Reduced motion: the badge just shows the new count.
 */
export function PickHead({ image, name, caption, count, countLabel }: { image: string | null | undefined; name: string; caption?: string; count: number | null; countLabel: string }) {
  const color = usePalette();
  const scale = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (count == null) return;
    scale.set(withSequence(
      withTiming(1.05, { duration: duration.press, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
      withTiming(1, { duration: duration.feedback, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    ));
  }, [count, scale]);
  const swell = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <View style={[rtl, { gap: space.md }]}>
      <Animated.View style={[{ width: 72, height: 72 }, swell]}>
        <Thumb uri={image} name={name} size={72} />
        <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: "absolute", left: -6, top: -6, minWidth: 30, height: 30, paddingHorizontal: 6, borderRadius: 15,
          backgroundColor: color.gold, borderWidth: 2, borderColor: color.surface, alignItems: "center", justifyContent: "center" }}>
          <Txt kind="caption" style={[{ fontFamily: "ArabicBold", color: color.ink }, tabular]} maxFontSizeMultiplier={1.2}>{count == null ? "—" : `×${count}`}</Txt>
        </View>
      </Animated.View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {/* Three lines: a long product name is not cut at a larger text size. */}
        <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={3}>{name}</Txt>
        {!!caption && <Txt kind="caption" tone="soft">{caption}</Txt>}
        <Txt kind="caption" tone="brand" accessibilityLiveRegion="polite">{countLabel}</Txt>
      </View>
    </View>
  );
}

/** Rows of a preview that has not arrived yet: the same heights as its lines, so the sheet keeps its shape. */
export function PreviewSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View accessible accessibilityLabel="جارٍ طلب المعاينة من الخادم" accessibilityState={{ busy: true }} style={{ gap: 14 }}>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={[rtl, { justifyContent: "space-between" }]}><SkeletonBlock width="36%" height={12} /><SkeletonBlock width="40%" height={14} /></View>)}
    </View>
  );
}

/**
 * The investment wallet is short for what she chose. The way forward is said plainly and stays a separate operation:
 * a transfer from her financial balance (opened with the missing amount already written, to review and confirm there),
 * or a deposit. Nothing is moved from here.
 */
export function Shortfall({ shortfall, currency, purpose, go, testID = "invest-shortfall" }: {
  shortfall: number; currency: string; purpose: string; go: (route: InvestRoute) => void; testID?: string;
}) {
  const { home, hidden } = useInvest();
  const limited = limitedHome(home);
  const canTransfer = home.features.transfers && !limited;
  const canDeposit = (home.features.cash_deposit || home.features.shamcash) && !limited;
  const enough = home.financial.available >= shortfall;
  return (
    <Panel tone="gold" testID={testID} style={{ gap: space.sm }}>
      <Txt style={{ fontFamily: "ArabicBold" }}>ينقص محفظة استثماراتي {money(shortfall, currency, hidden)}</Txt>
      <Txt kind="small" tone="soft">أضيفي المبلغ إلى المحفظة أولاً، ثم عودي للتأكيد. التحويل عملية مستقلة تراجعينها وتؤكدينها بنفسكِ؛ لا يُسحب شيء من رصيدكِ المالي تلقائياً.</Txt>
      {canTransfer && <Line label="المتاح في الرصيد المالي" value={money(home.financial.available, currency, hidden)} note={enough ? undefined : "لا يغطي المبلغ الناقص كله."} />}
      {canTransfer && (
        <Button small variant="secondary" icon={ArrowLeftRight} title={`تحويل ${hidden ? "المبلغ الناقص" : money(shortfall, currency)} من الرصيد المالي`}
          onPress={() => go({ k: "transfer", direction: "to_invest", amount: shortfall, reason: `ينقص محفظة استثماراتي ${hidden ? "مبلغ" : money(shortfall, currency)} ${purpose}. بعد التحويل عودي لتأكيد المشاركة.` })} />
      )}
      {canDeposit && <Button small variant="ghost" icon={ArrowDownToLine} title="إيداع في المحفظة" onPress={() => go({ k: "depositNew" })} />}
      {!canTransfer && !canDeposit && <Txt kind="small" tone="soft">التحويل والإيداع غير متاحين الآن.</Txt>}
    </Panel>
  );
}

/** Closes a sheet from outside once it is free to close: a sheet ignores a close asked while it is still busy, so the
 * request waits for the render in which `busy` has been cleared. */
export function useCloseWhenFree(busy: boolean) {
  const closer = useRef<(() => void) | null>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => { if (asked && !busy) closer.current?.(); }, [asked, busy]);
  return { closer, close: () => setAsked((n) => n + 1) };
}
