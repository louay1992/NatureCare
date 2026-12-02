// Pieces of the NatureCare club screen (screens/Programme.tsx): the store offer card with its admin tag, the loading
// skeleton shaped like the store, and the points history grouped by day. Rows and cards are memoised with stable
// callbacks from the screen, so a favourite toggle or a minute tick re-renders only what changed.
import React, { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, cubicBezier, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { BadgeMinus, BadgePlus, ChevronDown, ChevronLeft, Gift, Heart, Hourglass, RotateCcw, ShoppingBag, Sprout, Star, Undo2, type LucideIcon } from "lucide-react-native";
import { OfferTag, SkeletonBlock, useUITheme } from "@naturecare/ui";
import { Button, Card, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { useFeedback } from "../../design/Feedback";
import { RtlRail } from "./RtlRail";
import { usePalette, useCorners } from "../../design/Theme";
import { formatQty, isolateLtr, pointsCount, pointsUnit } from "../../design/format";
import { radius, space, touch } from "../../design/tokens";
import { rtlRow } from "./controls";
import type { Reward } from "../programme";
import { offerBadge, offerBadges, stockLine, type OfferBadge } from "./club";
import { programmeTime, recordAmountLabel, recordTone, type PointsDay, type PointsRecord } from "./pointsHistory";

export const tabular = { fontVariant: ["tabular-nums" as const] };
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const reduce = ReduceMotion.System;

/** Pops once when `value` changes (new points, a tier up): scale 0.88 → 1.08 → 1 with a small turn. Never loops; a
 * change during the pop retargets from the current frame. The first render only settles in from 0.92. */
export function PopOnChange({ value, children, style }: { value: string | number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const scale = useSharedValue(0.92), turn = useSharedValue(-10);
  const first = useRef(true);
  useEffect(() => {
    cancelAnimation(scale); cancelAnimation(turn);
    if (first.current) {
      first.current = false;
      scale.set(withTiming(1, { duration: 260, easing: EASE_OUT, reduceMotion: reduce }));
      turn.set(withTiming(0, { duration: 260, easing: EASE_OUT, reduceMotion: reduce }));
      return;
    }
    scale.set(withSequence(withTiming(1.08, { duration: 140, easing: EASE_OUT, reduceMotion: reduce }), withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: reduce })));
    turn.set(withSequence(withTiming(-12, { duration: 140, easing: EASE_OUT, reduceMotion: reduce }), withTiming(0, { duration: 180, easing: EASE_OUT, reduceMotion: reduce })));
  }, [value, scale, turn]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }, { rotate: `${turn.get()}deg` }] }));
  return <Animated.View style={[style, pop]}>{children}</Animated.View>;
}

const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
/** A filter rail whose selection is one pill sliding behind outline chips (expo-animation "tab indicator" recipe):
 * chips are measured once with onLayout and the absolutely positioned pill animates translateX and width in 150 ms (a tens-a-day action),
 * retargeting from the current frame on rapid taps. The selected state is set at once; the pill only follows it. */
export function FilterRail<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string])[]; value: T; onChange: (id: T) => void }) {
  const c = usePalette();
  const tick = useFeedback();
  const [layouts, setLayouts] = useState<Partial<Record<T, { x: number; width: number }>>>({});
  const x = useSharedValue(0), w = useSharedValue(0), shown = useSharedValue(0);
  const placed = useRef(false);
  const target = layouts[value];
  useEffect(() => {
    if (!target) return;
    if (!placed.current) { placed.current = true; x.set(target.x); w.set(target.width); shown.set(1); return; }
    x.set(withTiming(target.x, { duration: 150, easing: EASE_IN_OUT, reduceMotion: reduce }));
    w.set(withTiming(target.width, { duration: 150, easing: EASE_IN_OUT, reduceMotion: reduce }));
  }, [target, x, w, shown]);
  const pill = useAnimatedStyle(() => ({ opacity: shown.get(), width: w.get(), transform: [{ translateX: x.get() }] }));
  return (
    <RtlRail fade={c.ivory} contentContainerStyle={{ ...rtlRow, gap: space.sm, paddingVertical: space.xs, position: "relative" }}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: space.xs + 4, height: 40, borderRadius: radius.pill,
        borderCurve: "continuous", backgroundColor: c.brand }, pill]} />
      {options.map(([id, label]) => {
        const active = id === value;
        return (
          <Pressable key={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }}
            onLayout={(e) => { const { x: lx, width } = e.nativeEvent.layout; setLayouts((prev) => (prev[id]?.x === lx && prev[id]?.width === width ? prev : { ...prev, [id]: { x: lx, width } })); }}
            onPress={() => { if (!active) { tick(); onChange(id); } }} style={{ minHeight: touch, justifyContent: "center" }}>
            {({ pressed }) => (
              <Animated.View style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.pill, borderCurve: "continuous",
                borderWidth: 1, borderColor: active || !target ? (active ? c.brand : c.lineStrong) : c.lineStrong,
                backgroundColor: active && !target ? c.brand : "transparent",
                transform: [{ scale: pressed ? 0.97 : 1 }], transitionProperty: "transform", transitionDuration: 100, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
                <Txt kind="small" tone={active ? "onBrand" : "ink"} numberOfLines={1} style={{ textAlign: "center", fontFamily: "ArabicBold" }}>{label}</Txt>
              </Animated.View>
            )}
          </Pressable>
        );
      })}
    </RtlRail>
  );
}

/** The disclosure chevron of an accordion: turns 180° in 180 ms, interruptible (a second tap retargets). */
export function AnimatedChevron({ open, color, size = 18 }: { open: boolean; color: string; size?: number }) {
  const turn = useSharedValue(open ? 180 : 0);
  useEffect(() => { turn.set(withTiming(open ? 180 : 0, { duration: 180, easing: EASE_OUT, reduceMotion: reduce })); }, [open, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return <Animated.View accessible={false} pointerEvents="none" style={style}><ChevronDown color={color} size={size} aria-hidden /></Animated.View>;
}

export function RewardArt({ reward, compact = false, featured = false }: { reward: Reward; compact?: boolean; featured?: boolean }) {
  const c = usePalette();
  const size = compact ? 64 : 140;
  return reward.image_url ? (
    <Image source={{ uri: reward.image_url }} accessibilityLabel={reward.name} contentFit="contain" transition={0}
      style={{ width: compact ? 64 : "100%", height: size, borderRadius: radius.md, backgroundColor: featured ? c.goldSoft : c.surfaceAlt }} />
  ) : (
    <LinearGradient colors={[featured ? c.goldSoft : c.brandSoft, c.surfaceAlt]}
      style={{ height: size, width: compact ? 64 : "100%", borderRadius: radius.md, alignItems: "center", justifyContent: "center" }}>
      <Gift color={featured ? c.goldInk : c.brand} size={compact ? 30 : 48} strokeWidth={1.6} aria-hidden />
    </LinearGradient>
  );
}

const tagIcons: Record<OfferBadge, LucideIcon> = { featured: Star, new: Sprout, limited: Hourglass };
export function RewardTag({ badge }: { badge: OfferBadge }) {
  const theme = useUITheme();
  const tag = offerBadges[badge];
  const Icon = tagIcons[badge];
  const ink = tag.tone === "gold" ? theme.goldInk : tag.tone === "brand" ? theme.brand : theme.warning;
  return <OfferTag label={tag.label} tone={tag.tone} accessibilityLabel={`عرض ${tag.label}`} icon={<Icon size={12} color={ink} strokeWidth={2} aria-hidden />} />;
}

export const rewardCategory = (r: Reward) =>
  r.category === "sales" ? "أدوات تساعدكِ على البيع" : r.kind === "cash" ? "رصيد مالي" : r.kind === "product" ? "منتج NatureCare" : "هدية أو خدمة";

/** Where she stands with this offer, in one honest line. */
export function rewardStanding(r: Reward, available: number) {
  if (r.quantity <= 0) return { text: "بانتظار عودة التوفر", tone: "warning" as const };
  if (r.points <= available) return { text: "متاحة برصيدك الآن", tone: "success" as const };
  return { text: `تحتاجين ${pointsCount(r.points - available)} إضافية`, tone: "soft" as const };
}

type OfferProps = { reward: Reward; available: number; favourite: boolean; club: boolean; busy: boolean; wide: boolean;
  onReview: (reward: Reward) => void; onFavourite: (reward: Reward) => void };

export const OfferCard = memo(function OfferCard({ reward: r, available, favourite, club, busy, wide, onReview, onFavourite }: OfferProps) {
  const c = usePalette();
  const badge = offerBadge(r);
  const featured = badge === "featured";
  const standing = rewardStanding(r, available);
  return (
    <View style={{ width: wide ? "48%" : "100%", flexGrow: wide ? 1 : 0, maxWidth: wide ? "49%" : "100%" }}>
      {/* Featured: a gold hairline and a warm art tint. Restrained: no glow, no motion. */}
      <Card style={{ height: "100%", borderColor: featured ? c.gold : c.line, borderWidth: featured ? 1.5 : 1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`تفاصيل ${r.name}`} onPress={() => onReview(r)}
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}>
          <RewardArt reward={r} featured={featured} />
        </Pressable>
        <View style={{ ...rtlRow, gap: space.sm, alignItems: "flex-start" }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {!!badge && <RewardTag badge={badge} />}
            <Txt kind="caption" tone="soft" numberOfLines={1}>{rewardCategory(r)}</Txt>
            <Txt kind="heading" numberOfLines={3}>{r.name}</Txt>
          </View>
          {club && (
            <Pressable accessibilityRole="button" accessibilityLabel={`${favourite ? "إزالة من" : "إضافة إلى"} المفضلة: ${r.name}`}
              accessibilityState={{ selected: favourite, disabled: busy }} disabled={busy} hitSlop={4}
              style={{ width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill }} onPress={() => onFavourite(r)}>
              {({ pressed }) => <MotionIcon icon={Heart} color={c.brand} fill={favourite ? c.brand : "none"} size={21} pressed={pressed} />}
            </Pressable>
          )}
        </View>
        <Txt kind="heading" tone="brand" style={tabular}>{pointsCount(r.points)}</Txt>
        <Txt kind="caption" tone={standing.tone}>{standing.text}</Txt>
        {badge === "limited" && r.quantity > 0 && (
          <View style={{ ...rtlRow, gap: space.xs, alignItems: "center" }}>
            <Hourglass size={14} color={c.warning} strokeWidth={1.8} aria-hidden />
            <Txt kind="caption" tone="warning" style={[tabular, { fontFamily: "ArabicBold" }]}>{stockLine(r.quantity)}</Txt>
          </View>
        )}
        {!!r.delivery_method && <Txt kind="caption" tone="soft" numberOfLines={2}>{r.delivery_method}</Txt>}
        {/* Keeps the action at the foot of every card, so cards in a row read at an even height. */}
        <View style={{ flexGrow: 1 }} />
        <Button title="اكتشفي المكافأة" variant="secondary" small onPress={() => onReview(r)} />
      </Card>
    </View>
  );
});

/** The store while the club loads: the tab bar, the search field, the filters and two offer cards. */
export function ClubSkeleton() {
  const theme = useUITheme();
  const corners = useCorners();
  const offer = (key: number) => (
    <View key={key} style={{ backgroundColor: theme.surface, borderRadius: corners.lg, borderWidth: 1, borderColor: theme.line, padding: space.lg, gap: space.sm }}>
      <SkeletonBlock height={140} radius={radius.md} />
      <SkeletonBlock width={64} height={20} radius={999} style={{ alignSelf: "flex-end" }} />
      <SkeletonBlock width="40%" height={12} style={{ alignSelf: "flex-end" }} />
      <SkeletonBlock width="72%" height={20} style={{ alignSelf: "flex-end" }} />
      <SkeletonBlock width="34%" height={20} style={{ alignSelf: "flex-end" }} />
      <SkeletonBlock height={40} radius={corners.md} />
    </View>
  );
  return (
    <View accessible accessibilityLabel="جارٍ تحميل نادي NatureCare" style={{ gap: space.md }}>
      <SkeletonBlock height={56} radius={corners.md} />
      <SkeletonBlock height={52} radius={corners.md} />
      <View style={{ ...rtlRow, gap: space.sm }}>
        <SkeletonBlock width={64} height={40} radius={999} />
        <SkeletonBlock width={96} height={40} radius={999} />
        <SkeletonBlock width={84} height={40} radius={999} />
      </View>
      {[0, 1].map(offer)}
    </View>
  );
}

const recordIcons: Record<PointsRecord["kind"], LucideIcon> = {
  earned: ShoppingBag, redeemed: Gift, expired: Hourglass, reversed: Undo2, released: RotateCcw, adjusted: BadgePlus,
};

const HistoryRow = memo(function HistoryRow({ record, first, onClaim }: { record: PointsRecord; first: boolean; onClaim: (claim: string) => void }) {
  const c = usePalette();
  const tone = recordTone(record);
  const Icon = record.kind === "adjusted" && !record.gain ? BadgeMinus : recordIcons[record.kind];
  const tile = tone === "success" ? c.successSoft : tone === "danger" ? c.dangerSoft : c.surfaceAlt;
  const ink = tone === "success" ? c.success : tone === "danger" ? c.danger : c.inkSoft;
  const claim = record.claim;
  const body = (pressed = false) => (
    <View style={{ ...rtlRow, gap: space.md, alignItems: "flex-start", paddingVertical: space.md, opacity: pressed ? 0.72 : 1,
      borderTopWidth: first ? 0 : 1, borderTopColor: c.line }}>
      <View accessible={false} style={{ width: 36, height: 36, borderRadius: radius.sm, backgroundColor: tile, alignItems: "center", justifyContent: "center" }}>
        <Icon size={18} color={ink} strokeWidth={1.8} aria-hidden />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>{record.title}</Txt>
        {!!record.detail && <Txt kind="caption" tone="soft" selectable={record.kind === "adjusted"}>{record.kind === "adjusted" ? `السبب: ${record.detail}` : record.detail}</Txt>}
        <Txt kind="caption" tone="soft" style={tabular}>{programmeTime(record.at)} · دمشق</Txt>
      </View>
      <View style={{ alignItems: "flex-start", flexShrink: 0, gap: 0 }} accessible accessibilityLabel={recordAmountLabel(record)}>
        <Txt kind="body" tone={tone} style={[tabular, { fontFamily: "ArabicBold", textAlign: "left" }]}>{isolateLtr(`${record.gain ? "+" : "−"}${formatQty(record.points)}`)}</Txt>
        <Txt kind="caption" tone="soft" style={{ textAlign: "left" }}>{pointsUnit(record.points)}</Txt>
      </View>
      {!!claim && <ChevronLeft size={18} color={c.inkSoft} aria-hidden style={{ marginTop: 9 }} />}
    </View>
  );
  if (!claim) return body();
  return (
    <Pressable accessibilityRole="button" accessibilityHint="يفتح رحلة الجائزة" onPress={() => onClaim(claim)}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
});

export const HistoryDayGroup = memo(function HistoryDayGroup({ day, onClaim }: { day: PointsDay; onClaim: (claim: string) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Txt kind="caption" tone="soft" accessibilityRole="header" style={{ fontFamily: "ArabicBold", paddingHorizontal: space.xs }}>{day.label}</Txt>
      <Card style={{ paddingVertical: 0, gap: 0 }}>
        {day.records.map((record, index) => <HistoryRow key={record.id} record={record} first={index === 0} onClaim={onClaim} />)}
      </Card>
    </View>
  );
});
